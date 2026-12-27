/* ============================================================
   race/race_radio.js — TWO PEOPLE IN YOUR EAR.

   The SPOTTER stands on the roof of the stand and says what you cannot see
   from the seat: who is inside, who is coming, which side of the wreck is
   open. The CREW CHIEF has the numbers: fuel, tires, when to come in, what
   the officials want of you. They know when to shut up: one of them speaks at
   a time, whoever has the more urgent thing to say, and what is no longer
   true by the time the air is free is never said. race_audio.js has the
   voices.

   radio.attach({ S, O, me, hud, name(e), rival(e) })
   radio.on(kind, data)    race_officials.js's events
   radio.tick(dt)          in the race
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};

  const A = R.radio = {}; let H = null, T = {}, Q = [], now = null, air = 0, clock = 0, think = 0, side = null, used = {};
  const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const word = (n) => NUM[n] || String(n), ord = (n) => (["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"][n] || word(n) + "th");
  // never the same words twice running
  function pick(key, list) { let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === used[key]) i = (i + 1) % list.length; used[key] = i; return list[i]; }
  const WHEEL = ["left front", "right front", "left rear", "right rear"];
  A.attach = function (h) { H = h; A.reset(); };
  A.reset = function () { Q.length = 0; now = null; air = 0; clock = 0; think = 0; used = {}; side = { in: 0, out: 0, was: "", at: -9 }; T = { gap: 0, fuel: 99, told: {}, comeT: {}, wreck: -99, ask: 0, laps: 99, nose: false, tire: 0 }; if (H && H.hud && H.hud.radio) H.hud.radio(null); };
  /* say(who, key, lines, o): o.p urgency (3 now, 2 soon, 1 if it is quiet), o.life
     seconds it stays true, o.gone() true once it no longer is, o.gap seconds
     before the same key may be said again, o.shout */
  A.say = function (who, key, lines, o) {
    if (!H) return; o = o || {}; if (T.told[key] != null && clock - T.told[key] < (o.gap || 6)) return; T.told[key] = clock;
    const p = o.p || 1; if (p < 3 && Q.length > 2) return; Q.push({ who, text: Array.isArray(lines) ? pick(key, lines) : lines, p, die: clock + (o.life || 4), gone: o.gone, shout: !!o.shout }); Q.sort((a, b) => b.p - a.p);
    if (p >= 3 && now && now.p < 3) air = Math.min(air, 0.12);
  };
  function speak(dt) {
    air -= dt; if (air > 0) return; if (now) { now = null; if (H.hud.radio) H.hud.radio(null); air = 0.22; return; }
    while (Q.length) {
      const q = Q.shift(); if (clock > q.die || q.gone && q.gone()) continue;
      now = q; const secs = Math.max(1.1, 0.55 + q.text.length * 0.052); if (R.audio) R.audio.babble(q.text, q.who === "spotter" ? 138 : 104, secs, q.shout); if (H.hud.radio) H.hud.radio(q.who, q.text, q.p >= 3); air = secs + 0.35; return;
    }
  }
  const last = (e) => H.name(e), car = (e) => "the " + e.number;

  A.tick = function (dt) {
    if (!H) return; clock += dt; speak(dt); if ((think -= dt) > 0) return; think = 0.12;
    const SES = H.S, O = H.O, me = H.me, core = R.core; if (!me || !me.car || SES.phase !== "race" || me.finishT || me.driver) return;
    const c = me.car, D = core.DIMS, n = me.pit || {}, race = O ? O.state === "green" : !SES.caution, onTrack = c.u > D.APRON_IN, left = SES.laps - Math.max(0, c.lap);
    // ---- the spotter: who is beside you, who is about to be
    if (onTrack && Math.abs(c.speed) > 18) {
      let i = 0, o = 0, come = null, ct = 9;
      for (const e of SES.entries) {
        if (e === me || e.gone || e.out) continue; const x = e.car, d = core.ds(c.s, x.s), du = x.u - c.u; if (x.u < D.APRON_IN) continue;
        if (Math.abs(d) < 4.7 && Math.abs(du) < 4.6) { if (du < 0) i++; else o++; }
        else if (d < -5 && d > -26) { const cl = x.speed - c.speed, t = (-d - 4.7) / Math.max(0.5, cl); if (cl > 2.4 && Math.abs(du) > 1.1 && t < ct) { ct = t; come = e; } }
      }
      const is = i && o ? "mid" : i ? "in" : o ? "out" : "";
      if (is !== side.was) {
        const was = side.was; side.was = is; side.at = clock; const still = () => side.was !== is;
        if (is === "mid") A.say("spotter", "mid", ["Three wide! You're the middle.", "Both sides! Hold it straight.", "Middle of three, middle of three."], { p: 3, life: 0.6, gap: 3, gone: still, shout: true });
        else if (is === "in") A.say("spotter", "in", was === "mid" ? ["Clear high. Still inside."] : ["Inside.", "Car inside.", "Looking low, he's there."], { p: 3, life: 0.5, gap: 1.6, gone: still });
        else if (is === "out") A.say("spotter", "out", was === "mid" ? ["Clear low. Still outside."] : ["Outside.", "Car outside.", "He's at your door, high."], { p: 3, life: 0.5, gap: 1.6, gone: still });
        else if (was) A.say("spotter", "clear", ["Clear.", "All clear.", "Clear all round.", "You're clear."], { p: 3, life: 0.6, gap: 1.2, gone: still });
      } else if (is && clock - side.at > 4.5) { side.at = clock; A.say("spotter", "still", is === "in" ? ["Still inside.", "Still there, low."] : is === "out" ? ["Still outside.", "Still up there."] : ["Still three wide."], { p: 2, life: 0.8, gap: 4 }); }
      if (race && come && !is && ct < 1.6) { const hi = come.car.u > c.u, mad = H.rival && H.rival(come); A.say("spotter", "come" + come.i, mad ? [come.number + " coming " + (hi ? "high" : "low") + ", and he owes you one.", "Watch the " + come.number + ". He remembers."] : [come.number + " coming, " + (hi ? "high." : "low."), "Run on you " + (hi ? "outside" : "inside") + ", " + car(come) + ".", "Here's " + car(come) + ", " + (hi ? "top side." : "bottom.")], { p: 2, life: 1, gap: 14, gone: () => side.was !== "" }); }
    }
    // something across the road up ahead
    if (O && O.wrecks.length && clock - T.wreck > 5) {
      let w = null, wd = 420; for (const x of O.wrecks) { if (x.e === me) continue; const d = core.ds(c.s, x.s); if (d > 25 && d < wd && x.u > D.APRON_IN) { wd = d; w = x; } }
      if (w && c.speed > 22) { T.wreck = clock; const low = w.u > 0.5, at = core.wrapS(w.s) / D.L, where = at < 0.06 || at > 0.94 ? "front stretch" : at < 0.25 ? "turn one" : at < 0.44 ? "turn two" : at < 0.56 ? "back stretch" : at < 0.75 ? "turn three" : "turn four"; A.say("spotter", "wreck", [(wd > 200 ? "Wreck, " + where + "! " : "Right in front! ") + (low ? "Go low, go low!" : "Go high, stay high!"), "Trouble, " + where + ". " + (low ? "Bottom's open." : "Top's open.")], { p: 3, life: 1.2, gap: 5, shout: true }); }
    }
    // ---- the crew chief
    if (!O || !c.fuelLaps) return; const f = c.fuelLaps(), wear = O.worst(me), lap = c.lap, W = c.tires, M = c.motor;
    if (n.mode === "box" || n.lane) return;
    if (n.loose >= 0 && n.looseT > 1.2) A.say("chief", "loose", "That " + WHEEL[n.loose] + " isn't tight! Bring it back in.", { p: 3, life: 3, gap: 16, shout: true });
    if (n.lost >= 0) A.say("chief", "lost", ["We lost the " + WHEEL[n.lost] + ". Keep it slow, get it to me."], { p: 3, life: 3, gap: 20 });
    if (c.out && !me.out) { A.say("chief", "end" + c.out, c.out === "engine" ? ["She's let go! Get it down off the track.", "That's the motor. Clutch in, get it low."] : c.out === "fuel" ? ["She's dry. Clutch in, roll it home if it'll roll."] : ["Something's broke. Get it off the track if it'll go."], { p: 3, life: 4, gap: 60 }); return; }
    for (let i = 0; i < 4; i++) if (n.lost < 0 && (W[i].flat || W[i].leak > 0 && W[i].cold < 27)) { A.say("chief", W[i].flat ? "flat" : "leak", W[i].flat ? ["The " + WHEEL[i] + "'s flat! Get on the apron, bring it round slow."] : ["You've got a " + WHEEL[i] + " going down. Come in before it blows.", "Losing air, " + WHEEL[i] + ". Box now."], { p: 3, life: 3, gap: 18 }); return; }
    if (M.water > 122) A.say("chief", "water", ["Water's hot. Get out of his air, pull out a lane.", "She's cooking. You need clean air on that nose."], { p: 2, life: 4, gap: 26 });
    if (race && n.pen !== "through") {
      if (f < 0.9 && f < left) A.say("chief", "dry", ["It's going to run out. This time by, now!", "You're on fumes. Pit, pit, pit."], { p: 3, life: 3, gap: 13, shout: true });
      else if (f < 2.4 && f < left) A.say("chief", "pit", ["Box this lap. Four and fuel.", "Come to me this time. Down in four.", "We need you in. Fuel."], { p: 2, life: 4, gap: 17 });
      else if (f < 5.2 && f < left - 0.3 && T.fuel >= 5.2) A.say("chief", "fuel5", ["Fuel for " + word(Math.floor(f)) + ". " + (left - f > 2 ? "We'll stop once more." : "We're a bit short, back it off in the draft."), "About " + word(Math.floor(f)) + " laps in the tank."], { p: 1, life: 6, gap: 40 });
      else if (left < 9 && f > left + 0.6 && !T.told.good && me.pit.stops) A.say("chief", "good", ["Fuel's good to the end. Go get them.", "You can run it wide open. Fuel's fine."], { p: 1, life: 6, gap: 999 });
      if (wear > 0.55 && T.tire < 1) { T.tire = 1; A.say("chief", "tire", ["Tires are going away. Be easy on the right front.", "You'll start to slide. Save the rears off the corner."], { p: 1, life: 5, gap: 60 }); } else if (wear < 0.2) T.tire = 0;
      if (c.damage.front > 0.3 && !T.nose) { T.nose = true; A.say("chief", "nose", ["Nose is pushed in, you'll lose some air. We'll pull it out when you stop.", "That fender's hurt. We'll fix it when we can."], { p: 1, life: 6, gap: 60 }); }
      // once a lap down the straight, if nobody is near enough to talk about
      const s = core.wrapS(c.s); if (lap !== T.gap && lap > 0 && s > D.L * 0.44 && s < D.L * 0.56 && !side.was) {
        T.gap = lap; const st = SES.standings(), up = st[me.place - 2], dn = st[me.place], gu = up ? SES.interval(me, up) : null, gd = dn ? SES.interval(me, dn) : null, was = T.up === (up && up.i) ? T.upG : null; T.up = up && up.i; T.upG = gu;
        if (left === 3 || left === 2) A.say("chief", "togo" + left, [word(left).replace(/^./, (x) => x.toUpperCase()) + " to go." + (me.place === 1 ? gd != null && gd < 1.2 ? " " + last(dn) + "'s right there." : " Bring it home." : gu != null && gu < 1.2 ? " " + last(up) + " is yours." : "")], { p: 2, life: 4, gap: 99 });
        else if (gu != null && gu < 6 && was != null && was - gu > 0.12) A.say("chief", "gain", ["You're faster than " + last(up) + ". " + tenths(was - gu) + " that lap.", tenths(gu) + " to " + last(up) + ". You're reeling him in."], { p: 1, life: 4, gap: 26 });
        else if (gd != null && gd < 1.4 && me.place < SES.field) A.say("chief", "behind", [last(dn) + "'s " + tenths(gd).toLowerCase() + " back. Hit your marks.", tenths(gd) + " to " + last(dn) + " behind. Don't leave him the bottom."], { p: 1, life: 4, gap: 30 });
        else if (gu != null && gu < 8 && Math.random() < 0.5) A.say("chief", "ahead", [tenths(gu) + " to " + last(up) + "."], { p: 1, life: 4, gap: 45 });
      }
    }
    T.fuel = f;
  };
  function tenths(g) { const t = Math.round(g * 10); return t < 1 ? "Nothing" : t === 1 ? "A tenth" : t < 10 ? word(t).replace(/^./, (x) => x.toUpperCase()) + " tenths" : (Math.round(g * 2) / 2 % 1 ? word(Math.floor(g)).replace(/^./, (x) => x.toUpperCase()) + " and a half seconds" : word(Math.round(g)).replace(/^./, (x) => x.toUpperCase()) + (Math.round(g) === 1 ? " second" : " seconds")); }

  // ---- what race control does
  A.on = function (kind, d) {
    if (!H) return; const me = H.me, O = H.O, mine = d && d.e === me, n = me && me.pit, SES = H.S; if (!me || me.finishT && kind !== "home" || me.driver && kind !== "home") return; const c = me.car, left = SES.laps - Math.max(0, c.lap);
    if (kind === "yellow") A.say("spotter", "yellow", ["Yellow, yellow! Back it down.", "Caution's out. Slow, slow."], { p: 3, life: 1.5, gap: 5, shout: true });
    else if (kind === "pace") {
      // is it worth coming in? he has done the sum
      const f = c.fuelLaps(), need = left + 1, w = O.worst(me), lost = O.flat(me) >= 0 || n.loose >= 0; if (me.out || left < 2) return;
      if (lost || f < need && c.fuel < c.fuelCap * 0.9 || w > 0.42 || c.needs().body > 0.45 || c.damage.front > 0.35) A.say("chief", "come", f < need ? ["Pits are open. Come get fuel and four.", "Come in now, this one's free. Four and fuel."] : ["Pits are open. Let's put four on it.", "Come see me. We'll fix it while they're slow."], { p: 2, life: 9, gap: 30 });
      else A.say("chief", "stay", ["Stay out. We've got the track position.", "You're good, stay out. Let them come in."], { p: 2, life: 8, gap: 30 });
    } else if (kind === "pitting" && !mine) { if (O.state === "green" && d.e.place === 1 && d.why !== "through") A.say("spotter", "lead", ["Leader's coming in.", last(d.e) + "'s in the pits. That's the lead car."], { p: 1, life: 4, gap: 20 }); }
    else if (kind === "pitroad" && mine) { if (n.pen === "through" && !n.why) return; if (n.pen !== "through") A.say("chief", "box", [me.pit.stops ? "Look for your number." : "Look for number " + me.number + " on the pole. Brake there and stop.", "Your number, " + me.number + ". Easy in."], { p: 2, life: 3, gap: 8 }); }
    else if (kind === "mend" && mine) A.say("chief", "mend", d.how === "bar" ? ["Wheel's hanging. Sit still, this one takes a while."] : d.how === "tape" ? ["Taping that bumper up. Wait for me."] : ["Tearing that bumper off, you don't need it."], { p: 2, life: 2, gap: 6 });
    else if (kind === "ready" && mine) A.say("chief", "go", ["Go, go, go!", "Down! Go! Go!"], { p: 3, life: 0.8, gap: 3, shout: true });
    else if (kind === "away" && mine) { if (d.loose >= 0) return; A.say("chief", "away", d.none ? "Fuel only. Hold the speed." : [d.t < 9 ? "Good stop. Watch your speed." : "That was slow, that's on us. Watch your speed.", d.t < 9 ? "Nice stop, " + d.t.toFixed(1) + ". Hold it at pit speed." : "We'll get it back. Hold it at pit speed."], { p: 2, life: 2, gap: 5 }); }
    else if (kind === "penalty" && mine) A.say("chief", "pen", d.why === "speed" ? "They got us speeding. Come back down pit road and don't stop." : "Pits were closed. Drive through, don't stop.", { p: 3, life: 6, gap: 10 });
    else if (kind === "served" && mine) A.say("chief", "served", ["That's it served. Head down, go."], { p: 2, life: 4, gap: 10 });
    else if (kind === "lapped" && mine) A.say("chief", "lapped", ["You didn't come in. They took a lap off us."], { p: 3, life: 5, gap: 10 });
    else if (kind === "wave" && mine) A.say("spotter", "wave", ["Wave around. Go past the pace car and come round to the back.", "They're waving you by. Go round, catch the tail."], { p: 3, life: 5, gap: 15 });
    else if (kind === "one") { const k = O.rows.indexOf(me); if (k >= 0) A.say("spotter", "one", (k >> 1 ? ord((k >> 1) + 1) + " row, " : "Front row, ") + (k & 1 ? "outside" : "inside") + ". Green next time." + (k === 0 ? " It's your restart, go between the lines." : ""), { p: 2, life: 8, gap: 15 }); }
    else if (kind === "green") A.say("spotter", "green", ["Green, green, green!", "Green! Go!"], { p: 3, life: 0.8, gap: 5, shout: true });
    else if (kind === "helmet" && mine) A.say("spotter", "helmet", ["He just threw his helmet at you!", "That was his helmet. He's not happy with you."], { p: 2, life: 4, gap: 30 });
    else if (kind === "out" && mine) A.say("chief", "outme", ["That's it, it's done. You all right in there?", "She's finished. Sit tight, they're coming to you."], { p: 3, life: 6, gap: 60 });
    else if (kind === "home") { Q.length = 0; const p = d.place; A.say("chief", "home", p === 1 ? ["You won it! You won the thing!", "That's the race! That's how you do it!"] : p < 4 ? [ord(p) + "! That's a good night's work.", ord(p) + ". I'll take that. Good job."] : p < 7 ? [ord(p) + ". We'll get them next time."] : ["We'll take it home and fix it.", "Not our night. Bring it in."], { p: 3, life: 5, gap: 60, shout: p === 1 }); }
  };
})();
