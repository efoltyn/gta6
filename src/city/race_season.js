/* ============================================================
   city/race_season.js: SIX RACE DAYS, NINE DRIVERS, AND WHOSE CAR IT IS.
   (Gang City, the Bullring)

   Read as the Racer: he won his first race, was paid 5,000 dollars, walked down the
   tunnel and back, and did it again: seventeen thousand an hour, nine cars with
   nobody in them, no reason to come back tomorrow. The race is good (race/, city/
   speedway_race.js); what stood round it was missing. This file is only that:

     A RACE DAY     two heats and a final, on any day he comes; one a day. After the
                    flag he brings the car round to the line and stops, and they line
                    up again. After the final the day is over: driving on is practice
     THE TABLE      painted on the garage wall beside the tunnel's door, after every
                    race. Nine names and his. Points from every race, most from finals
     THE MONEY      little at first, and more every day: his is Dale's car and Dale's
                    purse, he has a driver's share
     DALE           keeps number 17. Eighth or worse in the final is a bad day; after
                    the third somebody else sits in it. He rings when that one breaks
                    his wrist
     WALT PRYCE     in 54, thirty years at it. Tells him how it is done, and who to look
                    out for. When he is asked to, he opens the door on the last lap
     COLE BRANDT    in 11, the fastest. The second day he puts him in the wall
                    (race/race_ai.js grudge). Beaten up in the pits he does not race the
                    next day, and Dale counts that as one of the bad ones
     DAWSON TYRES   pays for a top five in the final, from the first one he has
     THE LAST DAY   counts double, and decides it. The champion gets number 17: from then on the whole
                    purse is his, and nobody gives his seat away. Three days later it
                    begins again

   They are in their cars while it runs; you meet them at the garages after the final.
   Saved with the life (w.racing).

   API  CBZ.raceSeason   (city/speedway_race.js asks)
     may()            "race" | "practice" | "out": what sitting down on the grid is today
     deal(ses)        who has an opinion of him today, before the grid is laid
     go(kind)         the race has begun: a word in his ear
     flag(place)      he crossed the line as this one: -> what it pays
     results(order)   the race is over (entries, in order); he may not have finished it
     drop()           he got out before the lights: nothing happened
     more()           another one today: the line is waiting for him
     tick(dt, F)      the people, the table
     state()          for tools
   Flag: CONFIG.RACE_SEASON (?cfg_RACE_SEASON=0)
   LOAD: after race/race_core.js, before or after speedway_race.js (asked at run time).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, RC = CBZ && CBZ.race && CBZ.race.core;
  if (!CBZ || !CBZ.game || !RC || CBZ.raceSeason) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}), THREE = window.THREE; if (CFG.RACE_SEASON == null) CFG.RACE_SEASON = true;
  const K = function () { return CBZ.cityFirstKit || null; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, SW = function () { return CBZ.speedway; };
  const money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  const ORD = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Last"], NUM = ["no", "one", "two", "three", "four", "five", "six"];
  const DAYS = 6, HEAT = [10, 8, 6, 5, 4, 3, 2, 1, 0, 0], FINAL = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6];
  const PURSE = [500, 700, 1000, 1500, 2200, 4000], SHARE = [1, 0.68, 0.5, 0.38, 0.3, 0.24, 0.18, 0.13, 0.09, 0.06], ACROSS = 0.3, TYRES = [100, 150, 200, 300, 450, 800], TITLE = [5000, 2000, 1000];      // the final's winner, by day; a heat pays this part of it
  const BAD = 7, OUTS = 3, REST = 3, BRANDT = 2, PRYCE = 7, HIS = 5;            // places from here are a bad day (0 = first); how many he may have; days between seasons; their places on the grid
  const FULL = { Harlan: "Ray Harlan", Okafor: "Ike Okafor", Brandt: "Cole Brandt", Castillo: "Tito Castillo", Kessler: "Jan Kessler", Lindqvist: "Per Lindqvist", Marchetti: "Gino Marchetti", Pryce: "Walt Pryce", Tanaka: "Ken Tanaka", Doyle: "Mick Doyle", Keane: "Bill Keane" };

  function ledger() { return CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; }
  function fresh(n, own) { return { n: n, day: 0, heat: 0, rest: -1, pts: {}, bad: 0, tyres: 0, out: 0, own: own ? 1 : 0, said: {} }; }
  function book() { const w = ledger(); if (!w) return null; let R = w.racing; if (!R || !R.pts) R = w.racing = fresh(1); if (R.next && day() >= R.next) R = w.racing = Object.assign(fresh(R.n + 1, R.own), { tyres: R.tyres }); return R; }
  function save() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }
  const on = function () { return CFG.RACE_SEASON !== false; };

  /* ---- a voice in his ear, one breath after the other */
  let WORDS = []; const radio = function () { WORDS = []; for (let i = 0; i < arguments.length; i++) if (arguments[i]) WORDS.push({ t: i ? 3.6 : 0.1, l: arguments[i] }); };
  function speaks(dt) { if (CBZ.camIntroActive && CBZ.camIntroActive()) return; if (!WORDS.length || (WORDS[0].t -= dt) > 0) return; const w = WORDS.shift(); if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(w.l, { secs: 3.4 }); } catch (e) {} } }
  const post = function (from, text) { if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); } catch (e) {} } };

  // ---------------------------------------------------------------- the rules
  function may() { const R = book(); if (!R || !on()) return "race"; if (R.next || R.rest === day()) return "practice"; return R.out ? "out" : "race"; }
  function table(R) { const L = Object.keys(R.pts).map(function (k) { return { k: k, n: R.pts[k] }; }); L.sort(function (a, b) { return b.n - a.n || (a.k === "me" ? -1 : b.k === "me" ? 1 : 0); }); return L; }
  const rank = function (R) { const T = table(R), i = T.findIndex(function (r) { return r.k === "me"; }); return i < 0 ? 9 : i; };
  let RUN = null;                                                              // the race that is on: { kind, place, paid, shoved }
  function deal(ses) {
    const R = book(); if (!R || !on() || !ses) return; const E = ses.entries, hurt = R.hurt === R.day || !!R.dead, set = function (i, o) { const e = E[i]; if (!e._own) e._own = e.preset; e.preset = Object.assign({}, e._own, o); };
    set(BRANDT, { grudge: hurt || may() !== "race" || !R.day ? 0 : R.day === 1 && R.heat === 2 && !R.wall ? 2 : 1, skill: hurt ? 0.6 : E[BRANDT]._own ? E[BRANDT]._own.skill : E[BRANDT].preset.skill }); set(PRYCE, { friend: !!R.tow });
  }
  function go(kind) {
    const R = book(); RUN = { kind: kind, place: 0, paid: 0, day: R ? R.day : 0 }; if (!R || !on()) return;
    if (kind === "practice") { if (R.said.pr !== day()) { R.said.pr = day(); radio("This is practice. Nobody pays for it.", R.next ? "" : "Tomorrow counts again."); } return; }
    if (R.heat === 1) { radio("Second heat. The points are for the table."); return; }
    if (R.heat === 2) { const b = R.pts.Brandt | 0, m = R.pts.me | 0; radio(R.day === DAYS - 1 ? "The last one. " + (m > b ? "You're " + (m - b) + " ahead of Brandt." : m < b ? "Brandt is " + (b - m) + " ahead of you." : "You're level with Brandt.") : "This is the final. This one pays.", R.day === 1 && !R.wall ? "Eleven is looking at you. Mind the wall." : R.tow ? "Pryce says: on his bumper, last lap." : ""); return; }
    if (!R.day) radio(R.own ? "Your car, your purse. Two heats and a final." : "Two heats and a final. Stay off the wall.", R.own ? "" : "All ten get paid. The final pays best."); else radio("Day " + NUM[R.day + 1] + " of six. " + (R.day === DAYS - 1 ? "Today it all counts double." : "Two heats and a final."), table(R).length ? rank(R) ? "You're " + ORD[rank(R)].toLowerCase() + " on the table." : "You lead the table." : "");
  }
  const purse = function (R, heat, place) { return Math.max(5, Math.round(PURSE[Math.min(R.day, DAYS - 1)] * SHARE[place] * (heat === 2 ? 1 : ACROSS) * (R.own ? 2 : 1) / 5) * 5); };
  function flag(place) {
    const R = book(), p = Math.max(0, Math.min(9, place - 1)); if (!RUN) RUN = { kind: may(), day: R ? R.day : 0 }; RUN.place = p + 1; if (!R || !on() || RUN.kind !== "race") return 0;
    const n = purse(R, R.heat, p); RUN.paid = n; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); let more = 0;
    if (R.heat === 2 && R.tyres && p < 5) { more = TYRES[R.day]; CBZ.city.addCash(more); }
    if (R.heat < 2) radio((p ? ORD[p] : "You won it") + ". " + money(n) + " for you.", "Bring her round to the line and stop.");
    else radio((p ? ORD[p] : "You won it") + ". " + money(n) + (more ? ", and " + money(more) + " from Dawson." : "."), "That's the day. Park her and come to the garages.");
    save(); return n;
  }
  // everybody's points, when the last of them is home (or he has got out)
  function results(order) {
    const R = book(), W = RUN; RUN = null; if (!R || !on() || !W || W.kind !== "race" || !order) return; const fin = R.heat === 2, P = (fin ? FINAL : HEAT).map(function (n) { return R.day === DAYS - 1 ? n * 2 : n; });
    const L = order.filter(function (e) { return !e.player; }), me = W.place ? W.place - 1 : 9; let i = 0;
    for (let p = 0; p < 10; p++) { if (p === me) { R.pts.me = (R.pts.me | 0) + (W.place ? P[p] : 0); continue; } const e = L[i++]; if (!e) break; const n = e.i === HIS ? "" : e.name; if (n && n !== "You" && !(e.i === BRANDT && (R.dead || R.hurt === R.day))) R.pts[n] = (R.pts[n] | 0) + P[p]; }
    const b = order.find(function (e) { return e.i === BRANDT; }); if (b && b.driver && b.driver.shoves > 0) { R.wall = 1; R.shoved = R.day; } if (fin) R.beat = b && W.place && order.indexOf(b) > me ? 1 : 0;
    R.lastPlace = me; if (!fin) R.heat++; else over(R, me, !!W.place); BD.dirty = true; save();
  }
  function over(R, me, home) {
    R.rest = day(); R.heat = 0; R.day++; R.told = 0;
    if (me >= BAD || !home) R.bad++;
    if (R.day < DAYS) { if (R.bad >= OUTS && !R.own) { R.out = day() + 4; R.tyres = 0; } return; }
    // the season is over
    const k = rank(R); R.done = k + 1; R.next = day() + REST; if (k < 3 && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(TITLE[k]);
    if (!k) { R.own = 1; if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(40); } R.out = 0;
  }
  const more = function () { const R = book(); return !!(R && on() && may() === "race" && R.heat > 0 && !RUN); };

  // ---------------------------------------------------------------- the table on the wall
  const BD = { mesh: null, cv: null, tex: null, dirty: true, root: null };
  function spot(s, u, out) { const f = RC.frame(s), c = SW().toCity(f.x + f.nx * u, f.z + f.nz * u); out = out || {}; out.x = c.x; out.z = c.z; out.nx = -f.nx; out.nz = -f.nz; return out; }      // (nx, nz): toward the track
  const VS = CBZ.race.venue && CBZ.race.venue.spec ? CBZ.race.venue.spec(RC).tunnel : { bayS: 6.5, doorHW: 3.4, garage: { uF: -33.2 } }, WALL = VS.garage.uF, DOOR = VS.bayS, PIER = DOOR + RC.PIT.boxLen / 2;
  function board(root) {
    if (!THREE || !root || typeof document === "undefined") return;
    if (BD.root !== root || !BD.mesh) {
      if (BD.mesh && BD.mesh.parent) BD.mesh.parent.remove(BD.mesh); BD.root = root; BD.dirty = true;
      BD.cv = document.createElement("canvas"); BD.cv.width = 512; BD.cv.height = 400; BD.tex = new THREE.CanvasTexture(BD.cv); if (THREE.SRGBColorSpace) BD.tex.colorSpace = THREE.SRGBColorSpace; BD.tex.anisotropy = 4;
      const q = spot(PIER, WALL + 0.07), G = BD.mesh = new THREE.Group(); G.name = "race-table"; G.userData.dynamic = true; const paint = function (h) { return CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }); };
      const back = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.9, 0.07), paint(0x23272b)), face = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 2.78), new THREE.MeshLambertMaterial({ map: BD.tex }));
      face.position.z = 0.04; G.add(back); G.add(face); G.position.set(q.x, 1.95, q.z); G.rotation.y = Math.atan2(q.nx, q.nz); root.add(G);
    }
    if (!BD.dirty) return; BD.dirty = false; const R = book(), c = BD.cv.getContext("2d"), T = R ? table(R) : []; if (!R || !c) return;
    c.fillStyle = "#f3efe4"; c.fillRect(0, 0, 512, 400); c.fillStyle = "#b3261e"; c.fillRect(0, 0, 512, 54); c.fillStyle = "#fff"; c.textBaseline = "middle"; c.font = "800 30px Arial, sans-serif"; c.textAlign = "left";
    c.fillText("THE BULLRING", 16, 28); c.textAlign = "right"; c.font = "700 22px Arial, sans-serif"; c.fillText(R.next ? "FINAL TABLE" : "DAY " + Math.min(DAYS, R.day + 1) + " OF " + DAYS, 496, 28);
    const N = CBZ.race.session ? CBZ.race.session.NUMBERS : [], M = CBZ.race.session ? CBZ.race.session.NAMES : [];
    const rows = T.length ? T : M.slice(0, 10).map(function (n, i) { return { k: i === HIS ? "me" : n, n: 0 }; });
    rows.slice(0, 10).forEach(function (r, i) {
      const y = 54 + 34.6 * (i + 0.5), me = r.k === "me", j = M.indexOf(r.k); if (me) { c.fillStyle = "#ffd84a"; c.fillRect(0, y - 17, 512, 34); } else if (i % 2) { c.fillStyle = "rgba(0,0,0,.05)"; c.fillRect(0, y - 17, 512, 34); }
      c.fillStyle = "#1b1d20"; c.font = (me ? "800" : "600") + " 23px Arial, sans-serif"; c.textAlign = "right"; c.fillText(String(i + 1), 40, y); c.fillText(String(me ? 17 : N[j] || ""), 98, y); c.textAlign = "left"; c.fillText(me ? (R.own ? "The champion" : R.n > 1 ? "Number 17" : "Rookie") : FULL[r.k] || r.k, 122, y); c.textAlign = "right"; c.fillText(String(r.n), 490, y);
    });
    BD.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the people at the garages
  /* each: where he stands (s along the pits, m before the garage wall), when he is there, what he says when you come up, and what
     you may answer: [label, his answer, what it does] */
  const behind = function (R) { const T = table(R), me = R.pts.me | 0, i = rank(R); return i ? "You're " + ORD[i].toLowerCase() + ". " + ((T[0].n | 0) - me) + " behind " + T[0].k + "." : "You're leading. By " + (me - (T[1] ? T[1].n : 0)) + "."; };
  const next = function (R) { return R.next ? "The new season starts in " + (R.next - day() > 1 ? NUM[R.next - day()] + " days." : "a day.") : R.rest === day() ? "Tomorrow, any time. Day " + NUM[R.day + 1] + " of six." : "Now, if you like. She's on the grid."; };
  const CAST = {
    dale: { name: "Dale Harker", g: "m", age: 52, wears: "coveralls", s: DOOR - 4.4, m: 1.2, here: function (R) { return !R.out || day() >= R.out; }, says: function (R) {
      if (R.back) { R.back = 0; return ["He's in plaster to the elbow. She's yours again.", "Three bad days, same as before."]; }
      if (R.done && R.told !== 9) { R.told = 9; return R.done === 1 ? ["Champion. I never had one in this car.", "She's yours. The papers are in the glove box."] : [ORD[R.done - 1] + " in the season. " + (R.done < 4 ? "That's worth " + money(TITLE[R.done - 1]) + "." : "They know your name now."), next(R)]; }
      if (R.rest !== day() || R.told) return ["She's fuelled. Look at the table if you like."]; R.told = 1; const p = R.lastPlace;
      if (p >= BAD) return R.own ? ["Bad day, boss. She'll be right tomorrow."] : R.bad === 1 ? ["That was a bad one. You get three of those.", "After that somebody else sits in her."] : ["That's two. One more, and I find somebody else."];
      return p < 5 ? ["Top five in the final. I'll take that.", R.day === 1 ? "Your name's on the wall. Have a look." : ""] : ["You brought her home. That's something.", ""]; },
      ask: function (R) { return [["When's the next one?", next(R)], ["How do I stand?", table(R).length ? behind(R) : "Nobody has a point yet."]]; } },
    pryce: { name: "Walt Pryce", g: "m", age: 61, wears: "racer", s: DOOR + 9, m: 1.6, here: function (R) { return R.rest === day(); }, says: function (R) {
      const d = R.day; if (R.shoved === d - 1) return ["He got you. He gets everybody once."]; return [d === 1 ? "First day? You drove clean." : d < 3 ? "You're quicker than the last one he had." : d === DAYS ? (rank(R) ? "You'll have him next year." : "Thirty years, and I never had that. Well done.") : R.tow ? "Last lap, on my bumper. I'll be there." : "I'm too old to win this. You're not."]; },
      ask: function (R) { const d = R.day, L = []; if (R.shoved === d - 1) L.push(["What do I do about him?", "Never sit beside him. Go by, or stay behind."]); if (d === 1) L.push(["Who's the one in eleven?", "Brandt. He'll put you in the wall. You'll see."]); if (d < 3) L.push(["How do you take turn two?", "Low. She wants to climb. Don't let her."]);
        if (d >= 3 && d < DAYS && !R.tow) L.push(["Then help me", "Last lap, sit on my bumper. I'll open the door.", function (Q) { Q.tow = 1; }]); return L; } },
    brandt: { name: "Cole Brandt", g: "m", age: 31, wears: "racer", s: DOOR - 14, m: 1.6, tough: 1, here: function (R) { return R.rest === day() && !R.dead && R.hurt !== R.day - 1 && R.hurt !== R.day; }, says: function (R) {
      const d = R.day; return [d === DAYS && R.own && R.done === 1 ? "Enjoy it. It's one year." : R.shoved === d - 1 ? "You were in my way." : R.beat ? "Enjoy it. It won't happen twice." : d === 1 ? "That's Dale's car. He finds a new one every spring." : "Still here? I thought you'd be home by now."]; },
      ask: function (R) { return R.shoved === R.day - 1 ? [["Try that again", "I'm right here."], ["That's racing", "Now you're learning."]] : [["See you tomorrow", "In your mirror."]]; } },
    dawson: { name: "Joan Dawson", g: "f", age: 44, wears: "suit", s: DOOR - 9, m: 1.3, here: function (R) { return R.rest === day() && !R.tyres && R.day < DAYS && (R.lastPlace < 5 || R.seen); }, says: function (R) { R.seen = 1; return ["Dawson Tyres. I liked that."]; },
      ask: function (R) { return [["What do you pay?", money(TYRES[R.day]) + " tomorrow for a top five. More every day."], ["Put your name on it", "Good. Top five in the final, that's all we ask.", function (Q) { Q.tyres = 1; }]]; } },
  };
  const MEN = {}; let lookT = 0, talking = null;
  const OUT = {}, IN = {};
  function put(id, C, R) {
    const k = K(), q = spot(C.s, WALL + C.m), y = CBZ.floorAt ? CBZ.floorAt(q.x, q.z) || 0 : 0; q.y = y; let at = k.unseen(q) ? q : null, via = null;
    if (!at) { spot(DOOR, WALL - 2.6, IN); spot(DOOR, WALL + 1.4, OUT); IN.y = y; if (k.unseen(IN) && k.hyp(IN, CBZ.player.pos) > 3) { at = IN; via = { x: OUT.x, z: OUT.z, t: 0 }; } }       // out of the door of the garage the tunnel comes up in
    if (!at) return; const p = k.person(at, { k: "race-" + id, seed: "race:" + id, name: C.name, gender: C.g, age: C.age, outfit: C.wears, aggr: C.tough ? 0.8 : 0.2, wealth: 0.5, hp: C.tough ? 130 : 100 }); if (!p) return;
    p.nameKnown = id === "dale"; p._way = via ? [via, q] : null; k.keys(p); MEN[id] = { id: id, C: C, p: p, q: q, ph: "wait", t: 0, more: null };
  }
  const gone = function (m, home) { const k = K(); if (home && k) k.off(m.p); else if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(m.p); } catch (e) {} } delete MEN[m.id]; if (talking === m) talking = null; };
  function man(m, dt, R) {
    const k = K(), p = m.p, P = CBZ.player, D = k.hyp(p.pos, P.pos); m.t += dt;
    if (k.gone(p) || p.ko > 0) { if (m.id === "brandt" && !m.down) { m.down = true; R.hurt = R.day; R.bad += R.own ? 0 : 1; if (p.dead) R.dead = 1; save(); post("Dale", p.dead ? "Brandt is dead. The police were in my garage. That counts, and don't tell me anything." : R.own ? "Brandt is in hospital. They all know it was you." : "You hit Brandt in the pits? That's a bad day, that counts. He's out for tomorrow."); if (R.bad >= OUTS && !R.own && R.day < DAYS) R.out = day() + 4; } if (k.gone(p)) { delete MEN[m.id]; if (talking === m) talking = null; } return; }
    if (k.upset(p)) return; if (!m.C.here(R)) { gone(m, true); return; }
    if (p._way && p._way.length) { const w = p._way[0]; if (!w.t) { CBZ.cityErrand.through(p, w, 1.5); w.t = 0.001; } w.t += dt; if (k.hyp(p.pos, w) < 0.6 || w.t > 9) { p._way.shift(); if (p._way.length) p._way[0].t = 0; } return; }
    k.stand(p, D < 12 ? P.pos : null);
    if (m.more && m.t > 3.2) { const l = m.more; m.more = null; k.say(p, l); }
    if (m.ph === "wait" && D < 5.5 && (!talking || D < k.hyp(talking.p.pos, P.pos) - 0.7) && k.free() && !k.wall(p.pos, P.pos, p.pos.y)) { const L = m.C.says(R); k.say(p, L[0]); m.more = L[1] || null; m.ph = "ask"; m.t = 0; if (talking) talking.ph = "said"; talking = m; save(); }
    if (m.ph === "ask" && D > 7) { m.ph = "said"; m.t = 0; if (talking === m) talking = null; } if (m.ph === "said" && (m.t > 20 || D > 12)) m.ph = "wait";
  }
  let hung = false;
  function hang() {
    const k = K(); if (hung || !k) return; hung = true;
    k.TALKS.push({ who: function () { if (!talking || talking.ph !== "ask" || !k.free()) return null; return k.hyp(talking.p.pos, CBZ.player.pos) < 4.5 ? talking.p : null; }, name: function () { return talking.C.name; }, set: function () {
      const R = book(), m = talking; if (!R || !m) return []; const L = m.C.ask(R).filter(function (r) { return !(m.used && m.used[r[0]]); });
      return L.slice(0, 3).map(function (r, i) { return { id: "race-" + m.id + "-" + i, label: r[0], fn: function () { (m.used || (m.used = {}))[r[0]] = 1; m.more = null; m.t = 0; if (r[2]) { r[2](R); save(); } k.say(m.p, r[1]); } }; });
    } });
  }
  function tick(dt, F) {
    speaks(dt); if (!on()) return; const sw = SW(), P = CBZ.player, w = ledger(); if (!w || !w.racing && !(F && F.built) || !sw || !P || !P.pos) return; const R = book();       // (nobody who never raced is written to)
    // his seat went to another, who has broken his wrist
    if (R.out && day() >= R.out) { R.out = 0; R.bad = 0; R.back = 1; save(); post("Dale", "Keane broke his wrist. The seat is free. You want it back?"); }
    if (R.next && R.lastNext !== R.next && day() >= R.next - 1) { R.lastNext = R.next; save(); post("Dale", "New season tomorrow. Six days, same as before. Come early."); }
    if (!F || !F.built) { for (const id in MEN) gone(MEN[id]); return; }
    const here = sw.distance(P.pos.x, P.pos.z) < 150; board(F.root); hang(); const k = K(); if (!k) return;
    for (const id in MEN) { if (!here) gone(MEN[id]); else man(MEN[id], dt, R); }
    if (!here || (lookT -= dt) > 0) return; lookT = 0.6; const racing = F.ses && (F.ses.phase === "race" || F.ses.phase === "grid");
    for (const id in CAST) if (!MEN[id] && (!racing || id === "dale") && CAST[id].here(R)) { put(id, CAST[id], R); break; }
  }
  CBZ.raceSeason = {
    may: may, deal: deal, go: go, flag: flag, results: results, more: more, tick: tick, words: radio,
    drop: function () { RUN = null; WORDS = []; }, own: function () { const R = book(); return !!(R && R.own); },
    state: function () { const R = book(); return R ? { season: R.n, day: R.day, heat: R.heat, may: may(), bad: R.bad, own: !!R.own, table: table(R), men: Object.keys(MEN), talking: talking ? talking.id : "" } : null; }, _hz: { PURSE: PURSE, SHARE: SHARE },
  };
})();
