/* ============================================================
   city/carthings.js — WHAT LIES IN A PARKED CAR, and whose it was.

   A boot was a black box and a glove box was a line on the dash. Now what is in them
   belongs to the person the car belongs to (city/carvista.js who; the other cars by what
   they are): the shopping, a drill, a laptop, last night's fares, a letter. One car in a
   few has nothing. One in twenty has a pistol, or something its owner would rather not
   talk about. It is there because he left it there: the same car at the same place has
   the same things in it.

   THE BOOT   things lie in the box city/cartrunk.js opens, at their real size
              (CBZ.itemAssetPickup). Lift the lid, take them one by one: its own prompt.
   THE GLOVE BOX   in cockpit view, tap the passenger-side flap while stopped.
   THE VAN    is a room (city/vehicle_hold.js): let its ramp down and walk in. A baker's
              has racks of bread, a plumber's his shelves and pipes; and in one van of
              seven lies what belongs to other people. He will not say what he misses.
   IT LASTS   what is taken is gone, in the save (w.carThings: place -> day, which, whose).
   THE MORNING   between seven and eleven the next day he stands at his open boot and has
              seen it. He says what it was. After that he leaves nothing in the car, for
              two weeks. Whoever took it can give it back to him. A letter he wrote and
              never posted can be posted (any letter box): then he says something else.

   CBZ.carThings: of(car) boot(car) verb(car) take(car) glove(car) audit()
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const g = CBZ.game, DAYS = 14, CAP = 160, FROM = 7, TILL = 11;
  const day = () => (CBZ.dayCount ? CBZ.dayCount() : 0), hour = () => (CBZ.cityHour ? CBZ.cityHour() : 12), econ = () => CBZ.cityEcon || {};
  const note = (t, s) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s || 2.6); }, sfx = (n, o) => { if (CBZ.sfx) try { CBZ.sfx(n, o); } catch (e) {} };
  const frac = (x) => x - Math.floor(x), roll = (s, k) => frac(Math.sin(s * 917.31 + k * 78.233) * 43758.5453);

  /* what one may find: [name, how many]; the bag of shopping is one thing and four */
  const BAG = [["Milk", 1], ["Bread", 1], ["Cereal", 1], ["Apple", 3]];
  const pick = (L, r) => L[Math.min(L.length - 1, Math.floor(r * L.length))];
  const LETTERS = [
    { mine: 1, t: "Hi Nora, I drove past the lake today and they've painted all the boats. I thought you'd want to know. I'll write again Thursday." },
    { mine: 1, t: "Son, I was wrong about the house, and I was wrong to say it at the table. The spare key is where it always was." },
    { mine: 1, t: "To the telephone company. Please let me keep the number. My wife knew it by heart." },
    { t: "Dad, he asks me every Sunday if you're coming. I keep telling him your car's too old to make the drive. Please come. Ruth" },
    { t: "Papa, I'm sending the money back because I got the job. I got the job!!! Ines" },
    { t: "The photo you left with us is ready. There's no charge. We remember her too. Lindqvist Photography" },
  ];
  function fill(who, s) {
    const b = [], v = [], r = (k) => roll(s, k), put = (L, n, c, x) => L.push(Object.assign({ n: n, c: c || 1 }, x || {}));
    if (who === "family") { if (r(1) < 0.72) put(b, "Groceries", 1, { bag: 1 }); if (r(2) < 0.35) put(v, pick(["Sunglasses", "Candy Bar", "Phone Charger"], r(3))); }
    else if (who === "trade") { if (r(1) < 0.82) { put(b, pick(["Toolbox", "Power Drill", "Toolbox"], r(2))); if (r(3) < 0.4) put(b, pick(["Crowbar", "Duct Tape", "Flashlight"], r(4))); } if (r(5) < 0.3) put(v, pick(["Cigarettes", "Lighter", "Painkillers"], r(6))); }
    else if (who === "student") { if (r(1) < 0.34) put(b, pick(["Laptop", "Acoustic Guitar", "Game Console"], r(2))); if (r(3) < 0.4) put(v, pick(["Energy Drink", "Phone Charger", "Weed"], r(4))); }
    else if (who === "old") { if (r(1) < 0.62) put(v, "Letter", 1, { letter: Math.floor(r(2) * LETTERS.length) }); else if (r(3) < 0.5) put(v, "Painkillers"); if (r(4) < 0.32) put(b, pick(["Flashlight", "First Aid Kit", "Newspaper"], r(5))); }
    else if (who === "cab") { if (r(1) < 0.8) put(v, "Cash", 1, { cash: 20 + Math.round(r(2) * 24) * 5 }); if (r(3) < 0.16) put(b, pick(["Camera", "Laptop"], r(4)), 1, { left: 1 }); }
    else if (who === "rich") { if (r(1) < 0.3) put(v, r(2) < 0.12 ? "Rolex" : "Designer Shades"); if (r(3) < 0.28) put(b, pick(["Dress Shoes", "Camera"], r(4))); }
    else if (who === "baker") { put(b, "Bread", 6, { crate: 1 }); if (r(1) < 0.7) put(b, "Bread", 6, { crate: 1 }); if (r(2) < 0.5) put(v, "Cash", 1, { cash: 10 + Math.round(r(3) * 10) * 5 }); }
    else if (who === "plumber") { put(b, "Toolbox"); if (r(1) < 0.6) put(b, "Power Drill"); if (r(2) < 0.5) put(b, pick(["Crowbar", "Duct Tape", "Flashlight"], r(3))); if (r(4) < 0.4) put(v, pick(["Cigarettes", "Painkillers"], r(5))); }
    else if (who === "thief") { const L = ["Flat TV", "Laptop", "Game Console", "Speakers", "Camera"], o = Math.floor(r(1) * 5); for (let i = 0; i < 3; i++) put(b, L[(o + i * 2) % 5], 1, { dark: 1 }); if (r(2) < 0.6) put(v, "Lockpick", 1, { dark: 1 }); }
    else { if (r(1) < 0.24) put(b, "First Aid Kit"); if (r(2) < 0.24) put(v, "Sunglasses"); }
    // what he should not have
    const q = r(9); if (who === "baker" || who === "plumber" || who === "thief") {} else if (who !== "cab" && who !== "old") { if (q < 0.045) put(v, r(8) < 0.8 ? "Pistol" : "Revolver", 1, { dark: 1 }); else if (q < 0.075) put(b, "Coke", 5, { dark: 1 }); else if (q < 0.092) { put(v, "Burner Phone", 1, { dark: 1 }); } } else if (who === "old" && q < 0.03) put(v, "Revolver", 1, { dark: 1 });
    const known = (e) => e.bag || e.cash || !!(econ().ITEMS && econ().ITEMS[e.n]); return { b: b.filter(known), v: v.filter(known) };
  }
  // whose an ordinary car is, from what it is
  const BODY = { hatch: ["student", "family", "old", "tidy"], sedan: ["family", "tidy", "old", "trade"], pickup: ["trade"], suv: ["family", "tidy"], muscle: ["student", "tidy"], coupe: ["tidy"] };
  function place(c) { const h = c._home; return h ? Math.round(h.x * 2) + "," + Math.round(h.z * 2) : null; }
  function whose(c, s) {
    const m = c.model || {}, V = CBZ.carHero && CBZ.carHero[(c.group && c.group.userData && c.group.userData.carStyle) || ""]; if (m.livery === "taxi") return "cab"; if (V && V.who) return V.who(c); if (m.body === "van") { const q = roll(s, 21); return q < 0.36 ? "baker" : q < 0.86 ? "plumber" : "thief"; } if ((m.value || 0) >= 30000) return "rich"; const L = BODY[m.body]; return L ? pick(L, roll(s, 20)) : null;
  }
  const strange = (c) => { const m = c && c.model; return !!(m && c.pos && !c._husk && !c.dead && !c._forSale && !c._showroomBought && !c._emergency && !c._patrolCar && !c._cargoFleet && m.livery !== "police" && !(c.owned && !c._things) && (econ().CARS || []).indexOf(m) >= 0); };
  function saved() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; if (!w) return (g._carThings = g._carThings || {}); return w.carThings || (w.carThings = {}); }
  const dirty = () => { if (CBZ.cityWorldMarkDirty) CBZ.cityWorldMarkDirty(); };

  /* the things of a car: { who, b: [boot], v: [glove box], key }; `gone` marks what is taken */
  function of(c) {
    if (c && c._things) return c._things; if (!strange(c)) return null;
    const h = c._home || c.pos, s = frac(Math.sin(Math.round(h.x * 2) * 12.9898 + Math.round(h.z * 2) * 78.233) * 43758.5453), who = whose(c, s); if (!who) return null;
    const T = fill(who, s); T.who = who;
    T.key = place(c); T.b.concat(T.v).forEach((e, i) => { e.i = i; });
    const R = T.key && saved()[T.key]; if (R) { if (day() - R.d >= DAYS) { delete saved()[T.key]; dirty(); } else T.b.concat(T.v).forEach((e) => { if (R.n || (R.m >> e.i) & 1) e.gone = true; }); }
    return (c._things = T);
  }
  const left = (L) => L.filter((e) => !e.gone);
  const WORD = { Bread: "the bread", "Flat TV": "the television", "Lockpick": "the picklock", Groceries: "the shopping", Coke: "the parcel", Cash: "the money", "First Aid Kit": "the first aid kit", Toolbox: "the toolbox", "Power Drill": "the drill", Letter: "the letter", "Acoustic Guitar": "the guitar", "Game Console": "the console", "Designer Shades": "the sunglasses", "Dress Shoes": "the shoes", "Burner Phone": "the phone", "Phone Charger": "the charger", Painkillers: "the pills", Rolex: "the watch", Weed: "the bag" };
  const word = (e) => WORD[e.n] || "the " + e.n.toLowerCase();

  // into his pockets, whatever kind of thing it is
  function pocket(e) {
    const E = econ(); if (e.cash) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(e.cash); return; }
    if (e.bag) { for (const [n, c] of BAG) if (E.add && E.ITEMS[n]) E.add(n, c); return; }
    const it = E.ITEMS && E.ITEMS[e.n]; if (it && it.tag === "weapon" && CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(e.n); else if (E.add) E.add(e.n, e.c);
  }
  function take(c, L, one) {
    const T = of(c), e = T && (one && !one.gone ? one : left(L)[0]); if (!e) return false; pocket(e); e.gone = true; sfx(e.cash ? "coin" : "pickup"); if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
    if (T.key) { const S = saved(), R = S[T.key] || (S[T.key] = { d: day(), m: 0, w: T.who, t: [] }); R.d = day(); R.m |= 1 << e.i; R.t.push(e.letter != null ? "Letter:" + e.letter : e.n); if (e.dark) R.dark = 1; const K = Object.keys(S); if (K.length > CAP) { K.sort((a, b) => S[a].d - S[b].d); delete S[K[0]]; } dirty(); }
    if (e.letter != null) { const S = saved(); (S.letters || (S.letters = { d: 1e9, m: 0, n: 1, L: [] })).L.push([T.key, e.letter]); read(LETTERS[e.letter].t); }
    else if (e.cash) note("$" + e.cash + " in small notes.", 2.4); else if (e.left) note("Somebody left it in the cab.", 2.4);
    // it is somebody's: whoever sees it can say so
    if (CBZ.cityCrime && !c.owned) try { CBZ.cityCrime(12, { x: c.pos.x, z: c.pos.z, type: "theft" }); } catch (err) {}
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh(); return true;
  }

  // ---- A SHEET OF PAPER. Read it, touch it, it is folded up again
  let sheet = null, sheetT = 0;
  // folded up again when he gets out, or when something else begins
  let readIn = null; function fold() { if (sheet) sheet.style.display = "none"; readIn = null; }
  function read(t) { readIn = CBZ.player && CBZ.player._vehicle || null;
    if (typeof document === "undefined" || !document.body) return; if (!sheet) { sheet = document.createElement("div"); sheet.id = "cLetter"; sheet.style.cssText = "position:fixed;left:50%;top:46%;transform:translate(-50%,-50%) rotate(-1.2deg);max-width:min(340px,82vw);padding:26px 28px 30px;background:#f1ead8;color:#2b2a35;font:17px/1.55 Georgia,'Times New Roman',serif;box-shadow:0 14px 44px rgba(0,0,0,.5);z-index:58;display:none"; document.body.appendChild(sheet); const shut = () => { if (sheet.style.display !== "none" && sheetT < 0) sheet.style.display = "none"; }; document.addEventListener("keydown", shut); document.addEventListener("mousedown", shut); document.addEventListener("touchstart", shut, { passive: true }); }
    sheet.textContent = t; sheet.style.display = "block"; sheetT = 0.6;
  }

  const pin = { x: 0, y: 0, z: 0 }, vec = new THREE.Vector3();
  /* ---- THINGS LYING THERE. */
  const V = (x, y, z) => [x, y, z];
  // a loaf: a long round back, brown, paler where it split
  function loaf(B, C, x, y, z, k, far) { const R = [], n = far ? 3 : 4, m = far ? 5 : 6, a0 = (k * 2.1 % 1 - 0.5) * 0.3; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, w = Math.sqrt(Math.max(0.03, 1 - Math.pow(Math.abs(t), 3))), r = []; for (let j = 0; j <= m; j++) { const a = j / m * Math.PI * 2; r.push(V(x + Math.cos(a) * 0.062 * w + t * 0.075 * a0, y + Math.sin(a) * 0.052 * w, z + t * 0.075)); } R.push(r); } B.skin(C(k & 1 ? 0x5e3410 : 0x6b3f16), R, V(x, y - 0.01, z)); if (!far) B.bar(C(0x8a6030), V(x, y + 0.049, z - 0.045), V(x, y + 0.049, z + 0.045), 0.014, 0.006, [0, 1, 0]); }
  function model(e) {
    const K = CBZ.carBench; let o = null;
    if (K && (e.bag || e.crate || e.letter != null || e.cash || e.n === "Coke")) {
      const B = new K.Bench(), G = new THREE.Group(), up = [0, 1, 0], C = (h) => K.dye(h), box = (m, x, y, z, w, h, d) => B.bar(m, V(x, y, z - d / 2), V(x, y, z + d / 2), w, h, up);
      if (e.bag) { const p = C(0x5a3d1e), q = C(0x4a3118), w = 0.13, d = 0.085, h = 0.30; for (const s of [1, -1]) { box(p, s * w, h / 2, 0, 0.005, h, d * 2); B.bar(q, V(-w, h / 2, s * d), V(w, h / 2, s * d), 0.005, h, up); } box(q, 0, 0.004, 0, w * 2, 0.006, d * 2); box(C(0x6a6a66), -0.075, 0.22, 0.02, 0.075, 0.24, 0.075); B.tri(C(0x14406a), V(-0.112, 0.34, 0.058), V(-0.038, 0.34, 0.058), V(-0.075, 0.375, 0.02), [0, 1, 1]); B.tri(C(0x14406a), V(-0.112, 0.34, -0.018), V(-0.038, 0.34, -0.018), V(-0.075, 0.375, 0.02), [0, 1, -1]); box(C(0x7a2a04), 0.055, 0.25, -0.025, 0.105, 0.26, 0.055); const loaf = []; for (let i = 0; i <= 6; i++) { const t = i / 6, r = []; for (let j = 0; j <= 8; j++) { const a = j / 8 * Math.PI * 2, k = 0.034 * Math.sqrt(Math.max(0.02, 1 - Math.pow(t * 2 - 1, 4))); r.push(V(0.02 + t * 0.09 + Math.cos(a) * k, 0.20 + t * 0.24, 0.045 + Math.sin(a) * k)); } loaf.push(r); } B.skin(C(0x5e3310), loaf, V(0.065, 0.32, 0.045)); }
      else if (e.crate) { const p = C(0x5a3a08), w = 0.24, d = 0.17, h = 0.13; box(C(0x3a2505), 0, 0.006, 0, w * 2, 0.012, d * 2); for (const s of [1, -1]) { box(p, s * w, h / 2, 0, 0.012, h, d * 2); B.bar(p, V(-w, h / 2, s * d), V(w, h / 2, s * d), 0.012, h, up); } for (let i = 0; i < 6; i++) loaf(B, C, -0.155 + (i % 3) * 0.155, 0.085, i < 3 ? -0.08 : 0.08, i); }
      else if (e.letter != null) { box(C(0x6e6a5c), 0, 0.004, 0, 0.21, 0.005, 0.105); box(C(0x5c0b09), 0.082, 0.0072, 0.032, 0.022, 0.001, 0.026); for (let i = 0; i < 3; i++) box(C(0x0a0e24), -0.01, 0.0072, 0.012 - i * 0.014, 0.075 - i * 0.012, 0.0008, 0.003); }
      else if (e.cash) { for (let i = 0; i < 3; i++) box(C(i & 1 ? 0x1c3a1c : 0x23462a), (i - 1) * 0.006, 0.006 + i * 0.010, i * 0.004, 0.155, 0.009, 0.066); box(C(0x6a5a3a), 0, 0.034, 0.004, 0.022, 0.003, 0.070); }
      else { box(C(0x4a3414), 0, 0.045, 0, 0.24, 0.09, 0.17); for (const x of [-0.06, 0.06]) box(C(0x5c5f62), x, 0.046, 0, 0.030, 0.093, 0.174); box(C(0x5c5f62), 0, 0.0465, 0, 0.243, 0.094, 0.030); }
      B.hang(G); G.traverse((m) => { if (m.isMesh) m.castShadow = false; }); o = G;
    } else if (CBZ.itemAssetPickup) { try { o = CBZ.itemAssetPickup(e.n); } catch (err) { o = null; } }
    if (!o) return null; const W = new THREE.Group(); W.add(o); W.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); if (isFinite(b.min.x)) { o.position.x -= (b.min.x + b.max.x) / 2; o.position.z -= (b.min.z + b.max.z) / 2; o.position.y -= b.min.y; W.userData.size = b.getSize(new THREE.Vector3()); } W.name = "car_thing"; return W;
  }
  const frame = (c) => (CBZ.carTrunk && CBZ.carTrunk.frame(c)) || (c.group && c.group.userData.carVisual) || c.group;
  // laid in the box when somebody lifts the lid: toward the sill, clear of the wheel tubs
  function lay(c, T) {
    const S = CBZ.carTrunk && CBZ.carTrunk.of(c), f = frame(c); if (!S || !f || S.kind === "gate" && S.fold) return; const n = left(T.b).length; let k = 0;
    for (const e of T.b) { if (e.gone || e.mesh && e.mesh.parent === f) { k++; continue; } const m = model(e); if (!m) { k++; continue; } const z = m.userData.size, hw = Math.max(0.2, (S.tubX || S.boxHalfX || 0.5) - 0.06), long = z.z > 0.55 || z.x > 0.55; m.rotation.y = long ? (z.z > z.x ? Math.PI / 2 : 0) + 0.12 : (roll(e.i + 1, 7) - 0.5) * 0.9 + Math.PI; const x = n > 1 ? (k ? -1 : 1) * hw * 0.46 : hw * 0.22; m.position.set(Math.max(-hw + 0.1, Math.min(hw - 0.1, long ? 0 : x)), S.floorY + 0.006, S.z0 + 0.10 + Math.min(0.30, (S.z1 - S.z0) * 0.35) + (long && k ? 0.30 : 0)); f.add(m); e.mesh = m; k++; }
  }
  /* ---- THE VAN: what stands in it, whoever takes what (one soft mesh for each trade),
     and where the things lie. z0 the sill, z1 the bulkhead, the tyres' tubs between. */
  const fits = new Map();
  function fit(who) {
    if (fits.has(who)) return fits.get(who); const K = CBZ.carBench; if (!K) return null; const B = new K.Bench(), G = new THREE.Group(), C = (h) => K.dye(h), up = [0, 1, 0], y0 = 0.52, box = (m, x, y, z, w, h, d) => B.bar(m, V(x, y, z - d / 2), V(x, y, z + d / 2), w, h, up), ball = (m, x, y, z, rx, ry, rz, from) => { const R = [], n = 5, q = 10; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (from || 0) + (Math.PI - (from || 0)) * i / n, r = []; for (let j = 0; j <= q; j++) { const b = j / q * Math.PI * 2; r.push(V(x + Math.cos(b) * Math.cos(a) * rx, y + Math.sin(a) * ry, z + Math.sin(b) * Math.cos(a) * rz)); } R.push(r); } B.skin(m, R, V(x, y, z)); };
    const rack = (s, n, zA, zB, m, x0, x1) => { for (const x of [x0, x1]) for (const z of [zA, zB]) box(m, s * x, y0 + 0.66, z, 0.022, 1.32, 0.022); for (let i = 0; i < n; i++) { const y = y0 + 0.14 + i * 1.16 / (n - 1); for (const x of [x0, x1]) box(m, s * x, y, (zA + zB) / 2, 0.016, 0.022, zB - zA); box(m, s * (x0 + x1) / 2, y - 0.006, (zA + zB) / 2, x1 - x0, 0.008, zB - zA); } };
    if (who === "baker") { const st = C(0x5c5f62); for (const s of [1, -1]) { rack(s, 5, -0.98, 0.20, st, 0.42, 0.80); for (let i = 0; i < 4; i++) for (let k = 0; k < 7; k++) { if ((i * 7 + k * 3 + (s > 0 ? 1 : 0)) % 9 === 0) continue; for (const d of [-0.085, 0.085]) loaf(B, C, s * (0.61 + d), y0 + 0.14 + i * 0.29 + 0.052, -0.90 + k * 0.165, k + i + (d > 0 ? 1 : 0), true); } } box(C(0x6a6a66), 0.55, y0 + 0.03, -1.28, 0.20, 0.06, 0.30); box(C(0x5a4a2a), -0.30, y0 + 0.12, 0.10, 0.34, 0.24, 0.20); box(C(0x6a6a66), -0.30, y0 + 0.27, 0.10, 0.30, 0.06, 0.18); }
    else if (who === "plumber") { const st = C(0x2a2c2e), cu = C(0x5e2408), wh = C(0x74746e), gy = C(0x3a3d40); rack(1, 4, -0.98, 0.20, st, 0.44, 0.82);
      for (let i = 0; i < 9; i++) box([C(0x14406a), C(0x5a4a2a), C(0x5c0b09), C(0x4a3414)][i % 4], 0.63, y0 + 0.14 + (i % 3) * 0.386 + 0.075, -0.80 + Math.floor(i / 3) * 0.38, 0.28, 0.13 + (i % 2) * 0.03, 0.26);
      // pipes along the other wall, on two hooks; elbows in a tray; a coil; and somebody's new lavatory, in its last night of peace
      for (const z of [-1.9, -0.2]) B.bar(st, V(-0.84, y0 + 1.02, z), V(-0.60, y0 + 1.00, z), 0.03, 0.02, up); for (let i = 0; i < 7; i++) B.tube(i < 4 ? cu : gy, V(-0.80 + (i % 4) * 0.055, y0 + 1.035 + Math.floor(i / 4) * 0.045, -2.45), V(-0.80 + (i % 4) * 0.055, y0 + 1.035 + Math.floor(i / 4) * 0.045, 0.22), 0.020, 0.020, 7);
      for (let k = 0; k < 3; k++) { const a = []; for (let i = 0; i <= 16; i++) { const t = i / 16 * Math.PI * 2; a.push(V(-0.77 + k * 0.03, y0 + 0.27 + Math.sin(t) * 0.24, -0.72 + Math.cos(t) * 0.24)); } for (let i = 0; i < 16; i++) B.bar(cu, a[i], a[i + 1], 0.022, 0.022, [1, 0, 0]); }
      ball(wh, -0.34, y0 + 0.30, 0.00, 0.19, 0.17, 0.25, 0); B.tube(wh, V(-0.34, y0, 0.03), V(-0.34, y0 + 0.22, 0.02), 0.13, 0.10, 12); box(wh, -0.34, y0 + 0.54, 0.24, 0.38, 0.36, 0.16); B.disc(C(0x5a5a56), V(-0.34, y0 + 0.455, -0.02), up, 0.155, 14); B.bar(C(0x4a3414), V(-0.54, y0 + 0.40, -0.16), V(-0.14, y0 + 0.40, -0.16), 0.06, 0.012, up); }
    else { const bl = C(0x24262a), cb = C(0x4a3414), dk = C(0x060607); // a blanket over something large, boxes with other people's names on them, a television nobody watches
      const R = []; for (let i = 0; i <= 7; i++) { const r = [], t = i / 7; for (let j = 0; j <= 9; j++) { const u = j / 9 * 2 - 1, e = Math.min(1, (1 - Math.abs(u)) * 4), f = Math.min(1, Math.min(t, 1 - t) * 5); r.push(V(u * 0.62 + 0.10, y0 + 0.02 + (0.78 + 0.05 * Math.sin(i * 2.3 + j * 1.7)) * Math.sqrt(e * f), -0.62 + t * 0.86)); } R.push(r); } B.skin(bl, R, () => up);
      for (const [x, y, z, w, h, d] of [[0.60, 0.16, -1.30, 0.34, 0.32, 0.36], [-0.56, 0.13, -1.12, 0.36, 0.26, 0.30], [-0.55, 0.37, -1.14, 0.30, 0.22, 0.28]]) { box(cb, x, y0 + y, z, w, h, d); box(C(0x6a5a3a), x, y0 + y + h / 2 + 0.001, z, 0.05, 0.003, d); } B.bar(dk, V(-0.80, y0 + 0.36, -1.02), V(-0.80, y0 + 0.36, 0.10), 0.05, 0.64, up); B.bar(C(0x0a0e16), V(-0.771, y0 + 0.37, -0.98), V(-0.771, y0 + 0.37, 0.06), 0.004, 0.56, up); }
    B.hang(G); G.name = "van_fit"; G.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.geometry._shared = true; } }); fits.set(who, G); return G;
  }
  const SPOT = { baker: [[0.33, 0.52, -2.32, 0.1], [-0.34, 0.52, -2.24, -0.15]], plumber: [[0.40, 0.52, -2.30, 0.5], [-0.32, 0.52, -2.38, -0.6], [-0.18, 0.52, -1.75, 1.3]], thief: [[-0.36, 0.52, -2.36, 0.25], [0.42, 0.52, -2.30, -0.4], [0.02, 0.52, -1.72, Math.PI + 0.1]] };
  const hold = (c) => c.hold || (CBZ.vehicleHoldOf ? CBZ.vehicleHoldOf(c) : null);
  let vans = [], vanT = 0, vanOf = null, vanOne = null;
  function furnish(c, on) {
    const T = of(c), f = T && frame(c); if (!f || !SPOT[T.who]) return; if (!on) { if (c._fit) { if (c._fit.parent) c._fit.parent.remove(c._fit); c._fit = null; lift(T); } return; } if (c._fit && c._fit.parent === f) return;
    const G = fit(T.who); if (!G) return; c._fit = G.clone(); f.add(c._fit); T.b.forEach((e, k) => { if (e.gone) return; const m = model(e), q = SPOT[T.who][k]; if (!m || !q) return; m.position.set(q[0], q[1] + 0.004, q[2]); m.rotation.y = q[3]; f.add(m); e.mesh = m; });
  }
  function vansNear(dt) {
    // (what stands in an open van is there as far off as it can be made out, not from 16 m)
    const P = CBZ.player; vanOne = null; if ((vanT -= dt) <= 0) { vanT = 0.3; const L = CBZ.cityCars || [], old = vans; vans = []; for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || !c.model || c.model.body !== "van" || !c.pos || !P || !P.pos) continue; const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z); if (d < (CBZ.sightTo ? Math.max(16, CBZ.sightTo(0.5)) : 60) && of(c)) vans.push(c); } for (const c of old) if (vans.indexOf(c) < 0) furnish(c, false); }
    for (const c of vans) { const h = hold(c); if (!h || h.inert) continue; furnish(c, h.rampT > 0.02); if (!P || P.dead || P.driving || P._aircraft || P._doorArc || h.rampT < 0.95 || !CBZ.prisonPrompt || CBZ.cashBags && CBZ.cashBags.carried && CBZ.cashBags.carried()) continue; const T = c._things, f = frame(c); let best = null, bd = 2.1 * 2.1; f.updateWorldMatrix(true, false); for (const e of T.b) { if (e.gone || !e.mesh) continue; vec.copy(e.mesh.position).applyMatrix4(f.matrixWorld); const d = (vec.x - P.pos.x) ** 2 + (vec.z - P.pos.z) ** 2; if (d < bd && Math.abs(vec.y - (P.pos.y || 0)) < 1.6) { bd = d; best = e; pin.x = vec.x; pin.y = vec.y + 0.35; pin.z = vec.z; } } if (!best) continue; vanOf = c; vanOne = best; CBZ.prisonPrompt("van-thing", "@cityVanTake", "Take " + word(best), { at: pin, d2: Math.max(0.2, bd * 0.3), key: "e", bind: true, city: true }); return; }
  }
  CBZ.cityVanTake = () => !!(vanOne && vanOf) && take(vanOf, vanOf._things.b, vanOne);
  function lift(T) { for (const e of T.b.concat(T.v)) if (e.mesh) { if (e.mesh.parent) e.mesh.parent.remove(e.mesh); e.mesh = null; } }

  /* ---- THE GLOVE BOX: a flap in the dash before the other seat, hinged at its foot. */
  function flap(c) {
    const f = frame(c), I = f && f.userData && f.userData.cabinInfo, K = CBZ.carBench; if (!I || !K) return null; if (c._flap && c._flap.f === f) return c._flap; const s = -Math.sign(I.wheel.x || 1), x = s * Math.min(0.42, I.w * 0.24), y = I.dashTopY - 0.285, z = I.dashFaceZ - 0.004, G = new THREE.Group(), P = new THREE.Group(), B = new K.Bench(), H = new K.Bench(), up = [0, 1, 0], dk = K.dye(0x0a0a0b), gr = K.dye(0x1c1c1e);
    H.bar(K.dye(0x020202), V(-0.165, 0.075, -0.003), V(0.165, 0.075, -0.003), 0.004, 0.135, up); B.bar(gr, V(-0.175, 0.075, -0.010), V(0.175, 0.075, -0.010), 0.014, 0.150, up); B.bar(dk, V(-0.165, 0.075, -0.0005), V(0.165, 0.075, -0.0005), 0.004, 0.138, up); B.bar(K.dye(0x5c5f62), V(-0.03, 0.132, -0.019), V(0.03, 0.132, -0.019), 0.005, 0.014, up);
    B.hang(P); H.hang(G); P.name = "glove_flap"; G.name = "glove_box"; G.add(P); G.position.set(x, y, z); G.visible = false; f.add(G); return (c._flap = { f: f, G: G, P: P, t: 0, want: 0 });
  }
  function swing(c, F, dt) {
    if (F.t === F.want) return; F.t = F.want > F.t ? Math.min(1, F.t + dt / 0.35) : Math.max(0, F.t - dt / 0.3); const e = F.t * F.t * (3 - 2 * F.t); F.P.rotation.x = -1.42 * e; F.G.visible = F.t > 0; const T = c._things; if (!T) return;
    // (they lie on the flap's inside and come out of the dash with it, and go back in with it)
    if (F.t > 0) T.v.forEach((q, k) => { if (q.gone || q.mesh) return; const m = model(q); if (!m) return; const z = m.userData.size, big = Math.max(z.x, z.z); if (big > 0.30) m.scale.setScalar(0.30 / big); m.position.set(k ? -0.08 : 0.04, 0.081, 0.005); m.rotation.set(Math.PI / 2, 0.25, 0); F.P.add(m); q.mesh = m; }); else T.v.forEach((q) => { if (q.mesh) { q.mesh.parent && q.mesh.parent.remove(q.mesh); q.mesh = null; } });
  }
  let inCar = null;
  CBZ.cityGloveBox = function () {
    const P = CBZ.player, c = P && P._vehicle;
    if (!c || !P.driving || P.dead || g.state !== "playing" || !CBZ.economyMode?.() ||
        Math.abs(P.speed || 0) > 1.2 || Math.abs(c.v || 0) > 1.2) return false;
    const T = of(c), F = T && flap(c);
    if (!F) return false;
    inCar = c;
    if (F.want && F.t < 1) return true;
    if (F.want && !left(T.v).length) { F.want = 0; return true; }
    if (F.want) return take(c, T.v);
    F.want = 1;
    sfx("door_open");
    if (!left(T.v).length) note(T.v.length ? "Empty now." : pick(["The handbook, and nothing else.", "Old receipts.", "Empty."], roll((c._luck || 0.3) + 1, 5)), 2);
    return true;
  };
  // Keep the actual compartment reachable without a standing HUD prompt.
  CBZ.cityGloveBoxHit = function (ray) {
    const c = CBZ.player?._vehicle, F = c?._flap;
    if (!ray || !F || !F.G.visible || !CBZ.carFpActive?.()) return false;
    F.G.updateWorldMatrix(true, true);
    if (!ray.intersectObject(F.G, true).length) return false;
    return CBZ.cityGloveBox();
  };
  CBZ.onUpdate(33.36, function (dt) {
    if (g.state === "playing" && CBZ.economyMode && CBZ.economyMode()) vansNear(dt);
    const P = CBZ.player;
    if (readIn && !(P && P.driving && P._vehicle === readIn)) fold();
    if (sheetT > 0) { sheetT -= dt; if (sheetT <= 0) sheetT = -1; }
    const cockpit = P && P.driving && !P.dead && g.state === "playing" && CBZ.economyMode?.() && CBZ.carFpActive?.();
    if (inCar?._flap) {
      const c = inCar, far = !(P && P.driving && P._vehicle === c);
      if (far || Math.abs(P.speed || c.v || 0) > 4) c._flap.want = 0;
      swing(c, c._flap, dt);
      if ((far || !cockpit) && !c._flap.t) { c._flap.G.visible = false; inCar = null; }
    }
    if (!cockpit || !P._vehicle || inCar && inCar !== P._vehicle) return;
    const c = P._vehicle, F = c._flap || (of(c) && flap(c));
    if (F) { F.G.visible = true; inCar = c; }
  });

  // ---- THE BOOT, through its own prompt (city/cartrunk.js verbFor, cityTrunkUse)
  const boot = (c) => { const T = of(c); return T ? left(T.b) : []; };
  function show(c, open) { const T = c._things || (open ? of(c) : null); if (!T) return; if (open) lay(c, T); else if (!CBZ.carTrunk.of(c) || CBZ.carTrunk.of(c).lid) for (const e of T.b) if (e.mesh) { e.mesh.parent && e.mesh.parent.remove(e.mesh); e.mesh = null; } }

  /* ---- THE MORNING. */
  const SAID = {
    baker: ["They were in the van. They took the bread.", "I was up at two for that."], plumber: ["No. The tools. All of it?", "There's a house with no water, and me with no tools."], thief: ["Nothing's missing.", "There was never anything in there. Understand?"],
    trade: ["Somebody's been in my car.", "My tools. How am I supposed to work today?"], family: ["They took the shopping. The shopping!", "Who steals milk?"], student: ["No. No, no, no.", "I still owe money on that."], cab: ["There goes last night.", "Twelve hours. For nothing."],
    old: ["They left the car. They took what was in it.", "What would anybody want with that?"], tidy: ["I only left it here one night."], rich: ["Unbelievable.", "One night. I leave it here one night."], dark: ["Nothing's missing.", "I said nothing's missing. Keep walking."], letter: ["They left the car. They took the letter.", "What would anybody want with it?"], posted: ["Somebody took my letter.", "They even mailed it for me. She called me last night!"],
  };
  const PERSON = { baker: { archetype: "worker", job: "baker", age: 55 }, plumber: { archetype: "worker", job: "plumber", age: 44 }, thief: { archetype: "resident", job: "mover", age: 33 }, trade: { archetype: "worker", job: "fitter", age: 41 }, family: { archetype: "resident", job: "parent", age: 36, gender: "f" }, student: { archetype: "resident", job: "student", age: 22 }, old: { archetype: "resident", job: "pensioner", age: 74, gender: "m" }, cab: { archetype: "worker", job: "cab driver", age: 48 }, tidy: { archetype: "resident", job: "clerk", age: 39 }, rich: { archetype: "exec", job: "director", age: 52 } };
  let him = null, look = 0;
  const near = (c) => { const p = CBZ.player && CBZ.player.pos; return p ? Math.hypot(c.pos.x - p.x, c.pos.z - p.z) : 1e9; };
  function lines(R) { const L = R.t.filter((t) => /^Letter/.test(t)); if (R.p) return SAID.posted; if (R.w === "thief") return SAID.thief; if (R.dark) return SAID.dark; if (L.length) return SAID.letter; return SAID[R.w] || SAID.tidy; }
  // a van: beside its ramp, looking in; the ramp down
  function beside(c) { const f = frame(c); f.updateWorldMatrix(true, false); const a = new THREE.Vector3(1.35, 0, -3.35).applyMatrix4(f.matrixWorld), b = new THREE.Vector3(0, 0, -1.6).applyMatrix4(f.matrixWorld); return { x: a.x, z: a.z, faceX: b.x, faceZ: b.z }; }
  function door(c, on) { const h = c.model.body === "van" && hold(c); if (h && !h.inert) { if (on) h.openRamp(); else h.closeRamp(); } else if (CBZ.carTrunk) CBZ.carTrunk.lid(c, on); }
  function stand(c, key, R) {
    const V_ = hold(c) || (c.model.body === "van" && CBZ.cityVehicleHoldAdopt ? CBZ.cityVehicleHoldAdopt(c) : null), at = V_ && !V_.inert && c.model.body === "van" ? beside(c) : CBZ.carTrunk && CBZ.carTrunk.standAt(c); if (!at || !CBZ.cityPostNpc) return false; if (CBZ.npcMintSafe && !CBZ.npcMintSafe(at.x, at.z, 15)) return false;
    const p = CBZ.cityPostNpc(at.x, at.z, Object.assign({ src: "carthings:owner", kind: "civilian", wealth: 0.4, aggr: 0.1, guard: true, homeGuard: true, face: Math.atan2(at.faceX - at.x, at.faceZ - at.z) }, PERSON[R.w] || PERSON.tidy)); if (!p) return false;
    door(c, 1); him = { p: p, c: c, key: key, R: R, k: 0, t: 0.8 }; R.n = day(); R.m = 255; const T = of(c); if (T) for (const e of T.b.concat(T.v)) e.gone = true; dirty();
    if (CBZ.interactions && CBZ.interactions.registerFor && !R.dark) CBZ.interactions.registerFor(p, { id: "car-give-back", slot: "e", prio: 30, label: "Give it back", canShow: () => !!him && him.p === p && !R.p && back(R).length > 0, onSelect: () => give() });
    return true;
  }
  // what of it the player still has on him
  function back(R) { const E = econ(); if (!E.count) return []; return R.t.map((t) => t.split(":")[0]).filter((n) => (n === "Groceries" ? E.count("Milk") > 0 && E.count("Bread") > 0 : n !== "Cash" && E.count(n) > 0)); }
  function give() {
    if (!him) return; const E = econ(), R = him.R, L = back(R); if (!L.length) return; for (const n of L) { if (n === "Groceries") { E.take("Milk", 1); E.take("Bread", 1); } else { E.take(n, 1); if (n === "Letter") forget(him.key); } } R.t = R.t.filter((t) => L.indexOf(t.split(":")[0]) < 0); him.k = 99; if (CBZ.citySay) CBZ.citySay(him.p, R.w === "old" ? "You read it, didn't you. It's all right. Thank you." : "Where did you... No. Thank you. Really.", null, 3.4); if (CBZ.cityRelations && CBZ.cityRelations.nudge) try { CBZ.cityRelations.nudge(him.p, 20); } catch (e) {} dirty(); if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
  }
  const pocketed = () => { const S = saved().letters; return S ? S.L : []; };
  function forget(key) { const S = saved().letters; if (S) S.L = S.L.filter((q) => q[0] !== key); }
  function post() { const L = pocketed(), i = L.findIndex((q) => LETTERS[q[1]] && LETTERS[q[1]].mine); if (i < 0) return; const q = L.splice(i, 1)[0], E = econ(); if (E.take) E.take("Letter", 1); const R = q[0] && saved()[q[0]]; if (R) { R.p = 1; if (R.n) { R.n = 0; R.d = day(); } }      // (he has seen it already: he comes once more, with another face)
    sfx("door_close", { volume: 0.4 }); note("It falls to the bottom of the box.", 2.6); dirty(); }
  CBZ.onUpdate(37.95, function (dt) {
    if ((look -= dt) > 0 || g.state !== "playing") { if (him) talk(dt); return; } look = 0.8; if (!(CBZ.economyMode && CBZ.economyMode())) return; const h = hour(), d = day(), S = saved();
    if (him) { const p = him.p, gone = p.dead || !p.group || !p.group.parent || him.c._scrapped || !him.c.group || !him.c.group.parent, away = near(him.c); if (gone) him = null; else if ((h >= TILL || h < FROM || away > 60) && (away > 90 || !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(p.pos.x, p.pos.z, { minDistance: 18, maxDistance: 1e9, occlusion: true }))) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); door(him.c, 0); him = null; } return; }
    if (h < FROM || h >= TILL) return; const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || !c._home || c.player || c.owned || !c.pos) continue; const key = place(c), R = S[key]; if (!R || R.n || R.d >= d || !R.t || !R.t.length) continue; if (Math.hypot(c.pos.x - c._home.x, c.pos.z - c._home.z) > 3) { R.n = d; dirty(); continue; } if (near(c) < 70 && stand(c, key, R)) break; }
  });
  function talk(dt) { const q = lines(him.R); if (near(him.c) > 11 || him.k >= q.length) return; if ((him.t -= dt) > 0) return; him.t = 4.2; if (CBZ.citySay) CBZ.citySay(him.p, q[him.k], null, 3.4); him.k++; }

  if (CBZ.interactions && CBZ.interactions.register) CBZ.interactions.register("mailbox", { id: "mailbox-post", slot: "e", prio: 40, label: "Post the letter", canShow: () => pocketed().some((q) => LETTERS[q[1]] && LETTERS[q[1]].mine), onSelect: post });

  CBZ.carThings = { of: of, boot: boot, verb: (c) => "Take " + word(boot(c)[0]), take: (c) => { const T = of(c); return !!T && take(c, T.b); }, show: show, glove: (c) => { const T = of(c); return T ? left(T.v) : []; }, letters: LETTERS, fold: fold, post: post, owner: () => him, clear: (c) => { if (c._things) { lift(c._things); c._things = null; } },
    audit: function () { const n = { cars: 0, boot: 0, glove: 0, dark: 0, worth: 0 }; for (const c of CBZ.cityCars || []) { const T = of(c); if (!T) continue; n.cars++; n.boot += left(T.b).length ? 1 : 0; n.glove += left(T.v).length ? 1 : 0; for (const e of left(T.b).concat(left(T.v))) { if (e.dark) n.dark++; const it = econ().ITEMS[e.n]; n.worth += e.cash || (it ? it.value * e.c : 0); } } return n; } };
})();
