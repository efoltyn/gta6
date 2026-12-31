/* THE LAW OUT HERE, BEFORE ANYTHING IS WRONG.

   A sheriff had two men on a step and a car at the kerb (law.js), and until you shot
   somebody they were furniture: they never spoke, never walked the street, stopped
   nobody. Now they work. One of the two goes round his town and looks at its doors.
   They say good morning, or do not. They stop you for a reason one can see, walk up,
   and TALK: what you say is on the keys, what you do counts as much as what you say.

     why they stop you   a gun in your hand; a car too fast (the cruiser comes after you
                         with its lights on, he gets out, walks to your window); out in
                         the small hours; papers, where they ask for papers; a fine you
                         have not paid; the shop you cleaned out in this town
     what it can come to a word; a look at your papers; a pat-down; a fine, now or in
                         three days; a hundred folded small; the cuffs
     how it gets worse   his hand goes to the grip, his partner comes over, the gun is out
                         and low, it is on you. From there on it is the city's police
                         (city/police.js), and the taser, as for everybody
     whose street it is  sixteen countries: a sheriff who likes a quiet town, an officer
                         of the crown, a junta that wants to see your stamp at midnight
     they remember       the office keeps a page on you: warned, fined, paid, owing, ran

   Everything he does with his hands is entities/officerbody.js: the clipboard, the mic,
   the torch, papers from palm to palm. He is driven from police.js's own loop (`_beatMan`).

     F.beat.now()              { why, at, c } while they are busy with you, or null
     F.beat.page(i)            what office i has on you
     F.beat.fast(mph, l, car)  you were clocked (city/roadrules.js) -> true: it is theirs
     F.beat.stop(why, c)       begin one now (tools, tests)                               */
(function (C) {
  "use strict";
  const F = C && C.frontier; if (!F || !F.lawPlan || !window.THREE) return;
  const g = C.game, THREE = window.THREE, hyp = Math.hypot, safe = (f, o) => { try { const v = f(); return v == null ? o : v; } catch (e) { console.error("[beat]", e); return o; } };
  const day = () => C.dayCount ? C.dayCount() | 0 : 0, hour = () => C.cityHour ? C.cityHour() : 12, now = () => (C.now || 0) / 1000, H1 = (a, b, s) => C.hash01 ? C.hash01(a, b, s) : 0.5;
  const P = () => C.player, me = () => C.city && C.city.playerActor, dist = (a, b) => hyp(a.x - b.x, a.z - b.z), OB = () => C.officerBody;
  const armed = () => !!(C.cityHasGun && C.cityHasGun()), money = (n) => "$" + Math.round(n), say = (p, t, s) => p && t ? safe(() => (F.speak || C.citySay)(p, t, s || Math.min(4.5, 1.6 + t.length * 0.045)), false) : false;

  // ================================================================ whose street it is
  // 0 a town with a sheriff: easy; 1 an office with rules; 2 one does not ask twice
  const TONE = { republic: 0, commune: 0, crown: 1, company: 1, junta: 2, order: 2 };
  const form = (i) => safe(() => F.state.form(F.realm.head(i)), "republic"), tone = (i) => TONE[form(i)] || 0, BRIBE = [0.35, 0.2, 0.75], LATE = [[0.5, 4.6], [0.2, 5], [22.8, 5]];
  const town = (i) => F.places[i] ? F.places[i][0] : "town", late = (i) => { const [a, b] = LATE[tone(i)], h = hour(); return a > b ? h >= a || h < b : h >= a && h < b; };
  // (a country of your own: nobody in it asks you for papers. They know what to call you)
  const yours = (i) => safe(() => F.realm.yours(F.realm.head(i)), false), TITLE = { republic: "President", commune: "Chair", crown: "Your Majesty", company: "Director", junta: "General", order: "Your Grace" };
  /* THE PAGE THEY KEEP ON YOU: { warned: {gun, fast: day}, owe: [[due, $]], ran, rude, paid, good, hello: {name: day}, seen } */
  function page(i) { const d = F.data || (F.data = {}), B = d.law || (d.law = {}); return B[i] || (B[i] = { warned: {}, owe: [], ran: 0, rude: 0, paid: 0, good: 0, hello: {}, asked: {} }); }
  const keep = () => safe(() => F.save && F.save()), owed = (M) => M.owe.reduce((s, q) => s + (day() > q[0] ? q[1] * 2 : q[1]), 0), over = (M) => M.owe.some((q) => day() > q[0]);
  const standing = (i) => { const M = page(i), r = safe(() => F.regard(i).points, 0); return r + M.good * 6 + M.paid * 3 - M.ran * 14 - M.rude * 6; };

  // ================================================================ what they say: [the sheriff's towns, the offices, the hard ones]
  const SAY = {
    hello: [["{hail}", "{hail} Quiet so far.", "{hail} Watch that step, it's loose."], ["{hail}", "Good day."], ["Keep moving.", "Move along."]],
    friend: [["{hail} Good to see you.", "{hail} My wife says hello.", "There you are. Coffee's inside, if you want it."], ["{hail} Always a pleasure.", "{hail} Everything okay?"], ["{hail} You're good, go ahead.", "Go on, go on. I know you."]],
    cold: [["I've got my eye on you.", "I don't want any trouble out of you."], ["Everybody at the station knows your name.", "Step out of line once and I'll arrest you."], ["I know who you are. Don't try anything.", "You again? Keep walking."]],
    owing: [["Don't forget, you owe {n} by {d}."], ["You've got {n} in unpaid fines."], ["You still haven't paid that fine."]],
    hey: [["Hey. Hold up a second.", "You there. Got a minute?"], ["One moment, please.", "Excuse me. Stop there."], ["You! Don't move!", "Stop. Come over here."]],
    gun: [["You want to put that away for me.", "You can carry that here, but it stays in the holster."], ["Holster that. Now, please.", "Not on this street. Put it away."], ["Weapon! Put it away! Slowly!", "Gun down! Do it now!"]],
    gunagain: [["We talked about this. Put it away."], ["I told you once already. Holster it."], ["Again? Put it away, now!"]],
    gun2: [["I'm serious. Put it away.", "Easy now. Holster it, nice and slow."], ["I'm not going to ask nicely again. Put it away."], ["Put it down or I'll shoot!"]],
    gun3: [["Drop it! Don't make me do this!"], ["Drop the gun! Drop it!"], ["Drop it! Now!"]],
    gunok: [["Thank you. That's all I wanted.", "Thank you. Carry it, don't wave it."], ["Good. Keep it there."], ["Good. Hands where I can see them."]],
    who: [["What brings you to {town}?", "Haven't seen you before. Where are you headed?"], ["What is your business here?", "May I ask what you're doing in {town}?"], ["What do you want here?", "Who are you? What are you doing here?"]],
    late: [["Bit late for a walk, isn't it?", "Everybody's asleep. What are you up to?"], ["It's past midnight. What are you doing out here?"], ["Curfew. Why are you on the street?"]],
    again: [["I asked you something."], ["I'm waiting for an answer."], ["Answer me!"]],
    mute: [["Suit yourself. I'll be watching you."], ["Okay. I'm writing that down."], ["Not going to talk? All right, turn around."]],
    pass: [["Okay, have a good trip.", "Fair enough. Drive safe."], ["Then don't let me keep you."], ["Okay. Keep moving."]],
    worked: [["Yeah, I've seen you working. You're fine.", "You're the one hauling those crates, right? Thanks for doing that."], ["Yeah, I heard. Go ahead."], ["You're on the list. Go."]],
    nowork: [["There's always something at the store. Ask there."], ["Then get your boss to register you."], ["Nobody told me about that. Turn around."]],
    home: [["Okay, get home safe."], ["Then go straight home."], ["Okay, then go home."]],
    rude: [["Okay, if that's how you want it. Turn around.", "It's my business now. Arms out."], ["Then we'll do this the hard way. Turn around."], ["Watch your mouth. Arms out. Now!"]],
    papers: [["Do you have any ID on you?"], ["I need to see some ID, please."], ["Papers."]],
    looks: [["Let's see here."], ["One moment."], ["Don't move."]],
    paperok: [["{home}, huh? You're a long way from home. Okay, you're good."], ["{home}. This looks fine. Have a good day."], ["{home}. It checks out. This time."]],
    paperhome: [["You're a local. Go ahead."], ["Oh, you're a citizen. Sorry about that."], ["Citizen. Go."]],
    paperbad: [["You don't have a visa. You need to get one at the town hall."], ["You don't have a visa. That's a {n} fine."], ["No visa. That's {n} or a night in jail."]],
    nopapers: [["Bring it with you next time."], ["Then I'll have to search you. Turn around."], ["No ID? Turn around!"]],
    frisk: [["Turn around for me. Arms out."], ["Turn around, please. Arms away from your body."], ["Turn around! Arms out!"]],
    still: [["Hold still."], ["Stand still, please."], ["Still!"]],
    clean: [["You're clean. Have a good one."], ["Okay, you can go."], ["Nothing. Go."]],
    hasgun: [["You've got a {gun}. Keep it holstered and we won't have a problem."], ["That's a {gun}. Leave it right where it is."], ["A {gun}? I'm taking that."]],
    fast: [["You were doing {v}. It's {l} through here.", "{v} in a {l}. There are kids on this street."], ["I had you at {v}. The limit is {l}."], ["You were doing {v}! The limit's {l}! Are you trying to kill somebody?"]],
    licence: [["Licence, please."], ["Your licence."], ["Licence."]],
    let: [["Slow down, all right? I'll let you go with a warning.", "I'll let it go this once."], ["I'm giving you a warning. Don't do it again."], ["You're lucky I'm in a good mood. Get out of here."]],
    fine: [["It's a {n} fine. You can pay me now or at the station by {d}."], ["That's {n}. Pay now or by {d}."], ["{n}. Now."]],
    paid: [["Thank you. Take it easy."], ["Thank you. Drive carefully."], ["Good. Go."]],
    later: [["By {d}. After that it's double."], ["You have until {d}. Then it doubles."], ["By {d}. I know where to find you."]],
    broke: [["If you don't have it now, you've got until {d}."], ["You don't have it? Then it's due {d}."], ["You don't even have that? You've got until {d}."]],
    bribeok: [["...You know, I may have read it wrong. Go on."], ["My radar gun must be acting up. Have a nice day."], ["See? No paperwork."]],
    bribeno: [["Did you just try to buy me?"], ["That was a mistake."], ["That's an insult. Turn around."]],
    owe: [["You still owe the office {n}."], ["You've got {n} in fines, and they're overdue."], ["You owe {n}. Pay it now."]],
    owe2: [["Then you'll do it in jail time."], ["Then you're coming with me."], ["Then you're coming with me!"]],
    shop: [["Somebody robbed {shop}. The description sounds a lot like you.", "I need to talk to you about the robbery at {shop}."], ["{shop} got robbed, and witnesses saw you there."], ["You're the one who robbed {shop}."]],
    shop2: [["That's what they all say. Arms out."], ["Then you won't mind if I look. Turn around."], ["We'll see. Turn around!"]],
    stolen: [["This car isn't yours. Step out for me."], ["This car's been reported stolen. Step out."], ["This car's stolen! Get out! Now!"]],
    stay: [["Stay in the car for me."], ["Please stay in your car."], ["Back in the car!"]],
    plate: [["Run a plate for me."], ["Dispatch, I need you to run a plate."], ["Can you check this plate?"]],
    cuffs: [["Turn around. Hands behind your back."], ["You're under arrest. Hands behind your back."], ["Hands on your back!"]],
    hold: [["We're not done here.", "Hey. Come back here."], ["I haven't finished."], ["Stay where you are!"]],
    ran: [["Hey! Stop!"], ["Stop! Stop there!"], ["Stop or I'll shoot!"]],
    gone: [["All right. I know what you look like."], ["I have your description."], ["Go ahead, run. I'll find you."]],
    go: [["Take care."], ["Good day."], ["Go."]] };
  const hail = () => { const h = hour(); return h < 11.5 ? "Morning." : h < 17.5 ? "Afternoon." : "Evening."; }, DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], dueDay = (d) => DAYS[((d % 7) + 7) % 7];
  let nth = 0;
  function line(i, k, v) { const L = SAY[k][tone(i)] || SAY[k][0], t = L[Math.floor(H1(nth++, day(), i) * L.length) % L.length]; return t.replace(/\{(\w+)\}/g, (m, q) => q === "hail" ? hail() : q === "town" ? town(i) : v && v[q] != null ? v[q] : ""); }

  // ================================================================ his hands and his legs (H: city/police.js, this frame)
  function act(c, name, o) { const B = OB(); if (!B) return null; if (c._beatAct && c._beatAct !== name) { safe(() => B.stop(c, c._beatAct)); c._beatAct = null; } if (!name) return null; const on = safe(() => B.on(c, name), null); if (on) return on; c._beatAct = name; return safe(() => B.start(c, name, o || {}), null); }
  // by the streets, round the corners; -> true: there
  function walk(c, w, x, z, v, near, dt, H) {
    const d = hyp(x - c.pos.x, z - c.pos.z); if (d <= near) { w.way = null; return true; }
    if (!w.way || hyp(w.gx - x, w.gz - z) > 3) { w.gx = x; w.gz = z; w.way = d > 12 && C.cityByCorners && safe(() => C.cityByCorners(c.pos.x, c.pos.z, { x, z }, C.city.arena), null) || [{ x, z }]; }
    const W = w.way; while (W.length > 1 && hyp(W[0].x - c.pos.x, W[0].z - c.pos.z) < 1.6) W.shift(); const q = W.length > 1 ? W[0] : { x, z };
    H.go(q.x, q.z, v); w.stuck = hyp((w.sx || 0) - c.pos.x, (w.sz || 0) - c.pos.z) > 0.7 ? (w.sx = c.pos.x, w.sz = c.pos.z, 0) : (w.stuck || 0) + dt; return w.stuck > 9 ? (w.stuck = 0, w.lost = true) : false;
  }
  const face = (c, o, H) => H.stand(Math.atan2(o.x - c.pos.x, o.z - c.pos.z)), free = (c) => !!c && !c.dead && !(c.ko > 0) && !c.swat && !c._call && !c.npcTarget && !c._custodyJob && !c._seizing && !c._arresting && !c.restraint && !c._exitingCar && !c._inUnitSeat && !c.gunstop && !(C.body && C.body.busy && C.body.busy(c));
  const men = (i) => (C.cityCops || []).filter((c) => c._office === i && free(c)), sees = (c, r) => safe(() => C.cityLaw.sight(c, me(), r, false), false);

  // ================================================================ they are busy with you
  let K = null, ROLL = null, quiet = 0, spd = 0, lx = 0, lz = 0;
  const seat = () => !!P().driving, spot = () => { const p = P(), v = p.driving && p._vehicle; return v && v.pos ? v.pos : p.pos; };
  // where he stands to talk: a step from you, or at the driver's window
  function place() { const p = P(); if (p.driving && p._vehicle && C.carDoorSpot) { const s = safe(() => C.carDoorSpot(p._vehicle), null); if (s) { const h = p._vehicle.heading || 0; return { x: s.x - Math.sin(h) * 0.35, z: s.z - Math.cos(h) * 0.35, r: 0.45 }; } } return { x: p.pos.x, z: p.pos.z, r: 1.9 }; }
  // (the window is on the far side of the car: round behind it, as he would. He walked into the passenger's door and stayed there)
  function roundCar(c, s) {
    const v = P().driving && P()._vehicle; if (!v || !v.pos) return s; const h = v.heading || 0, sn = Math.sin(h), cs = Math.cos(h), dm = safe(() => C.vehicleDims(v), null), L = (dm && dm.length || 5) / 2 + 0.2;
    const of = (x, z) => ({ a: (x - v.pos.x) * cs - (z - v.pos.z) * sn, f: (x - v.pos.x) * sn + (z - v.pos.z) * cs }), at = (a, f) => ({ x: v.pos.x + a * cs + f * sn, z: v.pos.z - a * sn + f * cs, r: 0.6, by: true });
    const m = of(c.pos.x, c.pos.z), w = of(s.x, s.z), side = Math.sign(w.a) || 1; if (m.a * side > 0.95 || m.f < -L - 7 || m.f > L + 7) return s;
    return m.f > -L - 0.35 ? at(-side * 1.75, -L - 1.05) : at(side * 1.75, -L - 0.75); }
  function open(why, c, o) {
    if (K || !c) return null; const i = c._office; K = Object.assign({ c, i, why, ph: "come", on: now(), t: 0, nt: 0, rows: [], until: 0, none: null, body: "", sus: 0, away: 0, held: 0, still: 0, w: {}, said: "", rung: 0 }, o); c._beatMan = lead; c._atWindow = null; ROUND.delete(i); const M = page(i); M.seen = day(); keys(c); return K; }
  const LOUD = { hey: 1, ran: 1, hold: 1, gone: 1, gun: 1, gunagain: 1, gun2: 1, gun3: 1 };      // (called across a street, not said to your face)
  const tell = (k, v, s) => { const t = line(K.i, k, Object.assign({ n: money(K.n || 0), d: dueDay(day() + 3), home: homeName() }, v)); K.said = t; if (LOUD[k] && C.citySay) safe(() => C.citySay(K.c, t, null, { secs: s || 2.4, ear: 34 })); else say(K.c, t, s); };
  // a question: what you can say, how long he waits, and what silence is
  const redraw = () => { const I = C.interactions; if (I && I.refresh) I.refresh(); };
  function ask(rows, secs, none) { if (rows.length || K.rows.length) redraw(); K.rows = rows; K.until = secs; K.none = none; K.nt = 0; }
  const then = (secs, fn) => ask([], secs, fn), mode = (m) => { K.body = m; };
  const homeName = () => safe(() => { const id = C.passport.home(), i = F.lands.index(id); return i >= 0 ? F.lands.short(i) : "Juniper"; }, "Juniper");
  const answer = (label, fn) => [label, () => { say(me(), label + ".", 1.6); fn(); }];
  function close(k, v) { if (k) tell(k, v); keep(); mode(""); K.ph = "off"; then(k ? 1.7 : 0.2, release); }
  // he goes back to what he was doing
  function release() { const k = K; if (!k) return; K = null; quiet = now() + 12; for (const c of [k.c, k.two]) if (c) { act(c, null); c._atWindow = null; if (c._beatMan) c._beatMan = null; if (C.npcDrawReason) safe(() => C.npcDrawReason(c, null)); c._restW = 0; } if (k.unit) drive(k); keep(); }
  // it is no conversation any more: stars, and the city's police have it (city/police.js)
  function force(why, stars) { const k = K; if (!k) return; K = null; for (const c of [k.c, k.two]) if (c) { act(c, null); c._restW = 0; c._beatMan = null; c._atWindow = null; if (c._post) { c._postWas = c._post; c._post = null; } c.curTarget = me(); c.sees = true; c.retarget = 1.5; } if (k.run) { k.run.phase = "out"; k.run.beat = false; }
    page(k.i).ran++; if (C.cityRaiseStars) safe(() => C.cityRaiseStars(Math.max(stars || 1, g.wanted | 0), why)); if (C.cityCopSawCrime) safe(() => C.cityCopSawCrime(k.c)); keep(); }
  const pay = (n) => (g.cash || 0) >= n && (n <= 0 || !!safe(() => C.city.spend ? C.city.spend(n) !== false : (g.cash -= n, true), false)) && (C.sfx && safe(() => C.sfx("coin")), true);

  // from palm to palm: yours out, his back (through the window it is his hand alone)
  function handOver(c, item) { const p = spot(), meet = { x: (c.pos.x + p.x) / 2, z: (c.pos.z + p.z) / 2 }, B = OB(); act(c, null); act(c, "pass", { takes: item, meet }); if (B && !seat()) safe(() => B.start(P(), "pass", { gives: item, meet })); }

  // ---------------------------------------------------------------- what is talked about
  const GUN = { sidearm: "pistol", shotgun: "shotgun", carbine: "rifle", smg: "submachine gun", revolver: "revolver", deagle: "pistol", ak47: "Kalashnikov", uzi: "machine pistol" };
  const TALK = {
    gun() { const M = page(K.i); K.bad = 1; mode("grip"); tell(M.warned.gun != null && day() - M.warned.gun < 4 ? "gunagain" : "gun"); K.rung = 0; ask([["Holster it", () => { if (C.cityHolster) C.cityHolster(true); }]], [6, 5, 3.6][tone(K.i)], TALK.gun2); K.watch = gone; },
    gun2() { K.rung = 1; mode("gun"); second(); tell("gun2"); ask([["Holster it", () => C.cityHolster && C.cityHolster(true)]], 4.4, TALK.gun3); },
    gun3() { K.rung = 2; mode("aim"); tell("gun3"); ask([["Holster it", () => C.cityHolster && C.cityHolster(true)]], 3, () => force("Armed, would not put it down", 2)); },
    gunok() { const M = page(K.i), n = M.warned.gun; K.watch = null; M.warned.gun = day(); mode(K.rung ? "grip" : ""); tell("gunok"); if (K.rung || n != null && day() - n < 4 || tone(K.i) === 2) then(1.9, () => tone(K.i) === 2 || K.rung ? TALK.frisk() : TALK.who()); else close(); },
    who() { mode(""); tell(late(K.i) ? "late" : "who"); K.asked = 0; questions(); },
    papers() { mode(""); tell("papers"); K.asked = 0; ask([answer("Here", TALK.reads), answer("I don't have any", () => { K.sus++; tell("nopapers"); tone(K.i) ? then(1.5, TALK.pat) : close(); })], 8, () => { K.sus++; tell("nopapers"); then(1.5, TALK.pat); }); },
    reads() { // from palm to palm, and he takes his time over it
      tell("looks"); handOver(K.c, "ID");
      then(1.5, () => { mode("read"); then(2.6, () => { mode("");
        const id = safe(() => C.landAt(P().pos.x, P().pos.z), null), cap = id && safe(() => F.lands.id(F.realm.head(F.lands.index(id))), id), own = safe(() => C.passport.home(), null) === cap, rule = safe(() => C.passport.law(cap, C.passport.home()), "standard"), visa = safe(() => (g.cityWorld || g).passport.visas[cap], null), ok = own || rule !== "permit" && rule !== "closed" || visa && visa.until > day();
        page(K.i).asked.papers = day(); if (own) return close("paperhome"); if (ok) return K.why === "late" ? close("home") : close("paperok"); K.n = 60 + 40 * tone(K.i); if (!tone(K.i)) return close("paperbad"); tell("paperbad"); then(1.8, bill); }); }); },
    frisk() { mode("grip"); tell("frisk"); then(0.4, TALK.pat); },
    pat() { K.ph = "pat"; K.still = 0; K.pat = null; K.patT = 0; mode("grip"); ask([answer("No", () => { page(K.i).rude++; tell("hold"); K.no = (K.no || 0) + 1; if (K.no > 1) { force("Would not be searched", 1); return; } mode("gun"); second(); })], 1e9, null); },
    found() { // what his hands came to
      const L = (C.weaponInventory || []).filter((w) => w && !/fist|hand|none/i.test(w)), nm = (w) => GUN[w] || String(w).toLowerCase(), w = L[0]; K.ph = "talk"; mode(""); page(K.i).asked.frisk = day();
      if (w && tone(K.i) === 2 && !own(K.i)) { tell("hasgun", { gun: nm(w) }); if (C.lockWeapon) safe(() => C.lockWeapon(w)); K.n = 80; return then(2.2, bill); }
      if (K.why === "shop" && (g.cash || 0) > 400) { K.n = Math.min(900, 150 + Math.round((g.cash || 0) * 0.15 / 10) * 10); say(K.c, money(g.cash || 0) + ". And you didn't see anything.", 2.6); return then(2.4, bill); }
      if (w) return close("hasgun", { gun: nm(w) }); close("clean"); },
    fast() { const M = page(K.i); K.c._atWindow = P()._vehicle; second(); tell("fast", { v: K.v, l: K.l }); K.sorry = 0; const go = (n) => () => { K.sorry = n; then(0.9, TALK.licence); }; ask([answer("Sorry, officer", go(1)), answer("I didn't see the sign", go(0)), answer("Is that a problem?", () => { M.rude++; go(-1)(); })], 6, go(0)); },
    licence() { tell("licence"); ask([answer("Here", TALK.plate), answer("I don't have it on me", () => { K.sorry--; TALK.plate(); })], 6, () => { K.sorry--; TALK.plate(); }); },
    plate() { const v = K.car, hot = v && v.stolen && !v.owned; mode("read"); then(2, () => { mode("mic"); tell("plate"); then(2.8, () => { mode(""); if (hot) return TALK.stolen();
      const M = page(K.i), past = K.v - K.l, first = M.warned.fast == null || day() - M.warned.fast > 12; M.warned.fast = day(); if (first && past < 32 && K.sorry >= (tone(K.i) ? 1 : 0) && standing(K.i) > -25 || standing(K.i) > 45) return close("let");
      K.n = Math.round((40 + past * 2.5) * [1, 1.4, 1.3][tone(K.i)] * (K.sorry < 0 ? 1.4 : 1) / 5) * 5; mode("write"); then(3.6, bill); }); }); },
    stolen() { mode("gun"); second(); tell("stolen"); K.bad = 2; K.ph = "out"; ask([["Step out", () => { const p = P(); if (p.driving && C.cityExitVehicle) safe(() => C.cityExitVehicle()); }]], 9, () => force("Stolen car", 2)); },
    owe() { K.n = owed(page(K.i)); tell("owe"); ask([["Pay " + money(K.n), () => { if (pay(K.n)) { const M = page(K.i); M.owe = []; M.paid++; handOver(K.c, "Cash"); then(1.3, () => close("paid")); } else { tell("owe2"); then(1.2, cuffs); } }], answer("Not today", () => { tell("owe2"); then(1.4, cuffs); })], 9, () => { tell("owe2"); then(1.4, cuffs); }); },
    shop() { page(K.i).asked.shop = day(); mode("grip"); tell("shop", { shop: K.shop }); ask([answer("Wasn't me", () => { tell("shop2"); then(1.5, TALK.pat); }), answer("Never heard of it", () => { K.sus++; tell("shop2"); then(1.5, TALK.pat); }), ["Give him " + money(200), () => bribe(200)]], 7, () => { K.sus++; tell("shop2"); then(1.5, TALK.pat); }); } };
  const own = (i) => safe(() => C.passport.home() === F.lands.id(F.realm.head(i)), false), worked = (i) => { const q = safe(() => F.data.trade.did[i], null); return !!q && Object.keys(q).some((k) => q[k] > 0); };
  function questions() {
    const n = late(K.i), i = K.i, hard = tone(i) === 2, more = () => { if (hard && page(i).asked.papers !== day()) return then(1.5, TALK.papers); K.sus > 1 ? then(1.6, TALK.frisk) : 0; };
    ask([answer(n ? "On my way home" : "Just passing through", () => { if (hard && page(i).asked.papers !== day()) return TALK.papers(); if (K.sus > 1) return TALK.frisk(); close(n ? "home" : "pass"); }),
      answer("Working", () => { if (worked(i)) { page(i).good++; return close("worked"); } K.sus++; tell("nowork"); hard ? then(1.5, TALK.pat) : close(); }),
      answer("None of your business", () => { K.sus += 2; page(i).rude++; tell("rude"); then(1.5, TALK.pat); })], 7,
    () => { if (!K.asked) { K.asked = 1; tell("again"); questions(); } else { K.sus++; tell("mute"); hard ? then(1.5, TALK.pat) : close(); } }); void more;
  }
  // the bill: here, or by a day; or a hundred folded small
  function bill() { mode(""); const M = page(K.i), n = K.n, b = Math.max(50, Math.ceil(n * 1.5 / 50) * 50); tell("fine");
    const later = (k) => { M.owe.push([day() + 3, n]); close(k); }, rows = []; if ((g.cash || 0) >= n) rows.push(["Pay " + money(n), () => { if (pay(n)) { M.paid++; handOver(K.c, "Cash"); then(1.3, () => close("paid")); } else later("broke"); }]);
    rows.push(answer(rows.length ? "Later" : "I don't have it", () => later(rows.length > 1 ? "later" : "broke"))); if ((g.cash || 0) >= b) rows.push(["Slip him " + money(b), () => bribe(b)]); ask(rows, 10, () => later("later")); }
  function bribe(b) { if (!pay(b)) return; handOver(K.c, "Cash"); if (H1(day() * 7 + b, K.i * 13 + (nth++), 0x5b) < BRIBE[tone(K.i)] + (b >= 200 ? 0.15 : 0)) { page(K.i).good++; then(1.3, () => close("bribeok")); } else { K.bad = 2; K.charge = "Bribery"; then(1.2, () => { tell("bribeno"); then(1.6, cuffs); }); } }
  function cuffs() { K.ph = "cuffs"; K.still = 0; K.bad = 2; mode("grip"); if (seat()) return TALK.stolen(); tell("cuffs"); ask([], 14, () => force("Resisting arrest", 1)); }
  const gone = () => { if (!armed()) TALK.gunok(); };
  // the other one comes over, and stands where he can see your hands
  function second() { if (K.two || tone(K.i) === 0 && K.rung < 1 && K.why !== "fast") return; const q = K.unit ? (K.crew || []).find((c) => c && c !== K.c && !c.dead) : men(K.i).filter((c) => c !== K.c && dist(c.pos, P().pos) < 45).sort((a, b) => dist(a.pos, P().pos) - dist(b.pos, P().pos))[0]; if (q) { K.two = q; q._beatMan = cover; ROUND.delete(K.i); } }
  const cover = { step(c, dt, H) {
    if (!K || K.two !== c) { c._beatMan = null; return false; } const p = spot(), v = seat() && P()._vehicle, a = Math.atan2(K.c.pos.x - p.x, K.c.pos.z - p.z) + 1.15; let x = p.x + Math.sin(a) * 4.2, z = p.z + Math.cos(a) * 4.2;
    // (a man in a car: behind it on the side he is not talked to from, where he has to turn around to see you)
    if (v) { const h = v.heading || 0, sx = Math.cos(h), sz = -Math.sin(h), w = place(), sd = (w.x - p.x) * sx + (w.z - p.z) * sz > 0 ? -1 : 1; x = p.x - Math.sin(h) * 3.1 + sx * sd * 1.7; z = p.z - Math.cos(h) * 3.1 + sz * sd * 1.7; }
    if (!walk(c, K.w2 || (K.w2 = {}), x, z, v ? 1.7 : 2.6, 1, dt, H)) return true; face(c, p, H); if (K.body === "aim" || K.body === "gun") H.draw("order"); else { H.holster(); c._restW = Math.max(0, Math.min(1, (c._restW || 0) + (K.bad || tone(K.i) ? dt * 3 : -dt * 3))); } return true; } };

  /* THE ONE WHO TALKS, every frame, from the officers' own loop */
  const lead = { step(c, dt, H) {
    if (!K || K.c !== c) { c._beatMan = null; return false; }
    const p = P(), q = spot(), d = dist(c.pos, q); K.t += dt; K.on = now();
    if (p.dead || g.busted || C.arrest && C.arrest.active && C.arrest.active()) { K.unit = K.unit && null; const k = K; K = null; for (const o of [k.c, k.two]) if (o) { act(o, null); o._beatMan = null; } return false; }
    if ((g.wanted | 0) > 0 && K.ph !== "taking") { force("", 1); return false; }
    if (armed() && K.why !== "gun" && !seat() && !K.watch) { K.why = "gun"; K.ph = "talk"; TALK.gun(); }
    hands(c, dt, H);
    if (K.ph === "off") { face(c, q, H); return clock(dt); }
    // you walk off, or run
    const limit = K.unit ? 11 : 7, bolt = !seat() && spd > 3.2 && d > 3; if ((d > limit && spd > 0.8 || bolt) && K.ph !== "come") { K.away += dt; if (K.away > 0.6 && !K.called) { K.called = 1; tell(spd > 3.4 ? "ran" : "hold"); } }
    else if (d < limit && !bolt) { K.away = 0; if (d < 4) K.called = 0; }
    if (K.away > 0 && (d > 24 || K.away > (spd > 3.4 ? 2.6 : 6))) { if (K.bad || tone(K.i) === 2 || K.unit) { force(K.unit ? "Drove off from a stop" : "Ran from an officer", K.bad > 1 ? 2 : 1); return false; } const M = page(K.i); M.ran++; M.rude++; tell("gone"); K.ph = "off"; then(1.6, release); return true; }
    if (K.ph === "come") {
      const s = roundCar(c, place()), v = d > 9 || spd > 1.4 ? 2.9 : 1.7; if (!K.called1 && d < 13) { K.called1 = 1; if (K.why !== "gun" && !K.unit) tell("hey"); else if (K.why === "gun") { K.ph = "talk"; TALK.gun(); return true; } }
      if (K.t > 26 || !K.unit && d > 32) { K.ph = "off"; then(0, release); return true; }
      if (!walk(c, K.w, s.x, s.z, v, s.r, dt, H) || s.by) return true; face(c, q, H); if (spd < 1.2) { K.ph = "talk"; K.t = 0; (TALK[K.why] || TALK.who)(); } return true;
    }
    if (K.ph === "pat" || K.ph === "cuffs") return handsOn(c, dt, H, q, d);
    if (K.ph === "out") { face(c, q, H); if (!seat()) { K.ph = "cuffs"; cuffs(); } return clock(dt); }
    // he keeps his step from you while you talk (with a gun on you he keeps more of it)
    // (you walk: he comes along, as fast as you go)
    const s = place(), gap = K.rung ? 5.2 : K.watch ? 3.6 : s.r, sd = hyp(s.x - c.pos.x, s.z - c.pos.z);
    if (sd > gap + (K.rung ? 4 : 0.9)) walk(c, K.w, s.x, s.z, spd > 3.4 ? 4.6 : spd > 1.2 ? 2.7 : 1.7, gap, dt, H); else if (!seat() && d < (K.rung ? 3.4 : K.watch ? 2.4 : 1.15)) H.back(c.pos.x * 2 - q.x, c.pos.z * 2 - q.z, 1.1, Math.atan2(q.x - c.pos.x, q.z - c.pos.z)); else face(c, q, H);
    if (K && K.watch) K.watch(); if (K && K.unit && !seat() && !K.stayed && K.why === "fast") { K.stayed = 1; tell("stay"); } return K.away > 0 ? true : clock(dt);                                  // (no answer is not an answer while you walk off)
  } };
  function clock(dt) { if (!K) return true; K.nt += dt; if (K.none && K.nt >= K.until) { const f = K.none; K.none = null; K.rows = []; f(); } return true; }
  // the pat-down and the cuffs: he has to be behind you, and you have to stand
  function handsOn(c, dt, H, q, d) {
    K.still = spd < 0.5 ? K.still + dt : 0;
    if (K.pat) { if (K.pat.done || (K.patT += dt) > 9) { TALK.found(); } return true; }
    if (d > 1.7) walk(c, K.w, q.x, q.z, 1.8, 1.4, dt, H); else face(c, q, H); K.held += dt;
    if (K.ph === "pat" && K.held > 7 && K.still < 0.3) { K.held = 0; tell("still"); }
    if (seat() || K.still < 0.8 || d > 1.9) return clock(dt);
    if (K.ph === "cuffs") { K.ph = "taking"; const k = K; act(c, null); mode(""); c._restW = 0; if (C.cityRaiseStars) safe(() => C.cityRaiseStars(1, k.charge || (k.why === "owe" ? "Unpaid fines" : k.why === "fast" ? "Stolen car" : k.why === "shop" ? "Robbing " + k.shop : "Resisting an officer"))); K = null; for (const o of [k.c, k.two]) if (o) { o._beatMan = null; if (o._post) { o._postWas = o._post; o._post = null; } } page(k.i).owe = k.why === "owe" ? [] : page(k.i).owe; keep(); if (k.run) k.run.phase = "out"; safe(() => C.cityArrestTake(c, { surrender: true })); return false; }
    const V = C.verbs, you = V && V.playerActor && V.playerActor(), k = K; if (!V || !V.frisk || !you) { TALK.found(); return true; } K.rows = []; c._restW = 0; H.holster(true); act(c, null);
    const S = safe(() => V.frisk(c, you, { far: true, onOutcome() { k.felt = true; }, onEnd() { if (K === k && k.pat) { if (k.felt) k.pat.done = true; else { k.pat = null; k.still = 0; k.tries = (k.tries || 0) + 1; if (k.tries > 3) TALK.found(); } } } }), null);
    if (S) { K.pat = { done: false }; K.patT = 0; } else if ((K.tries = (K.tries || 0) + 1) > 4) TALK.found(); else K.still = 0; return true;
  }
  // what his hands do while his mouth is busy
  function hands(c, dt, H) {
    const m = K.body; if (m === "write" || m === "read") { const s = act(c, "board", { mode: m }); if (s && s.mode !== m && m === "read") s.mode = m; if (s && m === "write") { s.mode = "write"; if (!(s.tk > 0) && s.tick) s.tick(); } }
    else if (m === "mic") act(c, "mic", { secs: 2.6 }); else if (!m && seat() && K.ph === "talk") act(c, "hands", { lean: 0.30, nod: 0.16 });                                            // (down to your window)
    else if (c._beatAct && c._beatAct !== "pass") act(c, null);
    if (m === "gun") H.draw("order"); else if (m === "aim") { H.draw("order"); c.curTarget = me(); if (C.gunDiscipline) C.gunDiscipline.trigger(c, "target", 3); if (C.actorAimAt) safe(() => C.actorAimAt(c, P(), dt)); } else { if (c.curTarget) c.curTarget = null; if (c.armed) { if (C.npcDrawReason) C.npcDrawReason(c, null); H.holster(); } }
    c._restW = Math.max(0, Math.min(1, (c._restW || 0) + (m === "grip" && !c.armed ? dt * 3.2 : -dt * 3.2)));
  }

  // ================================================================ what you say: on the keys, under the thumb, and through the window
  const live = () => K && K.rows.length && K.ph !== "come" && dist(K.c.pos, spot()) < (K.rung ? 14 : 6.5) ? K.rows : [];
  const doRow = (n) => { const r = live()[n]; if (r) { K.rows = []; K.none = null; K.until = 1e9; redraw(); r[1](); } };
  function keys(c) { const I = C.interactions; if (!I || !I.registerFor || c._beatRows) return; c._beatRows = true; ["e", "i", "j"].forEach((slot, n) => I.registerFor(c, { id: "law-say-" + n, slot, prio: 96 - n, campaignSafe: true, say: true, label: () => { const r = live()[n]; return r ? r[0] : ""; }, canShow: () => !!(K && K.c === c && live()[n]), onSelect: () => doRow(n) }));
    // and when nothing is the matter: what you owe, and how things are done here
    const calm = () => !K && c._office != null && !(g.wanted > 0) && !(c.curTarget);
    I.registerFor(c, { id: "law-pay", slot: "j", prio: 40, campaignSafe: true, say: true, label: () => "Pay " + money(owed(page(c._office))), canShow: () => calm() && page(c._office).owe.length > 0, onSelect: () => { const M = page(c._office), n = owed(M); if (pay(n)) { M.owe = []; M.paid++; keep(); act(c, null); handOver(c, "Cash"); say(c, line(c._office, "paid")); setTimeout(() => { if (!K) act(c, null); }, 2200); } else say(c, line(c._office, "owing", { n: money(n), d: dueDay(M.owe[0][0]) })); } });
    I.registerFor(c, { id: "law-ask", slot: "k", prio: 30, campaignSafe: true, say: true, label: "Any rules here?", canShow: calm, onSelect: () => { c._lookAt = me(); c._lookUntil = (C.now || 0) + 3200; say(c, rule(c._office)); } }); }
  // the rules of the place, one at a time, and they are the ones he goes by
  function rule(i) {
    const t = tone(i), P0 = P().pos, lim = safe(() => C.roadSpeedLimit(P0.x, P0.z), 0), law = safe(() => C.passport.law(F.lands.id(F.realm.head(i)), C.passport.home()), "standard"), L = [];
    L.push(["You can wear a gun here. Just don't pull it out.", "You can carry, as long as it stays in the holster.", "Foreigners can't carry guns here. If I find one on you, I'm taking it."][t]);
    L.push(["If you're out past twelve thirty, I might stop you and ask where you're going.", "We stop people who are out between midnight and five.", "There's a curfew at eleven. Be inside by then."][t]);
    if (lim > 0) L.push("It's " + lim + " along here. " + ["And I've got a radar gun.", "We're strict about the speed limit.", "Next time you're getting a ticket."][t]);
    L.push(["If you get a ticket, pay it within three days or it doubles.", "Fines are due in three days. Then they double.", "Fines are due right away. If you're late, it's double."][t]);
    if (!own(i)) L.push(law === "permit" || law === "closed" ? "You'll need a visa. You can get one at the town hall." : ["Nobody's going to ask for your papers here.", "Your passport is good here. Keep it on you.", "Keep your ID on you. We check."][t]);
    return L[(nth++) % L.length]; }
  // (he is waiting for an answer: nothing else you could do with him is on the card)
  if (C.interactions && C.interactions.registerVerbCard) C.interactions.registerVerbCard((pick, rows) => { if (!K || !pick || pick.t !== K.c || !live().length) return null; const R = rows.filter((r) => r.opt && /^law-say-/.test(r.opt.id || "")); return R.length ? R : null; });
  const thumb = () => { const L = live(); return L.length ? { name: K.c.name || "", set: L.map((r, n) => ({ id: "law-say-" + n, label: r[0], fn: () => doRow(n) })) } : null; }; thumb.seated = true; thumb.armed = true; (C.dockWords = C.dockWords || []).unshift(thumb);
  // (at the window: the answers are yours wherever you happen to look)
  const SEAT = { x: 0, z: 0 }; if (C.interactions && C.interactions.describe) C.interactions.describe("law-window", () => ({ label: K && K.c.name || "", note: "" }));
  if (C.interactions && C.interactions.registerZone) C.interactions.registerZone({ id: "law-window", thumb: "seat", kind: "law-window", prio: 97, driving: true, islands: true, find: (x, z) => { if (!K || !seat() || !live().length) return null; SEAT.x = x; SEAT.z = z; return SEAT; }, options: ["e", "i", "j"].map((slot, n) => ({ id: "law-win-" + n, slot, prio: 96 - n, campaignSafe: true, say: true, label: () => { const r = live()[n]; return r ? r[0] : ""; }, canShow: () => !!live()[n], onSelect: () => doRow(n) })) });

  // ================================================================ the cruiser behind you
  function fast(mph, limit, car) {
    const q = car && (car.pos || car.group && car.group.position), p = q && F.lawAt(q.x, q.z); if (!p) return false; if (yours(p.town) || K || ROLL || (g.wanted | 0) > 0) return true;
    const S = F.lawPosts().get(p.town), M = page(p.town); M.seen = day(); if (!S || !S.car || !F.lawFollow) return true;                       // (nobody to come after you. He has seen the car)
    const r = F.lawFollow(p, spot()); if (!r) return true; r.beat = true; ROLL = { r, car, v: Math.round(mph / 1) , l: limit, near: 0, still: 0, t: 0, ask: 0, chirp: 0 }; return true;
  }
  function roll(r, dt) {
    const R = ROLL; if (!R || R.r !== r) { r.phase = "home"; return; } const c = r.c, p = P(), q = spot(), d = dist(c.pos, q), v = p.driving && p._vehicle, sp = v ? Math.abs(v.v || 0) : 0; R.t += dt; r.flash += dt;
    if (c._rbBar && C.emergencyKit) C.emergencyKit.flash(c._rbBar, r.flash); if ((R.chirp -= dt) <= 0) { R.chirp = 5.5; if (C.sfxAt) C.sfxAt("siren", c.pos.x, c.pos.z); }
    if (p.dead || g.busted || (g.wanted | 0) > 0) { ROLL = null; r.stars = g.wanted | 0; r.phase = (g.wanted | 0) > 0 ? "go" : "home"; return; }
    if (R.t > 75 || d > 300 || R.stuck > 12 && d > 45) { if (d > 300 || sp > 6) page(r.town).ran++; keep(); ROLL = null; F.lawBack(r); return; }                                                       // (you got away, and it is on the page)
    if ((R.ask -= dt) <= 0) { // (a new way only when you are somewhere else: one asked for every second never gets driven)
      R.ask = 0.9; const h = v ? v.heading || 0 : 0, x = q.x - Math.sin(h) * 8.5, z = q.z - Math.cos(h) * 8.5; if (!c._routeDrive || hyp(x - (R.gx || 0), z - (R.gz || 0)) > 11) { R.gx = x; R.gz = z; F.streetDrive(c, r.town, { x, z }, Math.min(27, 15 + sp), 3); } c._crewIn = true; c.police = true; c.reckless = true;
      R.stuck = hyp(c.pos.x - (R.sx || 0), c.pos.z - (R.sz || 0)) < 2 ? (R.stuck || 0) + 0.9 : (R.sx = c.pos.x, R.sz = c.pos.z, 0); }
    if (d < 38) R.near += dt; R.still = sp < 0.7 ? R.still + dt : 0;
    if (R.near > 13 && sp > 6) { ROLL = null; r.stars = 1; r.phase = "go"; if (C.cityRaiseStars) C.cityRaiseStars(1, "Would not stop"); if (C.cityPoliceUnitSaw) C.cityPoliceUnitSaw(c); return; }
    if (R.still > 0.6 && d < 17 && (d < 11 || Math.abs(c.v || 0) < 1.2 || R.still > 6) || R.still > 0.6 && R.stuck > 3 && d < 45) {
      c.reckless = false; c._routeDrive = null; c.road = null; c.ai = false; c.v = Math.min(c.v || 0, 1); const call = { x: q.x, z: q.z, men: [], beat: true, t: 0 }; if (!C.cityPoliceArrive(c, call)) { ROLL = null; F.lawBack(r); return; }
      r.phase = "out"; r.why = "at your window"; R.call = call; R.unit = c; }
  }
  // out of the car: the driver comes to the window, the other one stands off your rear wing
  function alight(dt) { const R = ROLL; if (!R || !R.unit) return; const u = R.unit._unitResp, L = u ? u.crew : []; R.t2 = (R.t2 || 0) + dt; const c = L.find((o) => o && !o.dead && !o._exitingCar);
    if (c) { if (c._office == null) F.deputize(c, R.r.p); const k = open("fast", c, { unit: R.unit, run: R.r, crew: L, v: R.v, l: R.l, car: R.car }); ROLL = null; if (k) { for (const o of L) if (o) o._call = null; second(); } } else if (R.t2 > 14 || !u) { ROLL = null; } else if ((g.wanted | 0) > 0) ROLL = null; }
  // and back in, by the doors they came out of
  function drive(k) { const men = (k.unit._unitResp ? k.unit._unitResp.crew : k.crew || []).filter((c) => c && !c.dead); BACK.push({ car: k.unit, men, in: 0, t: 0 }); for (const c of men) c._beatMan = aboard; }
  const BACK = [], aboard = { step(c, dt, H) {
    const B = BACK.find((b) => b.men.includes(c)), car = B && B.car; if (!B || car.dead || car.player || (g.wanted | 0) > 0) { c._beatMan = null; return false; } if (c._beatIn) return true;
    const k = B.men.indexOf(c), slot = k ? "shotgun" : "driver", h = car.heading || 0, sd = k ? -1 : 1, x = car.pos.x + Math.cos(h) * sd * 1.75 + Math.sin(h) * 0.25, z = car.pos.z - Math.sin(h) * sd * 1.75 + Math.cos(h) * 0.25; B.t += dt; H.holster();
    if (B.t < 24 && !walk(c, c._beatW || (c._beatW = {}), x, z, 2, 0.9, dt, H)) return true; c._beatIn = true;
    const sit = () => { if (c._beatSat) return; c._beatSat = true; if (C.cityCopBoard) C.cityCopBoard(car, slot, c); if (++B.in >= B.men.length) { BACK.splice(BACK.indexOf(B), 1); if (C.cityPoliceResume) C.cityPoliceResume(car, []); } };
    if (!(C.boardingBoard && safe(() => C.boardingBoard(c, car, slot, sit), false))) sit(); return true; } };

  // ================================================================ the round
  /* One of the two walks his town: three or four doors, a word with whoever is there; at night the torch over the glass. Sometimes
     somebody is asked where he is going, and turns his pockets out. Then he comes back and the other one goes.            */
  const ROUND = new Map(), CHAT = [[["Anybody bother you today?", "Just my wife."], ["Lock that back door tonight.", "I always do."], ["How's the leg?", "Hurts every time it rains."], ["Have you seen a gray van around?", "Not since Tuesday."], ["Your dog was in my yard again.", "He likes you."], ["Business all right?", "Can't complain."]],
    [["Everything in order here?", "Everything in order."], ["Your sign's hanging over the sidewalk.", "I'll fix it today."], ["Any strangers today?", "Just one. He bought some gum and left."]],
    [["Papers.", "Sure, here you go."], ["What's in the bag?", "Just groceries."], ["Who was that man?", "What man?"], ["You're a long way from home.", "I'm going home. Straight home."]]];
  const doors = (i, c) => { const T = F.towns && F.towns[i], L = (T && T.shops || []).map((l) => { const b = l.building, d = b && b.door || l.door; return d && d.x != null && d.nx != null ? { x: d.x + d.nx * 1.9, z: d.z + d.nz * 1.9, dx: d.x, dz: d.z } : null; }).filter((q) => q && hyp(q.x - c.pos.x, q.z - c.pos.z) < 150 && hyp(q.x - c.pos.x, q.z - c.pos.z) > 9); return L; };
  function setOut(i) {
    const S = F.lawPosts().get(i); if (!S) return; const n = (S.turn = (S.turn || 0) + 1) % 2, c = [S.men[n], S.men[1 - n]].find((q) => free(q) && q._post && !q._beatMan); if (!c) return; const L = doors(i, c); if (L.length < 2) return;
    let at = c.pos; const W = []; for (let k = 0; k < 4 && L.length; k++) { L.sort((a, b) => dist(a, at) - dist(b, at)); const q = L.splice(Math.floor(H1(k, day() * 24 + hour(), i) * Math.min(3, L.length)), 1)[0]; W.push(q); at = q; }
    W.push({ x: c._post.x, z: c._post.z, home: true }); ROUND.set(i, { c, i, W, t: 0, stop: 0, w: {} }); c._beatMan = round; }
  const passer = (c, r) => { let b = null, bd = r; for (const p of (C.cityPedsNear && C.cityPedsNear()) || C.cityPeds || []) { if (!p || p.dead || p.ko > 0 || p.child || p.controlled || p.restraint || p.rage || p.inCar || !p.pos || p.culled || Math.abs((p.pos.y || 0) - (c.pos.y || 0)) > 1.2 || /flee|fight|surrender/.test(p.state || "")) continue; const d = dist(p.pos, c.pos); if (d < bd) { bd = d; b = p; } } return b; };
  const _torch = new THREE.Vector3();
  const round = { step(c, dt, H) {
    const R = ROUND.get(c._office); if (!R || R.c !== c || (g.wanted | 0) > 0) { act(c, null); c._beatMan = null; if (R && R.c === c) ROUND.delete(c._office); return false; }
    R.t += dt; const q = R.W[0]; if (!q || R.t > 600) { act(c, null); c._beatMan = null; ROUND.delete(c._office); return false; } H.holster();
    if (R.chat) return chat(R, c, dt, H);
    if (!R.stop) { if (!walk(c, R.w, q.x, q.z, 1.35, 0.8, dt, H)) { if (!q.home && (R.look = (R.look || 0) - dt) <= 0) { R.look = 9; const p = passer(c, 3.6); if (p && p.pos && now() - (p._beatAt || -99) > 90) { p._beatAt = now(); talk(R, c, p); } } return true; } if (q.home) { c._beatMan = null; ROUND.delete(c._office); return false; } R.stop = 0.01; R.w = {}; }
    R.stop += dt; const dark = C.nightAmount != null ? C.nightAmount > 0.5 : hour() < 6 || hour() > 20; H.stand(Math.atan2(q.dx - c.pos.x, q.dz - c.pos.z));
    if (dark) act(c, "torch", { at: _torch.set(q.dx + Math.sin(R.stop * 1.3) * 0.9, (c.pos.y || 0) + 1.2 + Math.sin(R.stop * 0.8) * 0.3, q.dz + Math.cos(R.stop * 1.1) * 0.5) });
    else if (!R.asked) { R.asked = true; const p = passer(c, 5.5); if (p) { talk(R, c, p); return true; } }
    if (R.stop > (dark ? 5 : 3.4)) { act(c, null); R.stop = 0; R.asked = false; R.W.shift(); } return true; } };
  function talk(R, c, p) { const i = c._office, L = CHAT[tone(i)], k = Math.floor(H1(nth++, day(), 0x3e) * L.length) % L.length, look = tone(i) === 2 ? 0.45 : /dealer|drifter|vagrant|between jobs/.test(p.job || "") ? 0.5 : 0.1; R.chat = { p, L: L[k], n: 0, t: 0, frisk: H1(nth, i, 0x71) < look && !p._post }; }
  function chat(R, c, dt, H) { // two people who stand and talk to each other
    const X = R.chat, p = X.p; X.t += dt; const end = () => { act(c, null); if (p) { p.controlled = X.ctl || false; p.pause = 0; } R.chat = null; }; if (!p || p.dead || p._gone || p.rage || p.ko > 0 || X.t > 26) { end(); return true; }
    const d = dist(c.pos, p.pos); if (d > 9) { end(); return true; } if (X.pat) { if (X.pat.done || (X.pt += dt) > 8) { const bad = /dealer/.test(p.job || "") || p.armed && H1(nth, 3, 9) < 0.6; X.pat = null; if (bad && C.cityNpcArrest) { say(c, tone(R.i) ? "What do we have here? You're coming with me." : "Oh, come on. Hands behind your back."); c._beatMan = null; ROUND.delete(c._office); R.chat = null; safe(() => C.cityNpcArrest(p, c)); return false; } say(c, line(R.i, "clean")); X.n = 9; X.t = 0; } return true; }
    p.pause = Math.max(p.pause || 0, 1.2); if (C.cityPedFaceTo) safe(() => C.cityPedFaceTo(p, c.pos.x, c.pos.z, 1.2)); if (d > 2) { H.go(p.pos.x, p.pos.z, 1.7); return true; } face(c, p.pos, H);
    if (X.n === 0) { X.n = 1; X.t = 0; say(c, X.L[0]); } else if (X.n === 1 && X.t > 2) { X.n = 2; X.t = 0; say(p, X.L[1]); }
    else if (X.n === 2 && X.t > 2) { if (X.frisk && C.verbs && C.verbs.frisk) { say(c, line(R.i, "frisk")); X.n = 3; X.t = 0; } else end(); }
    else if (X.n === 3 && X.t > 1.4) { X.pt = 0; X.pat = { done: false }; const o = X.pat, S = safe(() => C.verbs.frisk(c, p, { far: true, onEnd() { o.done = true; } }), null); if (!S) X.pat.done = true; }
    else if (X.n === 9 && X.t > 1.5) end(); return true; }

  // ================================================================ whom they look at, and what for
  let acc = 0, roundT = 8;
  const mayBegin = (i) => !K && !ROLL && now() > quiet && !(g.wanted > 0) && !g.busted && !g.cityMenuOpen && (yours(i) || !(C.isSittingPresident && C.isSittingPresident())) && !(C.cityOutfitCopTrust && C.cityOutfitCopTrust()) && !(C.cityPoliceGraceLeft && C.cityPoliceGraceLeft() > 0) && !(C.cityThief && C.cityThief.holding && C.cityThief.holding());
  function notice(i) {
    const M = page(i), p = P(), L = men(i).filter((c) => !c._beatMan || c._beatMan === round).map((c) => ({ c, d: dist(c.pos, p.pos) })).filter((q) => q.d < 20).sort((a, b) => a.d - b.d); if (!L.length || p.driving || p._aircraft) return;
    const n = L.find((q) => sees(q.c, 20)); if (!n) return; const c = n.c, d = n.d, begin = (why, o) => { const r = ROUND.get(i); if (r && r.c === c) { r.chat = null; act(c, null); } open(why, c, o); };
    for (const q of L) keys(q.c);
    if (yours(i)) { if (d < 6 && M.hello[c.name] !== day()) { M.hello[c.name] = day(); c._lookAt = me(); c._lookUntil = (C.now || 0) + 2400; say(c, hail().replace(".", ", ") + TITLE[form(i)] + "."); } return; }
    if (armed()) { if (d < 17) begin("gun"); return; }
    if (over(M) && d < 12) return begin("owe");
    if (d < 11 && M.asked.shop !== day()) { const s = safe(() => F.badName(i), null); if (s) return begin("shop", { shop: s }); }
    if (late(i) && d < 15 && M.asked.late !== day() && standing(i) < 45) { M.asked.late = day(); return begin("who"); }
    if (tone(i) === 2 && d < 11 && !own(i) && (M.asked.papers == null || day() - M.asked.papers > 2)) return begin("papers");
    // nothing: a word in passing, once a day, from each of them
    if (d < 4.6 && M.hello[c.name] !== day() && !(C.officerBody && c._beatAct)) { M.hello[c.name] = day(); const s = standing(i); c._lookAt = me(); c._lookUntil = (C.now || 0) + 2200; const w = M.owe.length ? "owing" : s > 30 ? "friend" : s < -25 ? "cold" : "hello"; say(c, line(i, w, { n: money(owed(M)), d: dueDay(M.owe.length ? M.owe[0][0] : 0) })); keep(); }
  }
  C.onUpdate && C.onUpdate(34.9, (dt) => {
    if (g.mode !== "city" || g.state !== "playing" || C.net && C.net.noSim && C.net.noSim()) return; const p = P(); if (!p || !p.pos) return;
    const q = spot(); if (dt > 0) { const v = hyp(q.x - lx, q.z - lz) / dt; spd = v > 60 ? 0 : spd + (v - spd) * Math.min(1, dt * 8); lx = q.x; lz = q.z; }
    // (something else has his body: a man down beside him, a fight, his own arrest. Then this is over)
    if (K && (K.c._beatMan !== lead || now() - (K.on || (K.on = now())) > 5)) release();
    for (const [i, R] of ROUND) if (R.c._beatMan !== round) ROUND.delete(i);
    if (ROLL) alight(dt); if (K && (K.c.dead || K.c.ko > 0 || C.cityCops.indexOf(K.c) < 0)) { const k = K; K = null; if (k.two) k.two._beatMan = null; act(k.c, null); k.c._beatMan = null; }
    if ((acc += dt) < 0.35) return; const took = acc; acc = 0; const at = F.lawAt(p.pos.x, p.pos.z); if (!at || hyp(at.x - p.pos.x, at.z - p.pos.z) > 480) return;
    if ((roundT -= took) <= 0) { roundT = 34; if (!ROUND.has(at.town) && !(g.wanted > 0) && hyp(at.x - p.pos.x, at.z - p.pos.z) < 260) safe(() => setOut(at.town)); }
    if (mayBegin(at.town)) notice(at.town);
  });

  F.beat = { now: () => K ? { why: K.why, ph: K.ph, c: K.c, two: K.two || null, rows: K.rows.map((r) => r[0]), said: K.said, body: K.body } : null, page, fast, roll, answer: doRow, rolling: () => ROLL, rounds: ROUND, setOut,
    stop(why, c, o) { c = c || men((F.lawAt(P().pos.x, P().pos.z) || {}).town).sort((a, b) => dist(a.pos, P().pos) - dist(b.pos, P().pos))[0]; return !!open(why, c, o); } };
})(window.CBZ);
