"use strict";
/* src/battle/scoring.js — NPC War: BANNER / END + THE CALL.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

/* ============================================================ BANNER / END
   The banner is the bench's alone now: "MAX 480 MEN" is a measurement
   whose whole point is the sentence. A war says what happened with the
   camera (the director goes wide over a rout, lands on the last man) and
   the sound (a falling horn when a line gives way), not with captions. */
let bannerT = 0;
function banner(big, small) {
  el("banner").innerHTML = big + (small ? "<small>" + small + "</small>" : "");
  el("banner").classList.add("on");
  bannerT = 3.4;
}
/* ============================================================ THE CALL
   A WAR YOU WATCH NEEDS SOMETHING RIDING ON IT. The question machine was
   always "who wins?" — so the page asks it. You call a side before START
   (the war room) or for the next round (the result card); the result card
   answers it, and a streak remembers how good your eye is across rounds.
   LOSER +50% is the other half of the loop: it hands the beaten side half
   again and runs it back, which is how "how many men DOES it take to beat a
   gorilla" gets answered in five rounds instead of argued about. */
// what a side is called on screen: "40 GORILLAS", "KINGDOM OF KESH" (teams.js)
function sideName(team) { return TEAMS[team].name; }
const STREAK_KEY = "cbz-npcwar-streak";
function readStreak() {
  try { return Object.assign({ streak: 0, best: 0, calls: 0, right: 0 }, JSON.parse(localStorage.getItem(STREAK_KEY) || "{}")); }
  catch (e) { return { streak: 0, best: 0, calls: 0, right: 0 }; }
}

let SERIES_AFTER = null;        // the series once this round is scored (endWar)
function warURL(o) {
  const p = new URLSearchParams();
  p.set("map", SET.map);
  p.set("red", o.red != null ? o.red : SET.redN); p.set("blue", o.blue != null ? o.blue : SET.blueN);
  p.set("ru", o.ru || SET.redU); p.set("bu", o.bu || SET.blueU); p.set("rw", SET.redW); p.set("bw", SET.blueW);
  p.set("rt", SET.redT); p.set("bt", SET.blueT); p.set("rs", SET.redS); p.set("bs", SET.blueS);
  p.set("af", SET.nationA); p.set("bf", SET.nationB);
  // the series rides along: the next round of a best-of-N is this URL with
  // the score so far (a fresh page is the clean field, see core/series.js)
  if (o.series && o.series.bo > 1) { p.set("bo", o.series.bo); p.set("sa", o.series.a); p.set("sb", o.series.b); }
  else if (SET.bo > 1) p.set("bo", SET.bo);
  p.set("auto", "1");
  p.set("play", "1");                    // a person pressed REMATCH: not a tool's run (settings.js PROBE)
  return location.pathname + "?" + p.toString();
}
/* MOMENTUM, SHOWN. The man layer calls this when the war turns: an army
   breaks and runs, or is down to its last man. The director answers with
   the lens and the horn; nothing is captioned. Rallies and kill streaks
   are visible in the fight itself and need no hook here. */
function warEvent(kind, d) {
  d = d || {};
  const team = d.team;
  if (!team || !TEAMS[team]) return;
  if (kind === "rout") {
    // the director goes wide over the run: the broken line and the pursuit
    // behind it is the picture of the moment the war was decided
    const c = teamCOM[team];
    if (c && cam.mode === "auto" && MAP) {
      cam.shot = "general"; cam.followM = null;
      cam.anchor = { x: c.x, z: c.z };
      cam.craneSpin = 0.02; cam.cutAt = simT + 7; cam.snap = true; cam.ease = 0.06;
      frameDirector(0);
    }
    // a falling horn: the sound of a line giving way
    if (CBZ.micro.sfx && CBZ.micro.sfx.tone) { try { CBZ.micro.sfx.tone(196, 0.9, { type: "sawtooth", slideTo: 110, gain: 0.08 }); } catch (e) {} }
  } else if (kind === "lastman") {
    let m = null;
    for (let i = 0; i < men.length; i++) if (men[i].id === d.id) { m = men[i]; break; }
    // the lens goes to him: this is the shot the whole war was building to
    if (m && !m.dead && cam.mode === "auto") {
      cam.shot = "hero"; cam.followM = m; cam.holdT = 0; cam.cutAt = simT + 12;
      cam.snap = true; cam.ease = 0.012;
    }
  }
}
/* WHAT IT COST: a flag a column, and how many of them are on their feet, hurt, taken, dead. The
   medics and the men with prisoners are still at it, so it is counted again while the card is up. */
let tollT = 0, tollKey = "";
function endToll(dt) {
  const t = el("endToll");
  if (!t || !MASS.on || bench || !(SIDES.red && SIDES.blue && SIDES.red.title && SIDES.blue.title) || (dt && (tollT -= dt) > 0)) return;
  tollT = 1;
  const O = MASS.toll(), a = O.red, b = O.blue, key = [a.up, a.hurt, a.held, a.dead, a.ran, b.up, b.hurt, b.held, b.dead, b.ran].join();
  if (key === tollKey) return;
  tollKey = key;
  const row = function (k, w) { return a[k] || b[k] ? "<b>" + a[k] + "</b><i>" + w + "</i><b>" + b[k] + "</b>" : ""; };
  t.innerHTML = "<span>" + flagImg("red") + "</span><i></i><span>" + flagImg("blue") + "</span>" + row("up", "Standing") + row("hurt", "Wounded") + row("held", "Captured") + row("ran", "Fled") + row("dead", "Dead");
}
function endWar(won) {
  over = true;
  winner = won;
  const h = el("endT");
  h.innerHTML = won ? flagImg(won) + " " + esc(sideWins(won)) : "NOBODY LEFT";
  h.className = won || "";
  const tl = el("tally"); if (tl) tl.classList.remove("on");
  /* THE SERIES. This round goes on the score; a draw is replayed. The card
     says the score, and once a side has the rounds it needs, the series. */
  SERIES_AFTER = CBZ.battleSeries.record(SERIES, won);
  const es = el("endSeries");
  if (es) {
    let t = CBZ.battleSeries.score(SERIES_AFTER, { a: sideName("red"), b: sideName("blue") });
    if (SERIES_AFTER.over && SERIES_AFTER.bo > 1) t += "     " + sideName(SERIES_AFTER.winner) + (sidePlural(SERIES_AFTER.winner) ? " TAKE" : " TAKES") + " THE SERIES";
    es.textContent = t;
  }
  tollKey = ""; endToll(0);
  el("endAgain").textContent = SERIES_AFTER.bo > 1 && !SERIES_AFTER.over ? "NEXT ROUND" : "REMATCH";
  const loserTeam = won === "red" ? "blue" : won === "blue" ? "red" : null;
  el("endLoser").style.display = loserTeam ? "" : "none";
  if (loserTeam) {
    const n = loserTeam === "red" ? SET.redN : SET.blueN;
    el("endLoser").textContent = "GIVE THE LOSER HALF AGAIN: " + n + " TO " + Math.max(n + 1, Math.ceil(n * 1.5));
  }
  // (somebody watching from one man's eyes sees what it looks like when it stops, before he is told who won)
  if (RIDE.on) rideLast();
  if (RIDE.on && !CURTAIN.on) setTimeout(function () { if (over) el("end").style.display = "grid"; }, 5000);
  else el("end").style.display = "grid";
  el("ctl").classList.add("idle");
}
CBZ.npcwar.onBoot(function () {
  // AGAIN used to be location.reload(), which on a war started from the menu
  // (no ?auto) dropped you straight back on the setup card. A rematch is the
  // same war, now, with your next call riding on it.
  el("endAgain").addEventListener("click", function () {
    // NEXT ROUND carries the score; a decided series (or a best of 1) is a
    // REMATCH: the same war from nothing
    const S = SERIES_AFTER && !SERIES_AFTER.over ? SERIES_AFTER : null;
    location.href = warURL({ series: S });
  });
  el("endLoser").addEventListener("click", function () {
    // a new head count is a new war: the series starts over
    // (a built force carries its own counts: every row of it grows by half)
    const more = function (u) {
      const R = CBZ.battleRoster.parse(u);
      return R.counted ? R.entries.map(function (e) { return e.id + "*" + Math.max(e.n + 1, Math.ceil(e.n * 1.5)); }).join(",") : u;
    };
    const o = {};
    if (winner === "red") { o.blue = Math.max(SET.blueN + 1, Math.ceil(SET.blueN * 1.5)); o.bu = more(SET.blueU); }
    else if (winner === "blue") { o.red = Math.max(SET.redN + 1, Math.ceil(SET.redN * 1.5)); o.ru = more(SET.redU); }
    location.href = warURL(o);
  });
  el("endMenu").addEventListener("click", function () {
    location.href = location.pathname;
  });
  el("endWatch").addEventListener("click", function () { el("end").style.display = "none"; });
});
