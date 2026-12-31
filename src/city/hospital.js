/* ============================================================
   city/hospital.js: THOSE WHO LIVED. (Gang City, Frontier)

   A man you shot and who did not die stood up after a while and walked on. He is in
   the hospital now (city/civic_rooms.js, the emergency floor), in a bed, for as
   long as it takes. An officer with a notebook stands at the foot of it by day. His
   wife or his brother sits beside it. One afternoon he wakes, and at five he tells
   the officer what he saw: what you had on, or a mask.

     you may go there   by day somebody is always about; at night nearly nobody
     he knows you       if you have on what you had on then: he says so, and if you
                        only stand there he shouts
     flowers            from the shop downstairs. Whoever never saw your face thanks
                        you; whoever did thinks about it
     money              five hundred, and it was dark that night
     a word             that he remembers nothing. A gun in your hand helps, or not
     at night           there is a machine beside the bed, and it has a switch

   Some die of it the second night, and then somebody asks who did it
   (city/missed.js). The others go home after some days. One who talks is a witness
   like any other: the paper, an officer who looks at your coat, your door at night.

   WHO GETS HERE is not this file's to look for: the street offers a man who was down
   of a wound and lives, once nobody can see him (city/peds.js toHospital), and an
   ambulance crew offers the one they have carried in (city/medics.js). Both call
   admit(); true = he is ours, and his body leaves the street.

   Six at most, saved with the city (w.hospital). Bodies only while you are there:
   three patients, their people, one officer. One look a second.

   API  CBZ.cityHospital
     admit(ped, o)    { byPlayer, by, cause, zone, at } -> true: he is taken in
     list()           who lies there
     here()           the bodies that lie there now, for tools
     act(what)        "ask" | "flowers" | "money" | "word" | "off", to the one you stand at
   Flag: CONFIG.HOSPITAL (?cfg_HOSPITAL=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.cityHospital) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.HOSPITAL == null) CFG.HOSPITAL = true;
  const MOST = 6, BEDS = 3, MONEY = 500, IN = 46, OUT = 72;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }, seeded = function (s) { return CBZ.seedStream ? CBZ.seedStream(s) : Math.random; };
  const MM = function () { return CBZ.cityMissed; }, HIM = function (c) { return c.g === "f" ? "her" : "him"; }, HE = function (c) { return c.g === "f" ? "She" : "He"; }, he = function (c) { return c.g === "f" ? "she" : "he"; };
  const clock = function () { return CBZ.vitals && CBZ.vitals.now ? CBZ.vitals.now() : (CBZ.now || 0) / 1000; }, isYou = function (by) { return !!by && (by === CBZ.player || by.isPlayer === true || by === PA()); };

  let L = [], W = null, acc = 0, WARD = null;                 // who lies there; the ledger; the bodies while you are there
  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (!w) return; w.hospital = L.map(function (c) { const o = {}; for (const k in c) if (k.charAt(0) !== "_") o[k] = c[k]; o.rel = { k: c.rel.k, n: c.rel.n, g: c.rel.g, s: c.rel.s }; return o; }); if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit, 0); }
  function load(w) { empty(); L = w && Array.isArray(w.hospital) ? w.hospital.filter(function (c) { return c && c.n && c.rel; }).map(function (c) { return JSON.parse(JSON.stringify(c)); }) : []; }

  /* ---- what you had on, and when: he remembers the coat of that hour, not the one you wear when they fetch him */
  const COATS = [];
  function coat() { const o = g.cityWornOutfit, id = (o && o.id) || "", m = g.cityMasked ? 1 : 0, l = COATS[COATS.length - 1]; if (l && l.id === id && l.mask === m) return; COATS.push({ t: clock(), id: id, mask: m, o: o ? { id: o.id, name: o.name, tier: o.tier } : null }); if (COATS.length > 12) COATS.shift(); }
  function coatAt(t) { let c = COATS[0]; for (const q of COATS) if (q.t <= t + 0.5) c = q; return c || { id: "", mask: 0, o: g.cityWornOutfit || null }; }
  const HOW = function (s) { return /shot|bullet/.test(s) ? "shot" : /run|crash|car/.test(s) ? "ran down" : /stab|slash|blade/.test(s) ? "stabbed" : /beat|blunt|punch/.test(s) ? "beat" : "hurt"; }, WAS = { shot: "shot", "ran down": "run down", stabbed: "stabbed", beat: "beaten", hurt: "hurt" };

  function admit(p, o) {
    o = o || {}; const M = MM(), V = CBZ.vitals; if (CFG.HOSPITAL === false || g.mode !== "city" || !p || !p.pos || p.dead || p._ward || p._patient || !M || !M.counts || !M.counts(p)) return false;
    coat(); const bad0 = V && V.wasDown ? safe(function () { return V.wasDown(p); }, null) : null, by = o.by || (bad0 && bad0.by) || (p._vt && p._vt.by) || null, me = !!o.byPlayer || isYou(by), at = o.at || p.pos, h = hour(), w = coatAt(bad0 ? bad0.at : clock());
    if (L.length >= MOST) { const k = L.findIndex(function (c) { return c.st === "talked"; }), j = k >= 0 ? k : me ? L.findIndex(function (c) { return !c.me; }) : -1; if (j < 0) return false; unbed(L[j]); L.splice(j, 1); }
    const blood = V && V.blood ? +safe(function () { return V.blood(p); }, 0.8) : 0.8, bad = Math.max(0, Math.min(1, (0.95 - blood) / 0.4)), r = hash(at.x * 1.9, at.z * 2.3, 0x4d1);
    const c = { id: p.name + "#" + day(), n: p.name, g: p.gender === "f" || p.female ? "f" : "m", rel: M.relative(p, p.partner), pic: M.likeness(p), s: "patient:" + p.name, gang: p.gang || null, x: Math.round(at.x), z: Math.round(at.z), day: day(), me: me ? 1 : 0, how: HOW(String(o.cause && o.cause !== "found" ? o.cause : bad0 ? bad0.kind : "shot")), mask: me && w.mask ? 1 : 0, look: me ? w.id : "", wore: me ? M.wore(w.o) : "",
      bad: Math.round(bad * 100) / 100, st: "in", wake: day() + (h >= 6 && h < 11 ? 0 : 1) + (bad > 0.6 && r > 0.5 ? 1 : 0), dies: bad > 0.55 && r < 0.3 ? 1 : 0, bought: 0, scared: 0, gift: 0 };
    p._patient = true; L.push(c); save(); return true;
  }

  /* ---- what the days do with him, wherever you are */
  function days() {
    const n = day(), h = hour(), M = MM(); let ch = false;
    for (const c of L.slice()) {
      if (c.dies && (n > c.day + 1 || n === c.day + 1 && h < 6)) { L.splice(L.indexOf(c), 1); unbed(c); ch = true; if (M && M.bereave) M.bereave(c); continue; }                       // (he did not come through)
      if (c.st === "in" && !c.dies && (n > c.wake || n === c.wake && (h >= 14 || h < 6))) { c.st = "awake"; ch = true; }
      if (c.st === "awake" && (n > c.wake || n === c.wake && (h >= 17 || h < 6))) { c.st = "talked"; ch = true; talks(c); }
      if (c.st === "talked" && n >= c.wake + 2) { L.splice(L.indexOf(c), 1); unbed(c); ch = true; }                                                                                     // (home)
    }
    if (ch) save();
  }
  function paper(t) { const f = CBZ.cityPhoneNotify || CBZ.phoneNotify; if (f) safe(function () { f({ app: "news", from: "Street Desk", text: t }); }, 0); }
  // what he says stays said, whether you got away or not
  function tells(c) { const M = MM(); if (M && M.report && c.me && !c.mask) M.report({ n: c.n, g: c.g, x: c.x, z: c.z, look: c.look, wore: c.wore, rel: c.rel, how: c.how }); }
  function talks(c) {
    const M = MM(); if (!c.me || !M) return;
    if (c.bought || c.scared) paper(c.n + ", who was " + WAS[c.how] + ", who says it was dark and " + he(c) + " saw nobody.");
    else if (c.gang) paper(c.n + " says " + he(c) + " fell down some stairs, but the police don't believe it.");
    else if (c.mask) paper(c.n + " is awake, and says the attacker was wearing a mask.");
    else { tells(c); paper(c.n + " is awake. Police want to talk to a man in " + (c.wore || "dark clothes") + "."); }
  }

  /* ---- the ward, while you are there */
  function house() {
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player.pos, S = A ? (A.shopLots || []).concat(A.lots || []) : []; let best = null, bd = OUT; for (const l of S) { if (!l || l.kind !== "hospital" || l.demolished || !l.building) continue; const d = Math.max(0, Math.hypot(l.cx - P.x, l.cz - P.z) - Math.max(l.w || 20, l.d || 20) / 2); if (d < bd) { bd = d; best = l; } }
    return best ? { lot: best, d: bd } : null;
  }
  // (inside the house and not only on its plot: next door is a bedroom)
  const within = function (l, q) { const b = l.building || {}, a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), dx = q.x - (Number.isFinite(b.ox) ? b.ox : l.cx), dz = q.z - (Number.isFinite(b.oz) ? b.oz : l.cz); return Math.abs(dx * c - dz * s) < (b.w || l.w || 24) / 2 && Math.abs(dx * s + dz * c) < (b.d || l.d || l.w || 24) / 2; }, hidden = function (q) { return !CBZ.leave || CBZ.leave.unseen({ x: q.x, y: q.y, z: q.z }); };
  // (H: a note of whoever asks: he is made a piece at a time meanwhile, H.J, and is there when it is asked again. The whole ward in one step was 75 ms)
  function person(o, q, H) { const s = o.pic || {}, post = CBZ.cityPostSoon ? function (x, z, w) { return CBZ.cityPostSoon(H, x, z, w); } : CBZ.cityPostNpc; return safe(function () { return post(q.x, q.z, { src: "hospital", job: "resident", archetype: "resident", kind: "civilian", gender: o.g, name: o.n, floorY: q.y, rng: seeded(o.s), skin: s.skin, hair: s.hair, hairStyle: s.hairStyle, savedFace: s.own ? Object.assign({}, s.own, { hair: s.hair, hairStyle: s.hairStyle }) : undefined, aggr: 0.1, wealth: 0.35 }); }, null); }
  const lies = function (c) { return !!WARD && WARD.at.some(function (q) { return q.c === c; }); };
  // what one has on in here, and how one lies: on the back, the arms on the blanket (a dress came through the cloth, and an arm bent for the side stood up in the air)
  const FIT = { id: "pyjamas", name: "Hospital Pyjamas", tier: "civ", who: "the ward", price: 0, drip: 0, colors: { torso: 0xcfdfe4, arms: 0xcfdfe4, legs: 0xcfdfe4, collar: 0xa9c3cc, shoes: 0xe8e4dc } };
  function ill(p) { p._allowForcedReveal = true; p._propSleepS = { back: true, fold: false, flat: true, vary: 0.5, phase: hash(p.pos.x, p.pos.z, 0x4d7) * 6 }; p._wornOutfit = FIT; const f = CBZ.cityRedressSoon || CBZ.cityRedressPed; if (f) safe(function () { f(p); }, 0); }
  const chair = function (b) { return (CBZ.propSeats || []).filter(function (x) { return x && !x.occupant && Math.abs(x.y - b.y) < 1 && Math.hypot(x.x - b.x, x.z - b.z) < 1.7; }).sort(function (a, c) { return hyp(a, b) - hyp(c, b); })[0] || null; };
  // no chair: he stands at the bed, on the side where no wall and no other bed is
  function side(b) {
    for (const s of [1, -1]) { const x = b.x - b.hz * s * 0.92 + b.hx * 0.3, z = b.z + b.hx * s * 0.92 + b.hz * 0.3; if (CBZ.wallBetween && CBZ.wallBetween(b.x, b.z, x - b.hz * s * 0.25, z + b.hx * s * 0.25, b.y + 1.2) || (CBZ.propBeds || []).some(function (o) { return o && o !== b && Math.abs(o.y - b.y) < 1 && Math.hypot(o.x - x, o.z - z) < 0.75; })) continue; return { x: x, y: b.y, z: z, fx: b.hz * s, fz: -b.hx * s }; }
    return null;
  }
  function fill(l) {
    // the hospital's own beds (city/civic_rooms.js registers them as "hospital"); a small clinic that has none after a while: what there is
    const all = (CBZ.propBeds || []).filter(function (b) { return b && within(l, b); }), own = all.filter(function (b) { return b.kind === "hospital"; }); if (!own.length && (l._wardWait = (l._wardWait || 0) + 1) < 12) return;
    const B = (own.length ? own : all).filter(function (b) { return !b.occupant; }).map(function (b) { return { b: b, s: chair(b) ? 0 : 1 }; }).sort(function (a, b) { return a.s - b.s || a.b.y - b.b.y || a.b.x - b.b.x || a.b.z - b.b.z; }).map(function (q) { return q.b; });      // (where a visitor can sit; the staff's bunks last)
    if (!WARD) { if (!B.length) return; WARD = { lot: l, at: [], cop: null }; }
    for (const c of L.slice().sort(function (a, b) { return b.me - a.me; })) {
      if (WARD.at.length >= BEDS) break; if (lies(c)) continue; const b = B.filter(function (q) { return !q.occupant && hidden(q); })[0]; if (!b) break;
      const H = c._made || (c._made = {}), p = person(c, b, H); if (!p) { if (H.J) return true; continue; } c._made = null; p._ward = c; ill(p); if (!(CBZ.propSleep && safe(function () { return CBZ.propSleep(p, b, { instant: true }); }, false))) { gone(p); continue; } keep(p); p._bedfast = true; WARD.at.push({ c: c, p: p, b: b, kin: null });
    }
    // somebody sits with him from nine to eight
    const h = hour(); for (const q of WARD.at) if (!q.kin && !q.alone && h >= 9 && h < 20) {
      const s = chair(q.b), up = s ? null : side(q.b), o = s || up; if (!o) { q.alone = 1; continue; } if (!hidden(o)) continue;
      const k = person({ n: q.c.rel.n, g: q.c.rel.g, s: q.c.rel.s }, s ? { x: s.x, y: q.b.y, z: s.z } : up, q.kinH || (q.kinH = {})); if (!k) { if (q.kinH.J) return true; continue; } q.kinH = null; k._ward = q.c; k._allowForcedReveal = true;        // (put there unseen, and whoever walks in finds them: held back till he looked away, the bed was empty)
      if (s && CBZ.propSit && safe(function () { return CBZ.propSit(k, s, { instant: true }); }, false)) { keep(k); q.kin = k; q.spot = null; continue; }
      const t = up || side(q.b); if (!t) { gone(k); q.alone = 1; continue; } k.pos.x = t.x; k.pos.z = t.z; keep(k); q.spot = t; q.kin = k;
    }
    // and an officer with a notebook, by day, at the foot of the bed of whoever has not told him yet
    const q = WARD.at.filter(function (x) { return x.c.me && x.c.st !== "talked"; })[0]; if (!q || WARD.cop || h < 9 || h >= 18 || !CBZ.citySpawnCop) return;
    const b = q.b, s = { x: b.x - b.hx * 1.5, y: b.y, z: b.z - b.hz * 1.5 }; if (!hidden(s)) return; if (CBZ.citySpawnCop.ready && !CBZ.citySpawnCop.ready(false)) return true; const k = safe(function () { return CBZ.citySpawnCop(s.x, s.z, false); }, null); if (!k || !k.pos) return;
    k.pos.x = s.x; k.pos.y = s.y; k.pos.z = s.z; if (k.group && k.group.position !== k.pos) k.group.position.set(s.x, s.y, s.z); if (CBZ.cityPostStand) k._post = safe(function () { return CBZ.cityPostStand(k, { x: s.x, z: s.z, fx: b.hx, fz: b.hz, relaxed: true, kind: "watch", tag: "hospital", job: "police officer" }); }, k._post); notebook(k); k._ward = q.c; WARD.cop = k;
  }
  function notebook(k) { const C = CBZ.carry; if (C && k.char) safe(function () { const o = C.model("notebook"); if (o) C(k.char, o); }, 0); }
  // nobody else plans for them: who lies there is the bed's (_bedfast), who sits or stands beside him stays
  function keep(p) { p.controlled = true; p.path = null; p.finalGoal = null; p.moveOrder = null; p.pause = 0; }
  function free(p) { if (!p) return; p._bedfast = false; p.controlled = false; }
  function gone(p) { if (!p) return; free(p); if (p.dead) return; if ((p._propBed || p._propSeat) && CBZ.propStand) safe(function () { CBZ.propStand(p); }, 0); if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }, 0); }
  function officerOut() { const k = WARD && WARD.cop; if (!k) return; WARD.cop = null; k._ward = null; if (k.dead) return; if (CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(k, "hospital"); }, 0); k._post = null; k.giveUp = true; }
  function unbed(c) { const i = WARD ? WARD.at.findIndex(function (q) { return q.c === c; }) : -1; if (i < 0) return; const q = WARD.at[i]; WARD.at.splice(i, 1); gone(q.p); gone(q.kin); }
  function empty() { if (!WARD) return; for (const q of WARD.at) { gone(q.p); gone(q.kin); } officerOut(); WARD = null; }

  /* ---- you, at his bed */
  const say = function (p, line, secs) { if (p && !p.dead) safe(function () { return CBZ.speech.say(p, line, { secs: secs || Math.max(2.4, line.length * 0.06), force: true, ear: 16 }); }, 0); }, accuse = function (q, type) { const M = MM(); if (M && M.accuse) M.accuse(type, { x: q.b.x, z: q.b.z }); };      // (whoever saw it himself: city/missed.js)
  function at() { const P = CBZ.player && CBZ.player.pos; let b = null, bd = 2.1; if (WARD && P) for (const q of WARD.at) { const d = Math.hypot(q.b.x - P.x, q.b.z - P.z); if (d < bd && Math.abs((q.b.y || 0) - (P.y || 0)) < 1.6 && !q.p.dead) { bd = d; b = q; } } return b; }
  // is somebody looking: his people, the officer, a nurse, anybody on this floor who can see the bed and is awake
  function watched(q) {
    for (const M of [CBZ.cityCops, CBZ.cityPeds]) if (M) for (const p of M) { if (!p || p.dead || p === q.p || p.ko > 0 || !p.pos || p._propBed || Math.abs((p.pos.y || 0) - (q.b.y || 0)) > 1.6 || hyp(p.pos, q.b) > 9 || CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, q.b.x, q.b.z, (q.b.y || 0) + 1.4)) continue; return p; }
    return null;
  }
  const knowsYou = function (c) { const o = g.cityWornOutfit, M = MM(); return !!(c.me && !c.mask && !g.cityMasked && o && o.id === c.look && !(M && M.wore(o) === "ordinary clothes")); }, night = function () { const h = hour(); return h >= 21 || h < 6; };
  function shouts(q, line) { const c = q.c; say(q.p, line, 3); accuse(q, c.how === "shot" || c.how === "stabbed" ? "attempted-murder" : "assault"); c.st = "talked"; c.told = 1; tells(c); save(); }
  function act(what) {
    const q = at(); if (!q || q.busy) return false; const c = q.c, p = q.p, up = c.st !== "in";
    if (what === "ask") {
      const line = !up ? HE(c) + " hasn't opened " + (c.g === "f" ? "her" : "his") + " eyes since they brought " + HIM(c) + " in." : c.st === "talked" ? HE(c) + " has told them what " + he(c) + " knows." : HE(c) + " woke up. The police are coming at five."; if (q.kin && !q.kin.dead) say(q.kin, line, 3.4); else if (CBZ.city && CBZ.city.note) CBZ.city.note(line, 3); return true;
    }
    if (what === "off") {
      if (up || !night()) return false; const w = watched(q); if (w) { say(w, "What are you doing there?", 2.6); accuse(q, "assault"); return true; }
      q.busy = 1; q.t = 0; if (CBZ.sfxAt) CBZ.sfxAt("switch", q.b.x, q.b.z, { volume: 0.7 }); return true;                     // (it takes a few seconds)
    }
    if (!up) return false;
    if (what === "flowers") {
      const E = CBZ.cityEcon; if (!E || !E.take || !E.count || !(E.count("Flowers") > 0) || !E.take("Flowers", 1)) return false; const h = hash(c.x, c.z, 0x4d5), once = !c.gift; c.gift = 1;
      if (!c.me) say(p, "For me? I don't even know you!"); else if (!knowsYou(c)) say(p, "Who are these from? ... Thank you. Nobody else brought me any.", 3.2); else { if (once && h < 0.4) c.bought = 1; say(p, c.bought ? "You've got some nerve coming here with flowers. ... It was dark. I didn't see anything." : "You've got some nerve coming here with flowers.", 3.2); } save(); return true;
    }
    if (!c.me || c.st === "talked") return false;
    if (what === "money") {
      const C = CBZ.city; if (!C || !C.spend || !C.spend(MONEY)) return false; p.cash = (p.cash | 0) + MONEY; if (CBZ.sfx) CBZ.sfx("coin");
      if (hash(c.x + 3, c.z, 0x4d6) < 0.75 + (c.gift ? 0.2 : 0) - c.bad * 0.2) { c.bought = 1; say(p, c.gang ? "I wasn't going to say anything anyway." : "It was dark. I didn't see anybody.", 3); } else say(p, "You think you can buy me for five hundred dollars?", 3); save(); return true;
    }
    if (what === "word") {
      const w = watched(q); if (w && w !== q.kin) { shouts(q, "Officer! It's him! He's here!"); return true; }
      const gun = CBZ.cityHasGun && CBZ.cityHasGun() && !g.cityHolstered ? 0.3 : 0; if (0.35 + gun + Math.min(1, (g.respect || 0) / 200) * 0.25 > hash(c.x, c.z + 5, 0x4d7)) { c.scared = 1; say(p, "I fell. I fell down some stairs.", 3); save(); } else shouts(q, "Nurse! Nurse! It's him!"); return true;
    }
    return false;
  }
  let zoned = false, OFFERS = []; function zone() {
    const I = CBZ.interactions; if (zoned || !I || !I.registerZone) return; zoned = true; const T = { x: 0, y: 0, z: 0, q: null }, awake = function (t) { return !!(t && t.q && !t.q.busy && t.q.c.st !== "in"); }, silent = function (t) { return awake(t) && !!t.q.c.me && t.q.c.st !== "talked" && !t.q.c.bought && !t.q.c.scared; };
    // (what he has brought: one thing has its own word, two stand behind "Give")
    const flower = function (t) { return awake(t) && !!(CBZ.cityEcon && CBZ.cityEcon.count && CBZ.cityEcon.count("Flowers") > 0); }, purse = function (t) { return silent(t) && (g.cash | 0) >= MONEY; };
    I.registerZone({ id: "zone-hospital-bed", kind: "hospitalbed", person: true, prio: 11, driving: false, find: function () { const q = at(); if (!q) return null; T.x = q.b.x; T.y = q.b.top || (q.b.y || 0) + 0.6; T.z = q.b.z; T.q = q; return T; },
      options: OFFERS = [
        { id: "hospital-ask", slot: "e", prio: 4, label: function (t) { return t && t.q && t.q.c.g === "f" ? "Talk to her" : "Talk to him"; }, canShow: function (t) { return !!(t && t.q && !t.q.busy); }, onSelect: function () { act("ask"); } },
        { id: "hospital-give", slot: "i", prio: 3, label: "Give", canShow: function (t) { return flower(t) && purse(t); }, next: function () { return [
          { id: "hospital-flowers", label: "Give flowers", canShow: flower, fn: function () { act("flowers"); } },
          { id: "hospital-money", label: "Give $" + MONEY, canShow: purse, fn: function () { act("money"); } }]; } },
        { id: "hospital-flowers", slot: "i", prio: 3, label: "Give flowers", canShow: function (t) { return flower(t) && !purse(t); }, onSelect: function () { act("flowers"); } },
        { id: "hospital-money", slot: "j", label: "Give $" + MONEY, canShow: function (t) { return purse(t) && !flower(t); }, onSelect: function () { act("money"); } },
        { id: "hospital-word", slot: "k", bad: true, label: "Threaten", canShow: silent, onSelect: function () { act("word"); } },
        { id: "hospital-off", slot: "k", bad: true, label: "Pull the plug", canShow: function (t) { return !!(t && t.q && !t.q.busy && t.q.c.st === "in" && night()); }, onSelect: function () { act("off"); } },
      ] });
    (CBZ.dockWords = CBZ.dockWords || []).push(function () { if (!WARD) return null; const q = at(); if (!q) return null; T.q = q; const L2 = OFFERS.filter(function (o) { return !o.canShow || o.canShow(T); }); return { name: q.c.n, set: L2.map(function (o) { return { id: o.id, label: typeof o.label === "function" ? o.label(T) : o.label, fn: function () { I.fireOn({ t: T, kind: "hospitalbed", layers: [], d: 0 }, o); } }; }) }; });        // (by the thumb: city/interactions.js)
    if (I.describe) I.describe("hospitalbed", function (t) { return { label: t.q.c.n, note: t.q.c.st === "in" ? "Asleep" : "Awake" }; });
  }

  function room(dt) {
    const P = CBZ.player.pos, h = hour();
    for (const q of WARD.at.slice()) {
      const c = q.c, out = function () { const i = L.indexOf(c); if (i >= 0) L.splice(i, 1); WARD.at.splice(WARD.at.indexOf(q), 1); if (q.kin) { q.kin._ward = null; free(q.kin); } save(); };
      if (q.p.dead) { out(); continue; }
      if (q.busy) { q.t += dt; if (q.t > 7) { out(); if (CBZ.sfxAt) CBZ.sfxAt("lockdown", q.b.x, q.b.z, { volume: 0.35 }); if (CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(q.p, { byPlayer: true, force: 0 }, "killed"); }, 0); } continue; }
      const k = q.kin; if (k && (k.dead || k.ko > 0 || k.rage || (g.wanted | 0) > 0 && CBZ.cityHasGun && CBZ.cityHasGun())) { free(k); k._ward = null; q.kin = null; q.alone = 1; }        // (he runs, or he does something about it)
      else if (k && q.spot) { const t = q.spot, E = CBZ.cityErrand; if (hyp(k.pos, t) > 0.4) { if (E) E.go(k, t.x, t.z); } else { if (E) E.stand(k); if (k.group && k.group.rotation) k.group.rotation.y = Math.atan2(t.fx, t.fz); } }
      if (q.kin && (h >= 20 || h < 9) && hidden(q.kin.pos)) { gone(q.kin); q.kin = null; }                                       // (visiting hours)
      // he opens his eyes, and there stands the coat he sees when he shuts them
      if (c.st === "in" || c.told || c.bought || c.scared || Math.hypot(q.b.x - P.x, q.b.z - P.z) > 5 || !knowsYou(c) || CBZ.wallBetween && CBZ.wallBetween(q.b.x, q.b.z, P.x, P.z, (q.b.y || 0) + 1.4)) { q.stare = 0; continue; }
      q.stare = (q.stare || 0) + dt; if (!q.you) { q.you = 1; say(q.p, "You.", 2); } if (q.stare > 11) shouts(q, "It's him! Somebody help! It's him!");
    }
    const k = WARD.cop; if (k && (k.dead || hyp(k.pos, { x: WARD.lot.cx, z: WARD.lot.cz }) > 60)) WARD.cop = null; else if (k && (h >= 18 || h < 9)) officerOut();
  }

  function tick(dt) {
    if ((acc += dt || 0.016) < 1) return; const d = acc; acc = 0; if (g.mode !== "city" || CFG.HOSPITAL === false) { if (WARD) empty(); return; } if (g.state !== "playing") return;
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; load(w); } const P = CBZ.player && CBZ.player.pos; if (!P) return; coat(); zone(); if (!L.length && !WARD) return; days();
    const H = house(); if (WARD && (!H || H.lot !== WARD.lot)) empty(); if (H && H.d < IN && L.length && fill(H.lot)) acc = 0.75; if (WARD) room(d);
  }
  CBZ.onUpdate(41.98, tick);
  CBZ.cityHospital = { admit: admit, list: function () { return L; }, here: function () { return WARD; }, act: act };
})();
