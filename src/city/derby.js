/* ============================================================
   city/derby.js: CBZ.derby, THE RACE DAYS: who runs, what they pay, who won.

   One day of races at each course the world has (CBZ.courses "horse", "dog"):
   betting, to the post, the race, the photo when it is close, official. The
   race is run by city/race_sim.js and shown with real horses (city/horses.js)
   on the real track; nobody draws a winner. A course nobody is at and nobody
   has money on stands still.

     state(id)            { phase, clock, race, runners, pools, result, payouts, photo }: the board reads this
     window(id, who)      the bet slip at a window: win, place, show, exacta
     office(id, who)      the entry form: a horse of yours in the next race, a hired rider or you; a ride
                          on another's horse; the course itself, for sale
     enter(id, recId, { ride, jockey }), scratch(id)
     tickets(id)          what you hold

   RIDING IT YOURSELF: W asks him for more, S sits him down, A and D steer, Space is
   the whip. He has a tank; ask for everything at once and he is empty at the top
   of the stretch.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !window.THREE || !CBZ.raceSim) return;
  const S = CBZ.raceSim, g = CBZ.game, PI = Math.PI, hypot = Math.hypot;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;
  const note = (s, t) => { if (s && CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 3.2); };
  const say = (who, s, secs) => { if (who && !who.dead && CBZ.citySay) { try { CBZ.citySay(who, s, null, { secs: secs || 3, force: true }); return; } catch (e) {} } note(s, secs); };
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US"), P0 = () => (CBZ.player && CBZ.player.pos) || { x: 0, y: 0, z: 0 };
  const dice = (seed) => { let s = (seed * 48271 + 11) % 2147483647 || 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
  const course = (id) => (CBZ.courses && CBZ.courses[id]) || null;

  // ================================================================ WHO RUNS
  const CLOTH = [0xc22b2f, 0xf4f1e6, 0x1f4fa0, 0xf2c81e, 0x1f7a3d, 0x1a1a1a, 0xee7a1d, 0xf29ab4, 0x2aa9b5, 0x7a3d96], TRAP = [0xc22b2f, 0x1f4fa0, 0xf4f1e6, 0x1f7a3d, 0x1a1a1a, 0xf2c81e, 0x1f7a3d, 0x1a1a1a];
  const JOCKEYS = [["R. Diaz", .95], ["L. Okafor", .9], ["T. Brandt", .84], ["M. Sorrel", .8], ["J. Pruitt", .74], ["C. Vale", .7], ["A. Reyes", .66], ["D. Quill", .6], ["P. Nakai", .55], ["S. Marsh", .48], ["E. Tully", .42], ["B. Finch", .34], ["K. Loomis", .26], ["W. Crane", .2]];
  const SILK = [0xb3202c, 0x1c4aa0, 0xf2c81e, 0x1f7a3d, 0xf4f1e6, 0x141414, 0xe86a17, 0xe98bb0, 0x5c2a86, 0x1fa3b0, 0x7a1626, 0x9ec7e8], CUT = ["plain", "hoops", "stripes", "sash", "diamonds", "star", "chevrons", "halves", "quarters", "spots"];
  const DOGN = ["Tin Rabbit", "Knuckles", "Blue Streak", "Mrs Biscuit", "Nine Lives", "Rocket Sal", "Gravel", "Fast Eddie", "Late Rent", "Pork Chop", "Bus Fare", "Uncle Ray", "Lightning Lou", "Paid In Full", "Wet Cement", "Little Debt", "Cold Coffee", "Bail Bond", "Sunday Shoes", "Two Dollar Bill", "Greasy Spoon", "Loose Change", "Aunt Peg", "Night Shift", "Hubcap", "Motel Key", "Free Refill", "Side Door", "Jumper Cable", "Last Call", "Coupon", "Dial Tone", "Rent Boy Roy", "Sprinkler", "Doris", "Meatloaf"];
  const silks = (r) => { const a = SILK[(r() * SILK.length) | 0]; let b = SILK[(r() * SILK.length) | 0]; if (b === a) b = 0xf4f1e6; if (a === b) b = 0x1c4aa0; return { body: a, sleeves: r() < .5 ? a : b, cap: r() < .5 ? b : a, accent: b, pattern: CUT[(r() * CUT.length) | 0] }; };
  /* What races there are. lo..hi: which part of the horses there it is for, slowest to fastest. */
  const CLASS = {
    horse: [
      { id: "stock", name: "Stock Horse Race", purse: 4000, fee: 60, lo: 0, hi: 1, breeds: ["quarter", "paint", "mustang", "arabian"], dist: ["4.5f", "5f"] },
      { id: "maiden", name: "Maiden", purse: 9000, fee: 200, lo: 0, hi: .34, dist: ["5f", "6f"] },
      { id: "claim", name: "Claiming", purse: 14000, fee: 350, lo: .2, hi: .55, dist: ["6f", "7f"] },
      { id: "allow", name: "Allowance", purse: 32000, fee: 900, lo: .5, hi: .82, dist: ["6f", "7f", "9f"] },
      { id: "draft", name: "The Big Foot", purse: 3000, fee: 50, lo: 0, hi: 1, breeds: ["draft"], dist: ["4.5f"] },
      { id: "claim", name: "Claiming", purse: 16000, fee: 400, lo: .25, hi: .6, dist: ["5f", "7f"] },
      { id: "stakes", name: "Stakes", purse: 90000, fee: 2500, lo: .72, hi: .97, dist: ["7f", "9f"] },
      { id: "derby", name: "Derby", purse: 300000, fee: 9000, lo: .86, hi: 1, dist: ["9f"] },
    ],
    dog: [{ id: "d", name: "Grade D", purse: 300, lo: 0, hi: .45 }, { id: "c", name: "Grade C", purse: 450, lo: .2, hi: .65 }, { id: "b", name: "Grade B", purse: 700, lo: .45, hi: .85 }, { id: "a", name: "Grade A", purse: 1200, lo: .65, hi: 1 }],
  };
  const SPLIT = [.6, .2, .11, .06, .03], PH = { horse: { betting: 80, post: 34, photo: 7, official: 24 }, dog: { betting: 55, post: 20, photo: 5, official: 16 } };

  const POOL = {};
  function pool(kind) {                                             // everybody who races there, slowest first
    if (POOL[kind]) return POOL[kind]; const L = [], used = new Set(), B = CBZ.horses.BREEDS;
    if (kind === "dog") { const r = dice(4021); DOGN.forEach(function (n, i) { const b = () => clamp((r() + r() + r()) / 2 - .25, 0, 1); L.push({ name: n, breed: "greyhound", coat: ["brindle", "black", "brindle", "fawn", "blue", "white", "red"][(r() * 7) | 0], seed: 900 + i, sex: r() < .5 ? "dog" : "bitch", q: { top: 19 * (.965 + .07 * b()), accel: 9 * (.85 + .3 * b()), wind: .3 + .5 * b(), heart: b() }, style: "EPS"[(r() * 3) | 0] }); }); }
    else {
      const breeds = kind === "stock" ? ["quarter", "paint", "mustang", "arabian"] : kind === "draft" ? ["draft"] : ["thoroughbred"], n = kind === "stock" ? 72 : kind === "draft" ? 14 : 84;
      for (let i = 0; i < n; i++) { const rec = CBZ.stable.roll({ breed: breeds[i % breeds.length], seed: 5000 + i * 37 + kind.length * 911, ages: [3, kind === "horse" ? 6 : 10], lift: kind === "horse" ? .1 : 0 }); for (let k = 1; used.has(rec.name) && k < 9; k++) rec.name = CBZ.stable.roll({ breed: rec.breed, seed: rec.seed + k * 7001, sex: rec.sex }).name; used.add(rec.name); const r = dice(rec.seed); L.push(Object.assign(rec, { q: CBZ.stable.real(rec, true), style: "EPPS"[(r() * 4) | 0], silks: silks(r) })); }
    }
    for (const x of L) x.t = S.solo(x.q, kind === "dog" ? 480 : 1207, kind === "dog"); L.sort((a, b) => b.t - a.t); L.forEach((x, i) => { x.rank = i / (L.length - 1); }); void B; return (POOL[kind] = L);
  }
  const poolOf = (id, c) => pool(id === "dog" ? "dog" : c.breeds ? (c.breeds[0] === "draft" ? "draft" : "stock") : "horse");
  function rankOf(rec, kind) { const L = pool(kind), t = S.solo(CBZ.stable.real(rec, true), 1207, false); let n = 0; for (const x of L) if (x.t > t) n++; return n / L.length; }

  // ================================================================ A DAY AT ONE COURSE
  const DAYS = {};
  function dayOf(id) {
    if (DAYS[id]) return DAYS[id]; const C = course(id); if (!C || !CBZ.horses || (id === "horse" && !CBZ.stable)) return null;
    const book = saved(id), D = { id: id, dogs: id === "dog", C: C, no: book.no || 1, phase: "betting", clock: 0, race: null, runners: [], tickets: [], entry: null, run: null, result: null, payouts: null, photo: false, actors: null, near: false, call: "" };
    DAYS[id] = D; if (!D.dogs) for (const h of CBZ.stable.owned()) giveBack(h, null); card(D); D.clock = 25 + ((D.no * 37) % 50); return D;
  }
  function saved(id) { const w = g.cityWorld || (g.cityWorld = {}), d = w.derby || (w.derby = {}); return d[id] || (d[id] = { no: 1 }); }
  // the bends, once per course: how much further round it is a metre out
  function kappaOf(C, gateS) {
    if (!C._kap) { const n = Math.round(C.lap / 6), T = C._kap = new Float32Array(n), a = {}, b = {}, w = Math.min(8, C.width * .6); for (let i = 0; i < n; i++) { const s = i / n * C.lap; C.at(s, 0, a); const x = a.x, z = a.z; C.at(s + 3, 0, b); const l0 = hypot(b.x - x, b.z - z); C.at(s, w, a); const x2 = a.x, z2 = a.z; C.at(s + 3, w, b); T[i] = Math.max(0, (hypot(b.x - x2, b.z - z2) / Math.max(.1, l0) - 1) / w); } }
    const T = C._kap, n = T.length; return (p) => { const s = gateS + p; return T[((Math.floor(s / C.lap * n) % n) + n) % n]; };
  }

  // the next race: its class, its distance, its field, the first price on each
  function card(D) {
    const C = D.C, L = CLASS[D.id], r = dice(D.no * 131 + (D.dogs ? 7 : 3)), mine = D.entry && !D.dogs ? CBZ.stable.get(D.entry.rec) : null, per = L.length, no = (D.no - 1) % per + 1; let c = L[(D.no - 1) % per];
    if (mine) c = classFor(mine); else if (D.entry) D.entry = null;
    const dists = C.distances.filter((d) => !c.dist || c.dist.indexOf(d.id) >= 0), dist = dists.length ? dists[(r() * dists.length) | 0] : C.distances[0], kin = c.breeds ? (mine ? mine.breed : c.breeds[(r() * c.breeds.length) | 0]) : null, all = poolOf(D.id, c).filter((x) => !kin || x.breed === kin), n = Math.min(D.dogs ? 6 : 10, C.gate.stalls || 6), size = D.dogs ? n : clamp(7 + ((r() * 4) | 0), 5, n);
    // horses of a kind: those nearest one mark on the ladder (yours, when he is in it)
    const at = Math.round(lerp(c.lo, c.hi, .12 + .76 * r()) * (all.length - 1)), mark = mine ? S.solo(CBZ.stable.real(mine, true), 1207, false) : all[at].t, field = [], from = all.slice().sort((x, y) => Math.abs(x.t - mark) - Math.abs(y.t - mark)).slice(0, Math.max(size + 3, Math.round(size * 1.9)));
    while (field.length < size - (mine ? 1 : 0) && from.length) field.push(from.splice((r() * from.length) | 0, 1)[0]);
    if (mine) field.push(Object.assign({}, mine, { q: CBZ.stable.real(mine), style: mine.stats.wind > .6 ? "S" : mine.stats.accel > .6 ? "E" : "P", silks: mine.silks || D.entry.silks, mine: true }));
    for (let i = field.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [field[i], field[j]] = [field[j], field[i]]; }
    const men = JOCKEYS.slice(), post = {};
    D.runners = field.map(function (x, i) {
      const mineHere = !!x.mine, ride = mineHere && D.entry.ride; let j = D.dogs ? null : men.splice(Math.min(men.length - 1, (Math.pow(r(), 1 + (x.rank || .5)) * men.length) | 0), 1)[0];
      if (mineHere && !ride && D.entry.jockey) { j = JOCKEYS.find((q) => q[0] === D.entry.jockey) || j; for (const o of D.runners || []) if (o.jockey === j[0]) o.jockey = "E. Tully"; }
      C.gate.post(i, post); const skill = ride ? .5 : j ? j[1] : .5;
      return { num: i + 1, name: x.name, breed: x.breed, coat: x.coat, sex: x.sex, seed: x.seed, marks: x.marks, silks: x.silks, jockey: ride ? "You" : j ? j[0] : "", mine: mineHere, ride: ride, rec: x, last: lastRuns(x, r), sim: Object.assign({ num: i + 1, style: x.style, skill: skill, d: post.d != null ? post.d : 1.5 + i * (C.laneW || 1.45) }, x.q), odds: 2, frac: "1-1", ml: "1-1", place: 0, s: 0, d: 0, scratched: false };
    });
    // the better ones carry more lead, so that it is a race
    const tops = D.runners.map((q) => q.sim.top).sort((a, b) => a - b), mid = tops[tops.length >> 1], load = c.breeds ? .74 : .3; for (const q of D.runners) q.sim.top += (mid - q.sim.top) * load;
    // then the secretary's own hand on the weights: nobody runs away with it, nobody is there for the ride (yours is never given more to carry)
    const odds = () => S.chances({ m: dist.m, field: D.runners.map((q) => q.sim), dogs: D.dogs, kappa: kappaOf(C, dist.gateS) }), top = c.breeds || D.dogs ? .33 : .4, low = .17 / field.length; let ch = odds();
    for (let k = 0; k < 6; k++) { D.runners.forEach((q, i) => { q.sim.top *= 1 + .005 * (Math.max(0, Math.log((q.mine ? .07 : low) / Math.max(1e-5, ch[i]))) - (q.mine ? 0 : Math.max(0, Math.log(ch[i] / top)))); }); ch = odds(); }
    const handle = (D.dogs ? 7000 : 60000 + c.purse * .9) * (.8 + .5 * r());
    D.race = { no: no, name: raceName(D, c, r, kin), distance: dist.name, dist: dist.id, m: dist.m, gateS: dist.gateS, laps: dist.laps || 1, purse: c.purse, cls: c.name, fee: c.fee || 0, id: c.id };
    D.book = S.pools(ch, handle, r); D.runners.forEach((q, i) => { q.ml = S.frac(.84 / D.book.line[i]); }); prices(D, 0);
    D.phase = "betting"; D.clock = PH[D.id].betting; D.result = D.payouts = null; D.photo = false; D.run = null; D.call = ""; C.gate.place(dist.id); if (C.gate.close) C.gate.close(); if (C.crowd) C.crowd(.15);
  }
  function classFor(rec) {
    const L = CLASS.horse; if (rec.breed !== "thoroughbred") return L.find((c) => c.breeds && c.breeds.indexOf(rec.breed) >= 0) || L[0];
    const k = rankOf(rec, "horse"); return k > .9 ? L.find((c) => c.id === "derby") : k > .76 ? L.find((c) => c.id === "stakes") : k > .52 ? L.find((c) => c.id === "allow") : k > .28 || (rec.race && rec.race.wins) ? L.find((c) => c.id === "claim") : L.find((c) => c.id === "maiden");
  }
  const HON = ["Copper Creek", "Silver Spur", "Old Mill", "Governor's", "Founders", "Harvest", "Long Meadow", "Lone Pine", "Bluebonnet", "River Road"];
  const raceName = (D, c, r, kin) => (kin && c.id === "stock" ? CBZ.horses.BREEDS[kin].name + " Race" : c.id === "stakes" ? HON[(r() * HON.length) | 0] + " Stakes" : c.id === "derby" ? "The " + D.C.name.split(" ")[0] + " Derby" : c.name);
  // the last three times out, as the programme has them
  function lastRuns(x, r) { if (x.mine) return (x.runs || []).slice(-3).join(" ") || "first run"; const k = x.q ? .5 - (x.rank || .5) * .25 : .5; return [0, 0, 0].map(() => 1 + Math.floor(clamp(r() * r() * 9 * (k + .7), 0, 8))).join(" "); }
  function prices(D, k) {
    const B = D.book.at(k); D.runners.forEach((q, i) => { q.odds = B.odds(i); q.frac = S.frac(q.odds); }); D.pools = { win: B.win, place: B.place, show: B.show, exacta: B.exacta };
  }

  // ================================================================ THE CLOCK
  function next(D) {
    const T = PH[D.id];
    if (D.phase === "betting") {
      prices(D, 1); D.phase = "post"; D.clock = T.post; if (!D.dogs && CBZ.horseSound) { const w = D.C.winners || D.C.gate.post(0, {}); CBZ.horseSound.bugle(w.x, w.z); } if (CBZ.betSlip && CBZ.betSlip.isOpen() && slipOn === D) CBZ.betSlip.close();
      const me = D.runners.find((q) => q.mine); if (me) note(me.ride ? "Riders up. " + me.name + " is number " + me.num + ". Get on him in the paddock." : me.name + " goes to the post. " + me.jockey + " rides.", 5);
    } else if (D.phase === "post") start(D);
    else if (D.phase === "racing") { const L = D.run.finishers, q = L[1] ? (L[1].time - L[0].time) * L[1].v : 9; D.photo = q < .45; if (D.photo) { D.phase = "photo"; D.clock = T.photo; } else official(D); }
    else if (D.phase === "photo") official(D);
    else { over(D); D.no++; saved(D.id).no = D.no; card(D); }
  }
  function start(D) {
    const C = D.C, me = D.runners.find((q) => q.mine); if (me && me.ride && !D.riding) { me.ride = false; me.jockey = "E. Tully"; me.sim.skill = .4; note("You were not on him. E. Tully rides " + me.name + ".", 4); const a = D.actors && D.actors[me.num - 1]; if (a) { a.q = me; rideUp(D, a); } }
    D.run = S.race({ m: D.race.m, field: D.runners.map((q) => q.sim), kappa: kappaOf(C, D.race.gateS), width: C.width, dogs: D.dogs });
    if (me && me.ride) { D.hand = D.run.hand = { num: me.num, urge: .5, steer: 0, whip: 0, off: 0 }; }
    D.phase = "racing"; D.clock = 0; D.hold = D.dogs ? 4.2 : 0; D.acc = 0; D.tCall = 3; if (!D.hold) { C.gate.open(); bang(D); } if (C.crowd) C.crowd(.55);
  }
  function official(D) {
    const L = D.run.finishers.map((q) => q.num), I = L.map((n) => n - 1), B = D.book, two = (x) => +x.toFixed(2);
    D.result = L; D.payouts = { win: { num: L[0], pays: two(B.pays("win", I, I[0])) }, place: I.slice(0, 2).map((i) => ({ num: i + 1, pays: two(B.pays("place", I, i)) })), show: I.slice(0, 3).map((i) => ({ num: i + 1, pays: two(B.pays("show", I, i)) })), exacta: { nums: L.slice(0, 2), pays: two(B.pays("exacta", I, I[0], I[1])) } };
    D.phase = "official"; D.clock = PH[D.id].official; const w = D.runners[I[0]];
    // tickets
    let paid = 0, laid = 0; for (const t of D.tickets) { const o = B.pays(t.kind, I, t.i, t.j); laid += t.stake; paid += CBZ.betSlip.settle({ stake: t.stake, odds: o }, o > 0, { faction: "casino" }); }
    if (D.tickets.length) { if (CBZ.cityEvent) CBZ.cityEvent("race-finish", { race: D.dogs ? "greyhound" : "horse", win: paid > 0, profit: paid - laid }, { silent: true }); note(w.name + " wins. " + (paid > 0 ? "Your " + (D.tickets.length > 1 ? "tickets pay " : "ticket pays ") + money(paid) + "." : "Your " + (D.tickets.length > 1 ? "tickets are" : "ticket is") + " no good."), 6); }
    D.tickets = []; house(D);
    const me = D.runners.find((q) => q.mine); if (me) prize(D, me, L.indexOf(me.num) + 1);
    if (D.hud) CBZ.raceHud.finish({ place: D.hud.me ? D.runners[+D.hud.me - 1].place : null, time: D.hud.me ? D.run.R[+D.hud.me - 1].time : D.run.finishers[0].time, hold: 8, note: D.payouts ? "Win pays " + D.payouts.win.pays.toFixed(2) + " a dollar" : "", rows: D.run.finishers.map((q, i) => ({ key: String(q.num), place: i + 1, label: D.runners[q.num - 1].name, time: q.time, you: String(q.num) === D.hud.me })) }); D.hudT = 9;
    if (D.C.crowd) D.C.crowd(.35);
  }
  // what an owner gets, and what it cost the horse
  function prize(D, me, pl) {
    const h = me.guest ? null : CBZ.stable.get(me.rec.id), won = Math.round(D.race.purse * (SPLIT[pl - 1] || 0) * (me.guest ? .1 : 1)), D2 = D.entry; if (me.guest && pl === 1) { const B = saved(D.id); B.won = (B.won || 0) + 1; } D.entry = null; D.lastEntry = D2; if (won && CBZ.city.addCash) CBZ.city.addCash(won);
    if (h) { const R = h.race; R.starts++; if (pl === 1) R.wins++; else if (pl === 2) R.seconds++; else if (pl === 3) R.thirds++; R.earned += won; (h.runs = h.runs || []).push(pl); if (h.runs.length > 12) h.runs.shift(); h.state.energy = clamp(h.state.energy - .55, 0, 1); h.state.hunger = clamp(h.state.hunger + .2, 0, 1); h.state.bond = clamp(h.state.bond + (me.ride ? .06 : .02), 0, 1); if (h.seen) { h.seen.rode = 1; h.seen.speed = h.seen.heart = 1; } if (CBZ.stable.worth) h.value = CBZ.stable.worth(h); if (CBZ.stable.keep) CBZ.stable.keep(); }
    const ORD = ["", "first", "second", "third", "fourth", "fifth"]; note(me.name + (pl < 6 ? " is " + ORD[pl] + "." : " ran " + pl + "th.") + (won ? (me.guest ? " Your tenth is " : " The purse is ") + money(won) + "." : ""), 7);
    if (CBZ.cityEvent) CBZ.cityEvent("horse-race", { place: pl, won: won, ride: me.ride, cls: D.race.id }, { silent: true });
  }

  // ================================================================ WHAT YOU SEE: horses, riders, the display
  const near2 = (D) => { const b = D.C.box, p = P0(), dx = Math.max(b.minX - p.x, 0, p.x - b.maxX), dz = Math.max(b.minZ - p.z, 0, p.z - b.maxZ); return hypot(dx, dz); };
  const _a = {}, _b = {};
  function cast(D) {                                                // one more of them made each call
    const A = D.actors || (D.actors = []), i = A.length; if (i >= D.runners.length) return false;
    faceOf(D, D.runners[i]); const q = D.runners[i], H = CBZ.horses.make({ breed: q.breed, coat: q.coat, sex: q.sex, seed: q.seed, marks: q.marks, race: true, tack: D.dogs ? { number: q.num } : { saddle: "race", bridle: "race", number: q.num, blinkers: q.seed % 4 === 0 } }); if (!H) { A.push(null); return true; }
    CBZ.scene.add(H.group); H.group.userData.dynamic = true; const a = { H: H, q: q, x: 0, y: 0, z: 0, h: 0, set: false, up: false, leg: 0, pace: 0 }; A.push(a); if (D.phase === "betting") stand(D, a, i); else { a.set = false; } return true;
  }
  function stand(D, a, i) { const f = D.C.paddock && D.C.paddock.stall; if (f) f(i, _a); else D.C.gate.post(i, _a); a.x = _a.x; a.y = _a.y; a.z = _a.z; a.h = _a.heading; a.set = true; }
  // the riders are the same men all day: out of one race's silks and into the next one's
  const MEN = [];
  function rideUp(D, a) {
    if (a.up || D.dogs || a.q.ride) return; a.up = true; if (!CBZ.makeCharacter) return;
    let ch = MEN.pop(); if (!ch) {
      const r = dice(a.q.seed + 5); ch = CBZ.makeCharacter({ skin: [0xf0c9a4, 0xc68642, 0x8d5524, 0xe0ac69][(r() * 4) | 0], hair: 0x2a1d16, shirt: a.q.silks ? a.q.silks.body : 0xb3202c, pants: 0xf2efe6, build: r() < .3 ? "f" : "m" }); if (!ch) return; ch.group.scale.setScalar(.63);
    }
    a.ch = ch; ch.group.visible = true; if (CBZ.tack && CBZ.tack.dressJockey) CBZ.tack.dressJockey(ch, a.q.silks); a.H.rider(ch, "jockey");
  }
  function clear(D) { for (const a of D.actors || []) if (a) { if (a.H.rider) a.H.rider(null); if (a.ch) { if (a.ch.group.parent) a.ch.group.parent.remove(a.ch.group); if (MEN.length < 12) MEN.push(a.ch); a.ch = null; } CBZ.scene.remove(a.H.group); a.H.dispose(); } D.actors = null; }
  function put(a, dt, x, y, z, h, extra) { a.x = x; a.y = y; a.z = z; a.h = h; a.H.drive(dt, Object.assign({ x: x, y: y, z: z, heading: h, ground: y }, extra)); }
  // from where he is toward a point at v
  function walk(a, dt, x, y, z, h, v) {
    const dx = x - a.x, dz = z - a.z, d = hypot(dx, dz), m = Math.min(d, v * dt); let to = d > .25 ? Math.atan2(dz, dx) : h, e = Math.atan2(Math.sin(to - a.h), Math.cos(to - a.h)); const nh = a.h + clamp(e, -2.6 * dt, 2.6 * dt), k = d > .01 ? m / d : 0; put(a, dt, a.x + dx * k, lerp(a.y, y, Math.min(1, dt * 6)), a.z + dz * k, nh); return d - m < .3;
  }
  // is he where you could see him go?
  const _s = new THREE.Vector3(); function inView(a) { const c = CBZ.camera, p = a.H.group.position; if (!c) return false; if (c.position.distanceTo(p) > 170) return false; _s.set(p.x, p.y + 1.2, p.z).project(c); return _s.z < 1 && Math.abs(_s.x) < 1.15 && Math.abs(_s.y) < 1.3; }
  function show(D, dt) {
    const A = D.actors, C = D.C; if (!A) return; const R = D.race, t = PH[D.id].post - D.clock;
    for (let i = 0; i < A.length; i++) {
      const a = A[i]; if (!a) continue; const q = a.q, r = D.run && D.run.R[i];
      if (D.phase === "betting") { put(a, dt, a.x, a.y, a.z, a.h, { alert: 0 }); }
      else if (D.phase === "post") {
        rideUp(D, a); C.gate.post(i, _b); const px = _b.x, py = _b.y, pz = _b.z, ph = _b.heading, cut = D.dogs ? 0 : 15;
        const way = C.paddock && C.paddock.way && !D.dogs ? (D.way || (D.way = C.paddock.way())) : null;
        if (way && t < cut) { const go = t - i * 1.1; if (go < 0) put(a, dt, a.x, a.y, a.z, a.h); else { a.leg = a.leg || 0; const w = way[Math.min(a.leg, way.length - 1)]; if (walk(a, dt, w[0], a.y, w[1], a.h, 2.1) && a.leg < way.length - 1) a.leg++; } }
        else {                                                      // behind the gate, round, and in, two at a time
          if (!a.behind) { a.behind = true; C.at(R.gateS - 16 - (i % 3) * 4, clamp(_b.d != null ? _b.d : 2 + i * 1.4, 1, C.width - 1), _a); put(a, .001, _a.x, _a.y, _a.z, _a.heading); a.H.drive(.001, { x: _a.x, y: _a.y, z: _a.z, heading: _a.heading, ground: _a.y }); }
          const load = cut + 2 + ((i * 7) % A.length) * (D.dogs ? 1.1 : 1.15); if (t < load) put(a, dt, a.x, a.y, a.z, a.h, { alert: .4 }); else walk(a, dt, px, py, pz, ph, 2.4);
        }
      } else if (r) {
        if (D.phase === "racing" && D.hold > 0) { put(a, dt, a.x, a.y, a.z, a.h, { alert: 1 }); continue; }
        const s = R.gateS + r.p, late = D.phase === "official" ? PH[D.id].official - D.clock : 0, away = late > 9 && a !== D.riding && (a.away || late > (D.dogs ? 14 : 17) || !inView(a)), win = away && D.run.finishers[0] === r && C.winners;
        if (win) { a.away = true; if (!a.home) { a.home = true; a.h = C.winners.heading; } put(a, dt, C.winners.x, C.winners.y, C.winners.z, a.h, { alert: .6 }); a.H.urge = 0; continue; }
        if (away) { a.away = true; a.H.group.visible = false; if (a.ch) a.ch.group.visible = false; continue; }      // (led off home, once you are not looking: him and the one on his back)
        C.at(s, r.d, _a); const vd = (r.d - (a.d0 == null ? r.d : a.d0)) / Math.max(.001, dt); a.d0 = r.d; a.dh = lerp(a.dh || 0, Math.atan2(clamp(vd, -2, 2), Math.max(4, r.v)), Math.min(1, dt * 5)); a.H.urge = r.done ? .15 : r.urge; if (r.whip > .6) { a.H.whip = 1; if (CBZ.horseSound && !a.cr) CBZ.horseSound.crack(_a.x, _a.z); a.cr = true; } else a.cr = false; put(a, dt, _a.x, _a.y, _a.z, _a.heading + a.dh, { alert: r.v < 2 ? .8 : 0 });
      }
    }
    if (D.riding) ride(D, dt);
  }

  // ---------------------------------------------------------------- the display over the race (ui/race_hud.js)
  // his own face on the map: the coat, the blaze and the bridle he is wearing
  function faceOf(D, q) { return CBZ.raceHud.face ? CBZ.raceHud.face({ beast: { breed: q.breed, coat: q.coat, sex: q.sex, seed: q.seed, marks: q.marks, race: true, tack: D.dogs ? { number: q.num } : { bridle: "race", blinkers: q.seed % 4 === 0 } } }, "beast" + q.breed + q.seed + q.coat + (D.dogs ? q.num : "")) : null; }
  function hudOn(D) {
    if (D.hud || !CBZ.raceHud || CBZ.raceHud.on()) return; const C = D.C, R = D.race, pts = [], n = 90; for (let i = 0; i < n; i++) { C.at(i / n * C.lap, C.width / 2, _a); pts.push([_a.x, _a.z]); }
    C.at(0, C.width / 2, _a); const fin = [_a.x, _a.z], me = D.runners.find((q) => q.mine) || (D.tickets[0] && D.runners[D.tickets[0].i]); let chute = null; const gd = D.C.distances.find((d) => d.id === R.dist);
    if (gd && gd.chute) { chute = []; for (let i = 0; i <= 8; i++) { C.at(R.gateS + i * 18, C.width / 2, _a); chute.push([_a.x, _a.z]); } }
    CBZ.raceHud.start({ id: "derby:" + D.id, title: R.name, laps: 1, digits: 2, unit: D.dogs ? "m" : "furlong", me: me ? String(me.num) : null, track: { pts: pts, closed: true, start: fin, finish: fin, chute: chute }, racers: D.runners.map((q) => ({ key: String(q.num), label: q.name, color: (D.dogs ? TRAP : CLOTH)[(q.num - 1) % 10], num: q.num, face: faceOf(D, q) })) }); D.hud = { me: me ? String(me.num) : null };
  }
  function hud(D) {
    if (!D.hud || D.phase !== "racing") return; const C = D.C, R = {}, run = D.run, m = D.race.m; for (const r of run.R) { C.at(D.race.gateS + r.p, r.d, _a); R[r.num] = { x: _a.x, z: _a.z, heading: _a.heading, place: r.place }; }
    const me = D.hud.me && run.R[+D.hud.me - 1], by = run.R.slice().sort((a, b) => a.place - b.place), gap = (a, b) => (a && b ? (Math.abs(a.p - b.p) / 2.4).toFixed(1) + " L" : null);
    CBZ.raceHud.update({ time: me && me.done ? me.time : Math.max(0, run.t), left: Math.max(0, m - (me || by[0]).p), place: me ? me.place : null, ahead: me && me.place > 1 ? gap(by[me.place - 2], me) : null, behind: me && me.place < by.length ? gap(me, by[me.place]) : null, note: D.riding ? null : D.call, racers: R });
  }
  function hudOff(D) { if (D.hud) { D.hud = null; if (CBZ.raceHud.on() === "derby:" + D.id) CBZ.raceHud.stop(); } }
  // the man in the box
  function caller(D) {
    const by = D.run.R.slice().sort((a, b) => a.place - b.place), n = (r) => D.runners[r.num - 1].name, L = (a, b) => (a.p - b.p) / 2.4, left = D.race.m - by[0].p, gap = L(by[0], by[1]), how = gap < .3 ? "a head" : gap < .7 ? "half a length" : gap < 1.4 ? "a length" : Math.round(gap) + " lengths";
    if (by[0].done) return; const last = by[by.length - 1], fav = D.runners.slice().sort((a, b) => a.odds - b.odds)[0], fr = D.run.R[fav.num - 1], th = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]; let s; D.nCall = (D.nCall || 0) + 1;
    if (D.run.t < 6) s = "They're off. " + n(by[0]) + " breaks on top.";
    else if (left < 90) s = gap < .6 ? n(by[0]) + " and " + n(by[1]) + ", stride for stride!" : gap > 4 ? n(by[0]) + " is all alone!" : n(by[0]) + " is going to win it!";
    else {
      const mover = by.slice(1).filter((r) => r.v - by[0].v > .35 && L(by[0], r) < 9).sort((a, b) => b.v - a.v)[0];
      s = left < 380 && mover ? n(mover) + " is flying " + (mover.d > 4 ? "on the outside" : "up the rail") + "!" : left < 300 ? "Into the stretch. " + n(by[0]) + " by " + how + " from " + n(by[1]) + "."
        : [n(by[0]) + " by " + how + ", then " + n(by[1]) + " and " + n(by[2] || by[1]) + ".", "The favorite, " + fav.name + ", is " + (fr.place < 4 ? "right there in " + th[fr.place] : th[fr.place] + " and has it to do") + ".", n(by[1]) + (gap < 1 ? " keeps " + n(by[0]) + " honest." : " chases, " + how + " back."), "Last of them is " + n(last) + ", " + Math.round(L(by[0], last)) + " lengths off it."][(D.nCall + D.no) % 4];
    } D.call = s;
  }
  function bang(D) { const H = CBZ.horseSound; if (H) { D.C.gate.post(0, _a); H.gate(_a.x, _a.z); } }

  // ================================================================ YOU, ON HIS BACK
  function canMount(D) { const me = D.runners.find((q) => q.mine && q.ride), a = me && D.actors && D.actors[me.num - 1]; return a && !D.riding && (D.phase === "post" || (D.phase === "betting" && a.set)) ? a : null; }
  function mount(D, a) { if (!CBZ.cityRide || !CBZ.cityRide.carry) return; D.riding = a; a.up = true; if (D.phase === "betting") D.clock = Math.min(D.clock, 6); CBZ.cityRide.carry(a.H, "jockey"); dress(a.q.silks); note("W asks him. S sits him down. A and D steer. Space is the whip.", 6); }
  function ride(D, dt) {
    const h = D.hand, a = D.riding; if (!h) return; const k = CBZ.keys || {}, on = (c) => !!(k[c]), up = on("w") || on("arrowup"), dn = on("s") || on("arrowdown");
    h.urge = clamp(h.urge + ((up ? 1 : dn ? 0 : .5) - h.urge) * Math.min(1, dt * 4), 0, 1); h.steer = (on("d") || on("arrowright") ? 1 : 0) - (on("a") || on("arrowleft") ? 1 : 0); const w = on(" ") || on("shift"); if (w && !h.down) { h.whip = 1; a.H.whip = 1; } h.down = w;
    const r = D.run.R[h.num - 1]; if (D.run.t < .7 && !h.gone) { r.late = up ? Math.min(r.late, Math.max(.05, D.run.t)) : Math.max(r.late, Math.min(.6, D.run.t + .05)); if (up) h.gone = true; }
    // he tells you himself: ears flat and blowing when the tank is low
    a.H.tired = 1 - clamp(r.tank / r.tank0, 0, 1);
  }
  // the colours you ride in, over whatever you came in; and your own clothes again after
  let dressed = false;
  function dress(s) {
    const T = CBZ.tack, ch = CBZ.playerChar; if (!ch || !T || !T.dressJockey) return;
    if (s) { dressed = true; T.dressJockey(ch, s); } else if (dressed) { dressed = false; T.undressJockey(ch); if (CBZ.cityOutfitApplyPlayer) CBZ.cityOutfitApplyPlayer(); }
  }
  function dismount(D) { const a = D.riding; if (!a) return; D.riding = null; D.hand = null; dress(null); const w = D.C.winners || a; CBZ.cityRide.drop(w.x + 1.6, w.z + 1.6); }

  // ================================================================ OVER, AND THE NEXT ONE
  function over(D) { dismount(D); hudOff(D); clear(D); D.way = null; if (D.lastEntry) { giveBack(CBZ.stable.get(D.lastEntry.rec), D); D.lastEntry = null; } }

  let tick = 0;
  function update(dt) {
    if (!CBZ.courses || g.state !== "playing") return; tick -= dt; const look = tick < 0; if (look) tick = .5;
    for (const id in CBZ.courses) {
      const D = dayOf(id); if (!D) continue; if (D.C !== CBZ.courses[id]) { clear(D); D.C = CBZ.courses[id]; D.way = null; }
      if (look) { const d = near2(D), was = D.near; D.near = d < 380; D.here = d < 30; if (D.near && !was) back(D); }
      const busy = D.tickets.length || D.entry || D.riding; if (!D.near && !busy && D.phase === "betting") { if (D.actors) clear(D); continue; }
      if (D.phase === "racing") {
        if (D.hold > 0) { D.hold -= dt; if (D.C.lure) D.C.lure.set(D.race.gateS - D.hold * 17 + 11); if (D.hold <= 0) { D.C.gate.open(); bang(D); } }
        else { D.acc = Math.min(.25, D.acc + dt); while (D.acc >= 1 / 60) { D.acc -= 1 / 60; D.run.step(1 / 60); } D.clock = D.run.t; for (const r of D.run.R) { const q = D.runners[r.num - 1]; q.place = r.place; q.s = D.race.gateS + r.p; q.d = r.d; }
          const lead = D.run.lead; if (D.C.lure && lead) D.C.lure.set(D.race.gateS + Math.max(lead.p + 9, (D.lureP = Math.max(D.lureP || 0, lead.p + 9)))); if ((D.tCall -= dt) < 0) { D.tCall = 4.2; caller(D); } if (D.C.crowd && lead) D.C.crowd(clamp(.45 + .55 * (1 - (D.race.m - lead.p) / 420), .45, 1));
          if (D.run.over && D.run.t > D.run.finishers[D.run.finishers.length - 1].time + 1.2) { D.lureP = 0; next(D); } }
      } else { if (!(D.entry && D.entry.ride && !D.here && D.phase === "betting" && D.clock < 45)) D.clock -= dt; if (D.phase === "betting" && look) prices(D, 1 - D.clock / PH[id].betting); if (D.clock <= 0) next(D); }
      const seen = D.near && !document.hidden; if (seen && !(D.actors && D.actors.length >= D.runners.length) && (D.phase !== "official")) { if ((D.tMake = (D.tMake || 0) - dt) < 0) { D.tMake = D.phase === "betting" ? .22 : 0; cast(D); } } else if (!seen && D.actors && !D.riding) clear(D);
      show(D, dt); if ((D.phase === "racing") && (D.here || D.riding)) { hudOn(D); hud(D); } else if (D.hud && D.phase === "official" && (D.hudT -= dt) < 0) hudOff(D); else if (D.hud && !D.here && !D.riding) hudOff(D);
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(49.9, update);

  // ================================================================ THE WINDOW AND THE OFFICE
  let slipOn = null;
  function shut(D, who) { if (D.phase === "betting" && D.clock > 3) return false; say(who, D.phase === "racing" ? "They're running. Next race in a minute." : "Windows are closed. Next race in a minute."); return true; }
  function window_(id, who) {
    const D = dayOf(id); if (!D) { say(who, "No racing today."); return; } if (shut(D, who)) return; const R = D.race, B = D.book, ix = (p) => +p.id; slipOn = D; D.near = D.near || true;
    CBZ.betSlip.open({
      key: "track:" + id, title: D.C.name, stakes: [2, 5, 10, 20, 50, 100, 250, 500, 1000, 2500, 5000], stake: 20,
      sub: () => "Race " + R.no + ", " + R.name + ", " + R.distance + ". Off in " + Math.max(1, Math.round(D.clock / 5) * 5) + " seconds.",
      picks: D.runners.map((q, i) => ({ id: String(i), label: String(q.num).padEnd(3) + q.name, odds: q.odds, sub: (D.dogs ? "" : q.jockey + ", ") + "last " + q.last })),
      kinds: [{ id: "win", label: "Win", wins: (p) => "if " + D.runners[ix(p)].name + " wins", pays: (p) => B.guess("win", ix(p)) }, { id: "place", label: "Place", wins: (p) => D.runners[ix(p)].name + " 1st or 2nd, about", pays: (p) => B.guess("place", ix(p)) },
        { id: "show", label: "Show", wins: (p) => D.runners[ix(p)].name + " in the first 3, about", pays: (p) => B.guess("show", ix(p)) }, { id: "exacta", label: "Exacta", two: true, wins: (p, q) => (q ? D.runners[ix(p)].num + " then " + D.runners[ix(q)].num + ", about" : ""), pays: (p, q) => (q ? B.guess("exacta", ix(p), ix(q)) : 0) }],
      onPlace: function (p, stake, odds, kind, q) {
        if (D.race !== R || D.phase !== "betting") { if (CBZ.city.addCash) CBZ.city.addCash(stake); say(who, "Too late. They're at the post."); return; }
        const k = kind ? kind.id : "win"; D.tickets.push({ kind: k, i: ix(p), j: q ? ix(q) : null, stake: stake, label: p.label }); B.bet(k, ix(p), q ? ix(q) : null, stake); prices(D, 1 - D.clock / PH[id].betting);
        say(who, D.runners[ix(p)].name + (q ? " and " + D.runners[ix(q)].name : "") + ". They go off in " + (D.clock > 90 ? "a couple of minutes." : Math.max(5, Math.round(D.clock / 5) * 5) + " seconds."), 4);
      },
    });
  }
  /* THE RACE SECRETARY. Your own horse into the next race, with a hired rider or you; a ride on
     somebody else's (nobody gives a stranger the favourite: the outsiders first, better ones as you win);
     and the place itself is for sale. Who owns it rides what he likes and keeps the house's part. */
  const PRICE = { horse: 2400000, dog: 160000 }, PART = .06, owns = (id) => !!saved(id).own;
  function rides(D) { const B = saved(D.id), by = D.runners.filter((q) => !q.mine).sort((a, b) => b.odds - a.odds); return owns(D.id) ? by.reverse() : by.slice(0, 3 + 2 * (B.won || 0)); }
  /* While he is entered he is the course's: he leaves the field or the stall he was in, and goes back to it after. */
  function takeIn(D, h) { if (!h || String(h.where).indexOf("track:") === 0) return; h.back = { where: h.where, at: h.at }; CBZ.stable.putUp(h.id, "track:" + D.id); }
  function giveBack(h, D) {
    const b = h && h.back; if (!h || String(h.where).indexOf("track:") !== 0) return; delete h.back; if (b && b.where !== "out") { CBZ.stable.putUp(h.id, b.where); return; }
    const w = D && D.here && (D.C.winners || D.C.rail); if (w) { CBZ.stable.bringOut(h.id, w.x + 3, w.z + 3); return; } h.where = "out"; const p = P0(); h.at = (b && b.at) || { x: p.x, z: p.z }; CBZ.stable.keep();
  }
  function office(id, who, hid) {
    const D = dayOf(id || "horse"); if (!D) return; id = D.id; const riding = D.runners.find((q) => q.mine), jock = JOCKEYS.filter((j, i) => i % 3 === 0), fee = (j) => Math.round(60 + 900 * j[1] * j[1] * j[1]);
    const L = D.dogs || D.entry || riding || !CBZ.stable ? [] : (CBZ.stable.owned() || []).filter((h) => h.breed !== "pony" && !(h.wild > .3)).sort((a, b) => (b.id === hid) - (a.id === hid)), picks = L.map((h) => { const c = classFor(h); return { id: "h" + h.id, label: h.name, sub: c.name + ", purse " + money(c.purse) + (h.state.energy < .5 ? ", tired" : ""), pays: money(c.fee) }; });
    if (!D.dogs && !D.entry && !riding && D.phase === "betting" && D.clock > 8) for (const q of rides(D)) picks.push({ id: "r" + q.num, label: "Ride " + q.name, sub: "Race " + D.race.no + ", number " + q.num + ", " + q.frac + ". A tenth of what it wins", pays: "free" });
    if (!owns(id)) picks.push({ id: "own", label: D.C.name, sub: "The course itself: the house keeps a part of every bet" + (D.dogs ? "" : ", and you ride what you like"), pays: money(PRICE[id]) });
    if (!picks.length) { say(who, D.entry ? D.entry.name + " is entered. Be here for it." : riding ? "You ride number " + riding.num + ". Be in the paddock." : "Nothing to sign just now."); return; }
    const own = (p) => p && p.id === "own", guest = (p) => p && p.id[0] === "r";
    CBZ.betSlip.open({
      key: "entry:" + id, title: D.C.name, sub: "One race. The class is picked to suit the horse. A tired horse runs like one.", stakes: [0], stake: 0, words: { title: D.dogs ? "THE OFFICE" : "ENTRY FORM", head: "RIDER", place: (p) => (own(p) ? "Buy " + p.label : guest(p) ? p.label : "Enter " + p.label), slip: "SIGNED", foot: "The fee is not returned.", foot2: "Be here for the race.", stamp: "SIGNED" }, picks: picks,
      kinds: [{ id: "ride", label: "You ride", verb: "Ride it yourself" }].concat(D.dogs ? [] : jock.map((j) => ({ id: j[0], label: j[0] + ", " + money(fee(j)), verb: "Hire " + j[0] }))),
      onPlace: function (p, _s, _o, kind) {
        if (own(p)) { if (!CBZ.city.spend(PRICE[id])) { say(who, "It is " + money(PRICE[id]) + ". Come back with it."); return; } const B = saved(id); B.own = 1; B.since = hoursNow(); say(who, "Then it is yours, boss. Every race pays you now.", 5); if (CBZ.cityEvent) CBZ.cityEvent("bought-course", { id: id }, { silent: true }); return; }
        if (guest(p)) { const q = D.runners[+p.id.slice(1) - 1]; if (!q || D.phase !== "betting" || D.race.no !== +(/Race (\d+)/.exec(p.sub) || [])[1]) { say(who, "Too late for that one."); return; } q.mine = q.ride = q.guest = true; q.jockey = "You"; q.sim.skill = .5; say(who, "Number " + q.num + ", " + q.name + ". Be in the paddock when they call riders up.", 5); return; }
        const j = jock.find((q) => kind && q[0] === kind.id), h = CBZ.stable.get(p.id.slice(1)) || CBZ.stable.get(+p.id.slice(1)), c = h && classFor(h), cost = c ? c.fee + (j ? fee(j) : 0) : 0; if (!h) return; if (!CBZ.city.spend(cost)) { say(who, "That is " + money(cost) + ". Come back with it."); return; }
        enter(id, h.id, { ride: !j, jockey: j && j[0], paid: cost }); say(who, h.name + " runs in the next race. " + (j ? j[0] + " rides." : (D.here ? "Be in the paddock when they call riders up." : "They hold the race for you at " + D.C.name + ".")), 5); if (!D.here && !j && CBZ.fullMap && CBZ.fullMap.setWaypoint) { const w = D.C.paddock ? D.C.paddock.stall(0, {}) || {} : {}, b = D.C.box; try { CBZ.fullMap.setWaypoint(w.x != null ? w.x : (b.minX + b.maxX) / 2, w.z != null ? w.z : (b.minZ + b.maxZ) / 2, D.C.name); } catch (e) {} }
      },
    });
  }
  // what the house made: of a race you saw, and of the ones it ran without you
  const hoursNow = () => (CBZ.stable && CBZ.stable.hours ? CBZ.stable.hours() : 0);
  function house(D) { const B = saved(D.id); if (!B.own) return; const t = Math.round(D.book.at(1).total * PART); if (t > 0) { CBZ.city.addCash(t); note(D.C.name + " made you " + money(t) + ".", 4); } B.since = hoursNow(); }
  function back(D) { const B = saved(D.id); if (!B.own) return; const h = clamp(hoursNow() - (B.since || 0), 0, 96); if (h < 1) return; B.since = hoursNow(); const t = Math.round(h * 2 * (D.dogs ? 7000 : 70000) * PART); CBZ.city.addCash(t); note(D.C.name + " made you " + money(t) + " while you were gone.", 6); }
  const silksOf = (h) => h.silks || (h.silks = silks(dice(h.seed + 99)));
  function enter(id, recId, o) {
    const D = dayOf(id), h = CBZ.stable.get(recId); if (!D || !h) return false; o = o || {};
    D.entry = { rec: h.id, name: h.name, ride: !!o.ride, jockey: o.jockey || null, silks: silksOf(h), paid: o.paid || 0 }; takeIn(D, h);
    // into the race that is taking bets, if nobody has money on it yet; else the one after
    if (D.phase === "betting" && !D.tickets.length) { clear(D); const k = Math.max(45, D.clock); card(D); D.clock = k; D.entry.at = D.no; } else D.entry.at = D.no + 1; return true;
  }
  function scratch(id) { const D = DAYS[id]; if (!D || !D.entry || D.phase !== "betting") return false; giveBack(CBZ.stable.get(D.entry.rec), D); D.entry = null; clear(D); card(D); return true; }
  function state(id) { const D = dayOf(id); return D ? { phase: D.phase, clock: D.clock, race: D.race, runners: D.runners, pools: D.pools, result: D.result, payouts: D.payouts, photo: D.photo, mine: D.entry } : null; }
  // a bookmaker's shop in town takes bets on both
  function verbs(who, add) { if (course("horse")) { add("horses", "Bet horses", (v) => window_("horse", v)); add("entry", "Enter horse", (v) => office("horse", v)); } if (course("dog")) { add("dogs", "Bet dogs", (v) => window_("dog", v)); } }

  // the horse you are to ride, in the paddock
  let wired = false; if (CBZ.onUpdate) CBZ.onUpdate(46.9, function () {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true; const tok = { x: 0, z: 0, pos: { x: 0, y: 1.2, z: 0 } };
    I.registerZone({ id: "derby-mount", kind: "derby-mount", prio: 70, find: function (x, z) { const D = DAYS.horse, a = D && canMount(D); if (!a || hypot(a.x - x, a.z - z) > 4.5) return null; tok.a = a; tok.x = tok.pos.x = a.x; tok.z = tok.pos.z = a.z; return tok; }, options: [{ id: "derby-up", prio: 9, forceYes: true, campaignSafe: true, label: "Get on", canShow: () => !!canMount(DAYS.horse), onSelect: () => mount(DAYS.horse, tok.a) }] });
    if (I.describe) I.describe("derby-mount", () => ({ label: tok.a ? tok.a.q.name : "Your horse", note: tok.a ? "Number " + tok.a.q.num : "" }));
  });

  CBZ.derby = { owns: owns, state: state, window: window_, office: office, enter: enter, scratch: scratch, verbs: verbs, tickets: (id) => (DAYS[id] ? DAYS[id].tickets : []), day: dayOf, classFor: classFor, silksOf: silksOf, CLOTH: CLOTH, TRAP: TRAP, skip: (id, s) => { const D = dayOf(id); if (D) D.clock = Math.min(D.clock, s || 0); } };
})();
