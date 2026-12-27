/* ============================================================
   city/barber.js: A HAIRCUT.

   At the desk one asks for a haircut. In his chair one says which. (Owner, 2026-12-23: "I go up to the front desk and it
   shows me all these options for a haircut. You don't ask the front desk guy for what type of haircut you want.")

     the desk     "Haircut" (city/shops.js counterRows): he says to take a seat and goes to the chair
     the chair    sit down in any of his chairs, asked for or not, and he comes to it. "Short", "Longer" or "Curly", and then
                  those of that kind with their prices. He cuts for a few seconds, the hair on the head is the new one
                  (entities/character.js charRestyleHair), it is paid, and one may have it changed again
     the end      one gets up, and he goes back to his counter

   PUBLIC: CBZ.barber = { ask(v), cuts(), state() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.onUpdate) return; const g = CBZ.game, hyp = Math.hypot;
  const cutList = (t) => t.split(", ").map((q) => { const m = /^(\w+) (\d+) (.+)$/.exec(q); return { style: m[1], cost: +m[2], name: m[3] }; });
  const MEN = { Short: cutList("fade 35 Fade, buzz 25 Buzz cut, short 30 Sides, crop 30 Crop"), Longer: cutList("swept 40 Swept over, slick 40 Slicked back, messy 35 Messy"), Curly: cutList("curly 55 Curls, locs 70 Locs, cornrows 80 Cornrows, afro 60 Afro") };
  const WOMEN = { Short: cutList("bob 45 Bob, pixie 40 Pixie, buzz 25 Buzz cut"), Longer: cutList("waves 65 Waves, straight 60 Straight, long 55 Long, ponylow 35 Ponytail, lowbun 40 Bun"), Curly: cutList("curls 65 Long curls, braids 120 Braids, afro 60 Afro, curly 55 Curls, locs 90 Locs, cornrows 80 Cornrows") };
  const cutsFor = () => (CBZ.playerChar && CBZ.playerChar.profile && CBZ.playerChar.profile.fem ? WOMEN : MEN);
  const LONG = 3.4;                // s: the clippers are at work
  let S = null;                    // { v, lot, seat, ph: "asked" | "chair" | "cut", t, cut, at }
  const say = (v, t) => { if (CBZ.citySay && v && !v.dead) CBZ.citySay(v, t, "#ffffff", 2.6); };
  const wears = () => { const r = CBZ.playerChar; return r && CBZ.charHairStyle ? CBZ.charHairStyle(r) : null; };
  const able = (v) => !!v && !v.dead && !v.surrender && !v.rage && !(v.ko > 0) && v.state !== "flee";
  // his chairs are those that turn on a column before a mirror (city/buildings.js, world/island_shops.js: cushion 0.49, 0.62)
  const his = (s) => !!s && (s.cushionH === 0.49 || s.cushionH === 0.62);
  function shopAt(x, z) {
    const A = CBZ.city && CBZ.city.arena, L = A ? (A.shopLots && A.shopLots.length ? A.shopLots : A.lots) || [] : []; let best = null, bd = 1e9;
    for (let i = 0; i < L.length; i++) { const l = L[i], b = l && l.building; if (!b || l.demolished || (l.kind || (b.shop && b.shop.kind)) !== "barber") continue; const d = hyp(l.cx - x, l.cz - z); if (d < Math.max(b.w || l.w || 14, b.d || l.d || 14) * 0.72 && d < bd) { bd = d; best = l; } }
    return best;
  }
  function free(lot, x, z) {
    const b = lot.building, r = Math.max(b.w || 14, b.d || 14) * 0.72; let best = null, bd = 1e9;
    for (const s of CBZ.propSeats || []) if (his(s) && !s.occupant && hyp(s.x - lot.cx, s.z - lot.cz) < r && roomy(s)) { const d = hyp(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  // (nothing stands behind it, where he has to)
  const _wall = { hit: false, t: 0 };
  function roomy(s) { if (!CBZ.rayColliders) return true; _wall.hit = false; const a = Math.sin(s.face), b = Math.cos(s.face); try { CBZ.rayColliders(s.x - a * 0.5, (s.y || 0) + 1.5, s.z - b * 0.5, -a, 0, -b, 1.0, _wall); } catch (e) { return true; } return !_wall.hit; }
  // behind the chair, where a barber stands
  const behind = (s) => ({ x: s.x - Math.sin(s.face) * 0.92, z: s.z - Math.cos(s.face) * 0.92 });
  function come() { const q = behind(S.seat); S.v._keepFree = true; CBZ.cityErrand.go(S.v, q.x, q.z); S.at = false; }
  function home(v, lot) {
    const s = lot && lot.building && lot.building.vendorSpot; if (!able(v) || !CBZ.cityErrand) return;
    if (s) { CBZ.cityErrand.go(v, s.x, s.z); GO.push({ v: v, s: s, t: 0 }); } else { CBZ.cityErrand.free(v); v._keepFree = false; }
  }
  // from where one sees his head: before him from either side, else from behind; the first with room for the lens
  const _hit = { hit: false, t: 0 };
  function view(s) {
    const P = CBZ.player.pos; let best = 0.8, bd = -1; if (!CBZ.rayColliders) return s.face + best;
    for (const o of [0.8, -0.8, 1.5, -1.5, 2.3, -2.3]) { const a = s.face + o; _hit.hit = false; try { CBZ.rayColliders(P.x + Math.sin(a) * 0.5, (P.y || 0) + 1.55, P.z + Math.cos(a) * 0.5, Math.sin(a), 0.2, Math.cos(a), 2.4, _hit); } catch (e) { return a; } const d = _hit.hit ? _hit.t : 9; if (d > 2.2) return a; if (d > bd) { bd = d; best = o; } }
    return s.face + best;
  }
  const GO = [];                   // (on his way back to the counter)
  function end() { const q = S; S = null; if (CBZ.cam) CBZ.cam.close = 0; if (q && CBZ.interactions && CBZ.interactions.stepOf && (CBZ.interactions.stepOf() || {}).t === q.seat) CBZ.interactions.then(q.seat, []); if (q) home(q.v, q.lot); }

  // ---- THE WORDS ----------------------------------------------------------------------
  function words() {
    if (!S || !S.seat || !CBZ.interactions || !CBZ.interactions.then) return;
    const now = wears(), C = cutsFor(), one = (c) => ({ id: "cut-" + c.style, label: c.name + " $" + c.cost, fn: () => cut(c) });
    // (three words at a time)
    const some = (L) => (L.length < 4 ? L.map(one) : [one(L[0]), one(L[1]), { id: "hair-more" + L.length, label: "Something else", next: () => some(L.slice(2)) }]);
    CBZ.interactions.then(S.seat, Object.keys(C).map((k) => ({ id: "hair-" + k.toLowerCase(), label: k, next: () => some(C[k].filter((c) => c.style !== now)) })), { secs: 45, reach: 2.5 });
  }
  function cut(c) {
    if (!S || S.ph === "cut") return; const v = S.v;
    if (!CBZ.playerChar || !CBZ.charRestyleHair) return;
    if ((g.cash | 0) < c.cost) { say(v, "That's " + c.cost + ". You're short."); return; }
    S.ph = "cut"; S.t = 0; S.cut = c; S.done = false; say(v, "Hold still.");
  }
  function done() {
    const c = S.cut, v = S.v; S.done = true;
    if (!CBZ.charRestyleHair(CBZ.playerChar, c.style)) { say(v, "Nothing there for me to cut."); return; }
    if (CBZ.city.spend(c.cost)) { v.cash = (v.cash | 0) + c.cost; if (CBZ.sfx) CBZ.sfx("coin"); }
    (g.cityLook || (g.cityLook = {})).hair = c.name; g.cityHairStyle = c.style; CBZ.city.addRespect(2); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // at the desk
  function ask(v) {
    const lot = v && v.vendor; if (!lot) return; const s = CBZ.propSeats ? free(lot, v.pos.x, v.pos.z) : null;
    if (!s) { say(v, "All my chairs are taken."); return; }
    S = { v: v, lot: lot, seat: s, ph: "asked", t: 0 }; say(v, "Sure. Take a seat."); come();
  }

  CBZ.onUpdate(47.6, function (dt) {
    for (let i = GO.length - 1; i >= 0; i--) { const q = GO[i], v = q.v; q.t += dt; if (!able(v) || S && S.v === v) { GO.splice(i, 1); continue; } if (hyp(v.pos.x - q.s.x, v.pos.z - q.s.z) < 0.9 || q.t > 25) { CBZ.cityErrand.free(v); v._keepFree = false; v.state = "idle"; if (q.s.face != null && v.group) v.group.rotation.y = q.s.face; GO.splice(i, 1); } }
    const P = CBZ.player; if (!P || !P.pos || g.mode !== "city" && !(CBZ.economyMode && CBZ.economyMode(g.mode))) { if (S) end(); return; }
    const seat = P._propSeat;
    if (!S) {
      if (!his(seat) || P.dead) return; const lot = shopAt(seat.x, seat.z), v = lot && lot.building.vendor; if (!able(v)) return;      // (sat down without a word)
      S = { v: v, lot: lot, seat: seat, ph: "asked", t: 0 }; come();
    }
    S.t += dt; const v = S.v, q = behind(S.seat);
    if (!able(v)) { const w = S; S = null; if (CBZ.cam) CBZ.cam.close = 0; if (w.v && !w.v.dead) { w.v._keepFree = false; CBZ.cityErrand.free(w.v); } return; }
    // he sits in another of the chairs than the one that was meant: that one
    if (S.ph === "asked" && his(seat) && seat !== S.seat) { S.seat = seat; come(); }
    if (!S.at && hyp(v.pos.x - q.x, v.pos.z - q.z) < 0.55) { S.at = true; CBZ.cityErrand.stand(v); }
    if (!S.at && hyp(v.pos.x - q.x, v.pos.z - q.z) < 2.7) CBZ.cityErrand.through(v, q, 1.3);      // (the last steps between the chairs go straight)
    if (!S.at && (S.late = (S.late || 0) + dt) > 12) { S.at = true; CBZ.cityErrand.stand(v); }      // (something is in his way: he does it from where he got to)
    if (S.at && v.group) v.group.rotation.y = S.seat.face;
    if (S.ph === "asked") { if (seat === S.seat) { S.ph = "chair"; S.t = 0; S.eye = 0.9; S.to = view(S.seat); if (CBZ.cam) CBZ.cam.close = 1.75; } else if (S.t > 45 || hyp(P.pos.x - S.lot.cx, P.pos.z - S.lot.cz) > 26) end(); return; }
    if (seat !== S.seat) { end(); return; }                      // (he has got up)
    // the first look is at his own head, from the side he has more room on; from then on it is his
    if (S.eye > 0 && CBZ.cam) { S.eye -= dt; let d = S.to - CBZ.cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); CBZ.cam.yaw += d * Math.min(1, dt * 7); CBZ.cam.pitch += (0.46 - CBZ.cam.pitch) * Math.min(1, dt * 7); }
    if (S.ph === "chair") { const st = CBZ.interactions && CBZ.interactions.stepOf ? CBZ.interactions.stepOf() : null; if (!st || st.t !== S.seat) words(); return; }
    if (S.ph === "cut") {
      if (!S.at) { S.t = 0; return; }                          // (he is on his way)
      if (CBZ.charReach && v.char && !(v.char.reachT > 0.12)) CBZ.charReach(v.char, { arm: Math.floor(S.t / 0.55) % 2 ? "l" : "r", dur: 0.6, high: 1, side: -0.2, amt: 0.8 });
      if (!S.done && S.t > LONG * 0.72) done();
      if (S.t > LONG) { S.ph = "chair"; S.t = 0; say(v, "There you go."); words(); }
    }
  });

  CBZ.barber = { ask: ask, cuts: () => { const C = cutsFor(); return C.Short.concat(C.Longer, C.Curly); }, state: function () { return S ? { ph: S.ph, at: !!S.at, seat: [S.seat.x, S.seat.z] } : null; } };
})();
