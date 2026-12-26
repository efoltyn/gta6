/* A driver challenges you through the window. The conversation, wager and
   sprint all refer to the same two vehicles, including when somebody walks
   away. Neither the route on the phone nor the stadium season changes. */
(function () {
  "use strict";
  const C = window.CBZ, g = C.game, I = C.interactions;
  const money = n => "$" + Math.abs(n).toLocaleString("en-US");
  let run = null, off = 0, pause = 0, scan = 0, invite = 0, horn = false;
  let asked = new WeakMap();
  function atWheel(car) {
    const p = C.player;
    if (!car || !p?.driving || p._vehicle !== car || p.dead || car.dead || !car.player ||
        car.boat || car.airClass || car._raceCar || car._military || car._custodyUnit ||
        car.police || car._emg || car._tow || car._heldBy || C.cityPaxAboard?.(car)) return false;
    const seat = C.carSeats?.playerSeat(car);
    return !seat || seat.id === "driver";
  }
  function free() {
    return !g.wanted && !C.cityMenuOpen && !C.fullMap?.active && !C.road?.asks?.() &&
      !C.cuffedPlayer?.on?.() && !C.phoneIsOpen?.() && !C.cardUp;
  }
  function say(s, text) {
    if (s.ped && !s.ped.dead) C.speech?.say(s.ped, text, { act:"offer", force:true, headY:1.45, secs:3.8, to:C.player });
  }
  function record(s, payout) {
    const win = payout.result === "win", pink = payout.kind === "pink";
    const title = pink ? (payout.car?.model?.name || "Car") : money(payout.cash);
    const book = g.cityWorld.streetRaces ||= { wins:0, losses:0, streak:0, cash:0, cars:0 };
    book[win ? "wins" : "losses"]++;
    book.streak = win ? book.streak + 1 : 0;
    if (pink) book.cars += win ? 1 : -1;
    else book.cash += payout.cash;
    const q = s.q;
    book.last = { driver:s.name, won:win, stake:title, metres:Math.round(q.distance), time:q.playerTime || null };
    C.cityWorldMarkDirty?.();
    C.cityFeed?.((win ? "Beat " : "Lost to ") + s.name + " · " + (win ? "+" : "−") + title);
    return (win ? "Won " : "Lost ") + title;
  }
  function end(s, outcome) {
    if (run !== s) return;
    run = null;
    pause = s.ticket ? 50 : s.ped ? 27 : 1.5;
    invite = 0;
    if (s.ped && !s.ticket) C.cityDriverWindow(s.q.rival, false);
    C.streetCourse.stop(s.q);
    I.refresh();
    if (!s.ticket) return;
    const payout = C.streetStakes.settle(s.ticket, outcome);
    if (g.cityWorld !== s.world || !payout) return;
    const text = payout.result === "void" ? (s.q.winner === "draw" ? "Dead heat" : "Race off") : record(s, payout);
    result(s, text, payout.result);
  }

  /* On the road the two of them are shown by ui/race_hud.js, in metres from
     the line: the course is straight, and until green the line rolls along. */
  const AT = { me:{}, them:{} };
  function place(q, key, c, m) {
    const a = AT[key], cross = q.road.vertical ? c.pos.x-q.road.x-q.mid : c.pos.z-q.road.z-q.mid;
    a.x = -cross * (q.road.vertical ? q.fz : -q.fx); a.z = -m;
    a.heading = Math.atan2(q.fx,q.fz) - c.heading - Math.PI/2;
  }
  function show(s) {
    const q = s.q;
    C.raceHud.start({ id:"street", title:Math.round(q.distance) + " m · " + (s.ticket.kind === "pink" ? "keys" : money(s.price.cash)), me:"me",
      track:{ pts:[[0,0],[0,-q.distance]], start:[0,0], finish:[0,-q.distance] },
      racers:[{ key:"me", label:"You", color:paint(q.player), face:C.raceHud.face({ ped:C.city.playerActor, rig:C.playerChar }) },
        { key:"them", label:s.name, color:paint(q.rival), face:C.raceHud.face({ ped:s.ped }) }] });
  }
  const paint = c => "#" + (c.color == null ? 0x8a94a3 : c.color & 0xffffff).toString(16).padStart(6,"0");
  function shown(s) {
    const q = s.q, H = C.raceHud, d = q.playerM-q.rivalM, lead = d >= 0, gap = Math.abs(Math.round(d)) + " m";
    if (s.phase === "count") {
      const n = Math.ceil(3-s.time);
      if (n !== s.said) H.say(String(s.said = n), "count", 1);
    } else if (s.said) { s.said = 0; H.say("GO","go",1); }
    place(q,"me",q.player,q.playerM); place(q,"them",q.rival,q.rivalM);
    AT.me.place = lead ? 1 : 2; AT.them.place = lead ? 2 : 1;
    H.update({ time:s.phase === "run" ? q.elapsed : 0, left:q.distance-q.playerM, place:s.phase === "run" ? AT.me.place : 0, racers:AT,
      ahead:lead ? null : gap, behind:lead ? gap : null });
  }
  function result(s, text, how) {
    const q = s.q, H = C.raceHud;
    if (H.on() !== "street") return;
    if (how === "void" || C.player.dead) { off = 2.5; H.say(text,"",2.5); return; }
    const win = how === "win", d = "+" + Math.max(1,Math.round(Math.abs(q.playerM-q.rivalM))) + " m";
    const row = (key,label,t,won) => ({ key, label, you:key === "me", place:won ? 1 : 2, time:t || (q.reason === "finish" ? d : "Off") });
    const me = row("me","You",q.playerTime,win), them = row("them",s.name,q.rivalTime,!win);
    H.finish({ place:me.place, time:q.playerTime || "", rows:win ? [me,them] : [them,me], note:text, hold:5 });
  }
  function reset() {
    if (run) end(run, "void");
    pause = invite = scan = 0; horn = false;
    asked = new WeakMap();
    off = 0;
    if (C.raceHud.on() === "street") C.raceHud.stop();
  }
  // The window stays open long enough to hear the offer. Drive off without
  // answering and no funds or titles have changed hands.
  function valid(s) {
    return s === run && g.state === "playing" && free() && atWheel(s.q.player) &&
      !s.q.rival.dead && !s.ped.dead && !s.ped.ko && s.world === g.cityWorld &&
      s.q.rival.occ?.seats.some(a => a.slot === "driver" && a.ped === s.ped && !a.gone) &&
      Math.hypot(s.q.player.pos.x-s.q.rival.pos.x, s.q.player.pos.z-s.q.rival.pos.z) < 10;
  }
  function answer(s, kind, phase) {
    if (run !== s || s.phase !== phase || !valid(s)) return false;
    if (kind === "pass") { end(s); return true; }
    if (kind === "pink" && !s.price.pink || kind === "cash" && !s.price.cash) return false;
    // A stray key or a second tap on the old card cannot sign away a car.
    if (kind === "pink" && phase === "offer") {
      say(s, "Loser hands over the keys. Deal?");
      choices(s, "confirm");
      return true;
    }
    const q = s.q;
    s.ticket = C.streetStakes.open(q.player, q.rival, s.ped, kind, s.price.cash);
    if (!s.ticket) { say(s, "Deal's off."); end(s); return false; }
    s.phase = "count"; s.time = 0;
    C.cityDriverWindow(q.rival, false);
    I.refresh();
    say(s, "Straight ahead. On three!");
    show(s);
    return true;
  }
  function choices(s, phase) {
    s.phase = phase; s.time = 0;
    const set = [], rows = [];
    function reply(kind, key, label) {
      const id = "sprint-" + phase + "-" + kind;
      const fn = () => answer(s, kind, phase);
      const opt = { id, label, say:true, campaignSafe:true, forceYes:true, onSelect:fn };
      set.push({ id, label, fn });
      rows.push({ key, label, opt, hold:false, proposal:label, decision:"yes" });
    }
    if (phase === "confirm") reply("pink","k","Bet my car");
    else {
      if (s.price.cash) reply("cash","i","Race for " + money(s.price.cash));
      if (s.price.pink) reply("pink","j","Pink slips?");
    }
    reply("pass", phase === "confirm" ? "i" : "k", "Decline");
    s.rows = rows;
    s._iopts = rows.map(row => row.opt);
    s.words = { name:phase === "confirm" ? s.q.player.model.name : s.name, set };
    I.refresh();
  }
  function asking() {
    return run && (run.phase === "offer" || run.phase === "confirm") ? run : null;
  }
  // Use the same keys and seated thumb column as other conversations. The
  // target is this offer, so a cached answer can never accept the next one.
  // Unlike a static stop, a driver's answer can change while both cars
  // stand still. Bypass the fixture cache and ask the current driver.
  I.registerSource({
    id:"street-challenge", kind:"street-challenge", driving:true, prio:200,
    find(x,z,ctx,push) { if (asking()) push(run,0); }
  });
  I.describe("street-challenge", s => ({ label:s.words.name }));
  I.registerVerbCard(pick => pick.kind === "street-challenge" && pick.t === asking() ? pick.t.rows : null);
  function seated() { return asking()?.words || null; }
  seated.seated = true;
  (C.dockWords ||= []).unshift(seated);

  function challenge(s) {
    const q = s.q, c = q.rival;
    if (!C.cityDriverWindow(c, true, q.player)) return end(s);
    s.ped = C.carOccupantsReal(c, "driver")[0];
    if (!s.ped) { C.cityDriverWindow(c, false); return end(s); }
    s.price = C.streetStakes.quote(q.player, c, s.ped);
    if (!s.price.cash && !s.price.pink) { end(s); pause = 1.5; return; }
    s.name = s.ped.name || c.model?.name || "Driver";
    s.phase = "window"; s.time = 0;
  }
  function offer(s) {
    const d = Math.round(s.q.distance);
    const price = s.price.cash ? money(s.price.cash) : "keys";
    const stakes = s.price.pink && s.price.cash ? price + " or keys?" : "For " + price + "?";
    const line = s.price.pink ? d + " metres. " + stakes :
      s.q.rival.driver.aggr > 0.5 ? price + " says I beat you. " + d + " metres." :
      "Race you " + d + " metres for " + price + "?";
    say(s, line);
    choices(s, "offer");
  }
  function look(car) {
    if (!free() || !atWheel(car) || car.v < -0.4 || car.v > 12 || car._knock || !C.city.arena) return;
    let best = null, score = -Infinity;
    const now = g.elapsed || 0;
    const interest = Math.min(.22, (g.cityWorld?.streetRaces?.streak || 0) * .045);
    for (const c of C.cityCars) {
      if (!c?.ai || c === car || !c.driver || c.dead || c.player || c._knock || c._netId && c._netOwner ||
          c.police || c._emg || c._military || c.npcWanted || c._gigKind || c.pullover || c._panicT > 0 ||
          c.roadRageT > 0 || !c.pos || (asked.get(c) || 0) > now && !invite) continue;
      const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z;
      if (dx*dx + dz*dz > 26*26 || Math.abs(c.v - car.v) > 11) continue;
      const q = C.streetCourse.plan(car, c);
      if (!q || !C.cityDriverWindowAvailable(c,car)) continue;
      const aggr = c.driver.aggr ?? .3;
      // One roll per encounter, so waiting next to the same cautious
      // motorist doesn't make them inevitably want to race.
      if (!invite && Math.random() > .22 + .68*aggr + interest) { asked.set(c, now+35); continue; }
      const n = (q.aligned ? 10 : 0) + 3*aggr - .15*Math.hypot(dx,dz) - .2*Math.abs(c.v-car.v);
      if (n > score) { best = q; score = n; }
    }
    if (!best || !C.streetCourse.start(best)) return;
    asked.set(best.rival, now + 125);
    run = { q:best, phase:"approach", time:0, world:C.cityWorldEnsure(), arena:C.city.arena };
    invite = 0;
  }
  function update(dt) {
    if (g.mode !== "city") { if (run || off) reset(); return; }
    const s = run;
    if (s && (s.world !== g.cityWorld || s.arena !== C.city.arena || C.net?.noSim?.())) return reset();
    if (s && s.ticket && (C.player.dead || s.q.player.dead)) return end(s,"loss");
    if (g.state !== "playing") return;
    if (off && (off -= dt) <= 0) { off = 0; if (C.raceHud.on() === "street") C.raceHud.stop(); }
    const car = C.player?._vehicle;
    if (!s) {
      pause = Math.max(0, pause - dt);
      if (!car || !C.player.driving) { invite = 0; horn = false; return; }
      const h = !!C.keys?.h;
      if (h && !horn) { invite = 3; scan = 0; }
      horn = h;
      invite = Math.max(0, invite-dt);
      if ((scan -= dt) > 0 || pause > 0 && !invite || C.net?.noSim?.()) return;
      scan = .35;
      look(car);
      return;
    }
    const q = s.q;
    if (!atWheel(q.player)) return end(s, "loss");
    if (!s.ticket && (!free() || q.rival.dead || s.ped && !valid(s))) return end(s);
    s.time += dt;
    if (s.phase === "count" && s.time >= 3) {
      s.phase = "run"; s.time = 0;
      C.sfx?.("horn", {dist:4});
    }
    C.streetCourse.step(q, dt, s.phase === "run");
    if (s.ticket) shown(s);
    if (q.winner) return end(s, q.winner === "player" ? "win" : q.winner === "rival" ? "loss" : "void");
    if (s.phase === "approach") {
      if (q.aligned) challenge(s);
      else if (s.time > 7) end(s);
    } else if (s.phase === "window" && s.time >= .75) offer(s);
    else if (asking() && s.time >= 7) end(s);
  }
  function course() { return run?.ticket ? run.q : null; }
  function speaker() { return run && (run.phase === "window" || asking()) ? run.q.rival : null; }
  C.streetRace = { reset, course, speaker, offer:asking, state:() => run, stats:() => g.cityWorld?.streetRaces };
  C.onUpdate(37.8, update);
  C.onAlways(37.8, function () {
    if (run && (g.mode !== "city" || C.player?.dead || run.q.player.dead)) update(0);
  });
})();
