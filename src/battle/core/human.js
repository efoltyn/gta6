/* ============================================================
   battle/core/human.js — WHAT A MAN DOES IN A FIGHT BESIDES FIGHT.

   core/infantry.js knows how a rifleman sees, moves, shoots, is hit and
   breaks. Between "fine" and "down" it had nothing: a round through the
   thigh took a tenth off his running speed and left him bounding forward; a
   wounded man was packed and then lay there for the rest of the war; nobody
   ever gave up, froze, waved an arm or sat down when it was over. This file
   is that layer, on the same rows and the same clock. Each thing has a
   cause in the fight, costs the man (or his squad) the time it takes, and
   changes what happens next:

     WOUNDS     by where they are. A leg: he goes down, cannot rush, crawls
                or hobbles. An arm: he shoots worse, reloads slower, throws
                nothing. He ties it off himself when nobody is on him.
     CARE       the medic goes first and works faster. When the man is packed
                and it is quiet enough he is lifted and carried out to where
                the wounded are being gathered; under fire he is put down.
     FREEZING   a man pinned past what he can stand puts his face in the dirt
                and stays there. His squad leader has to go and get him.
     GIVING UP  a man cornered by more than he can fight, hurt, out of rounds
                or alone, puts his hands up. One covers him, one searches
                him, one walks him back. If his guard is shot he runs for it.
     ROUNDS     a man on his last magazine goes and gets some: off a mate, or
                off the dead. A rifle stops now and then and he clears it.
     THE HAND   the leader shows with his arm what the squad is about to do.
     AFTER      when there is nobody left to fight: bodies are looked at, men
                are counted, a man sits down, drinks, or just looks.

   No dice decide any of it: how much a man can take is his own
   (trait(r, ..)), his training's (DOCTRINE) and what has happened to him.

   PAGE-FREE, like infantry.js: it runs in node, and a battle with no rigs is
   the same battle. A host that does not load this file has infantry.js as it
   was (Gang City's soldiers have their own rules about all of this).

   CBZ.battleHuman.attach(K) -> HU, called once by battleInfantry.create with
   the pieces of its closure this needs. What a man is doing is four columns
   the page draws from (battle/acting.js): act (ACT below), actT when he
   began, actO the other man's row, actV which kind of it.
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const CBZ = W.CBZ || (W.CBZ = {});
  const ACT = { none: 0, tq: 1, frozen: 2, rouse: 3, lift: 4, carry: 5, set: 6, carried: 7, yield: 8, kneel: 9, marched: 10, seated: 11,
    cover: 12, search: 13, guard: 14, sign: 15, jam: 16, take: 17, give: 18, check: 19, rest: 20, drink: 21, stare: 22, count: 23, prop: 24, walk: 25, sweep: 26, feed: 27 };
  // what an arm says (actV of ACT.sign)
  const SIGN = { go: 1, down: 2, left: 3, right: 4, back: 5, there: 6 };
  // his hands are not on his rifle
  const BUSY = new Uint8Array(32);
  ["tq", "frozen", "rouse", "lift", "carry", "set", "carried", "yield", "kneel", "marched", "seated", "search", "sign", "jam", "take", "give", "check", "rest", "drink", "stare", "count", "prop", "walk", "feed"].forEach(function (k) { BUSY[ACT[k]] = 1; });

  function attach(K) {
    const I = K.I, S = K.S, SQ = K.SQ, POST = K.POST, MOVE = K.MOVE, LIFE = K.LIFE, TASK = K.TASK, SPOT = K.SPOT, EXT = K.EXT, EV = K.EV;
    const trait = K.trait, ev = K.ev, alive = K.alive, fighting = K.fighting, D_ = K.D, T_ = K.T, setPost = K.setPost, leaveSpot = K.leaveSpot, disc = K.disc, sideMid = K.sideMid;
    const F = Float32Array, U8 = Uint8Array, I32 = Int32Array;
    S.col("act", U8); S.col("actT", F); S.col("actE", F); S.col("actO", I32, -1); S.col("actV", U8);
    S.col("legW", F); S.col("armW", F); S.col("tied", U8); S.col("frz", F); S.col("jamN", I32); S.col("askT", F); S.col("fedT", F, -99); S.col("belts", U8);
    let G = K.G(), H = null;
    function bind() { G = K.G(); const c = S.cols; H = { act: c.act, t: c.actT, e: c.actE, o: c.actO, v: c.actV, leg: c.legW, arm: c.armW, tied: c.tied, frz: c.frz, jam: c.jamN, ask: c.askT, fed: c.fedT, belts: c.belts }; }
    bind();
    const HU = { ACT: ACT, SIGN: SIGN, bind: bind };
    const led = I.led;
    function tally(k) { led[k] = (led[k] || 0) + 1; }
    const D2 = function (a, b) { const dx = G.x[a] - G.x[b], dz = G.z[a] - G.z[b]; return Math.sqrt(dx * dx + dz * dz); };

    /* ------------------------------------------------------------ beginning and ending an act */
    // the pair walks as one: the bearer, and the man over his shoulders (stepped below)
    const PAIR = [];
    function begin(r, a, o, secs, v) { H.act[r] = a; H.t[r] = I.simT; H.e[r] = secs > 0 ? I.simT + secs : 0; H.o[r] = o == null ? -1 : o; H.v[r] = v | 0; }
    function end(r) { H.act[r] = 0; H.o[r] = -1; H.e[r] = 0; H.v[r] = 0; }
    // whatever he was in the middle of, he is not any more (hit, killed, taken over by the host)
    HU.drop = function (r) {
      const a = H.act[r], o = H.o[r];
      if (!a) return;
      if ((a === ACT.lift || a === ACT.carry || a === ACT.set) && o >= 0) putDown(r, o);
      if (a === ACT.carried && o >= 0) { G.aidOn[o] = -1; end(o); }
      if (a === ACT.give && o >= 0 && H.act[o] === ACT.take) end(o);
      end(r);
    };
    HU.fresh = function (r) {
      H.act[r] = 0; H.t[r] = 0; H.e[r] = 0; H.o[r] = -1; H.v[r] = 0; H.leg[r] = 0; H.arm[r] = 0; H.tied[r] = 0; H.frz[r] = 0; H.ask[r] = 0; H.fed[r] = -99; H.belts[r] = 3;
      const t = I.types[G.typ[r]];
      H.jam[r] = t && t.armed ? stoppageAfter(r, 0) : 0;
    };
    function stopHere(r) { G.mv[r] = MOVE.hold; G.gx[r] = G.x[r]; G.gz[r] = G.z[r]; }
    // he goes there: at a run, or on his belly with rounds coming past. True when he is there
    function go(r, x, z, near, slow) {
      const d = Math.hypot(x - G.x[r], z - G.z[r]);
      if (d <= near) { stopHere(r); return true; }
      leaveSpot(r);
      G.gx[r] = x; G.gz[r] = z;
      const hot = I.simT - G.crackT[r] < 2.5;
      if (H.leg[r] > 0.6 || (hot && d < 8)) { if (G.post[r] === POST.stand && G.postT[r] <= 0) setPost(r, hot ? POST.prone : POST.kneel, true); G.mv[r] = MOVE.crawl; }
      else {
        if (G.post[r] !== POST.stand) { if (G.postT[r] <= 0) setPost(r, POST.stand, true); G.mv[r] = MOVE.hold; return false; }
        G.mv[r] = slow ? MOVE.walk : hot || d > 14 || I.simT - G.contactT[r] < 12 ? MOVE.run : MOVE.walk;
      }
      return false;
    }
    function low(r) { return I.simT - G.crackT[r] < 5 || G.supp[r] > D_(r).pinAt * 0.4; }
    function isLead(r) { const q = G.sqd[r]; return q >= 0 && SQ.lead[q] === r; }

    /* ------------------------------------------------------------ WOUNDS, BY WHERE THEY ARE
       hz is ballistics' zone (infantry.js HITZ): 4 5 the arms, 6 7 the legs.
       take: the share of him the round took. A graze (4%) is a graze; a
       round through the thigh muscle (10-25%) has him on the ground and
       hobbling; a broken thigh bone (40%) means he does not stand again. */
    HU.wound = function (b, take, hz) {
      if (G.anc[b] || G.ext[b]) return;
      const s = Math.min(1, take * 2.6);
      if (hz === 6 || hz === 7) {
        H.leg[b] = Math.min(1, H.leg[b] + s);
        if (s > 0.12 && !G.down[b] && alive(b)) {
          tally("legHits");
          // it goes from under him: he is on the ground wherever he was going
          leaveSpot(b); if (G.vlt[b] <= 0) stopHere(b);
          setPost(b, POST.prone, true);
        }
      } else if (hz === 4 || hz === 5) { H.arm[b] = Math.min(1, H.arm[b] + s); if (s > 0.12) tally("armHits"); }
      if (take > 0.03) H.tied[b] = 0;
      // (a jolt like that takes his mind off whatever he was doing, except the man he is under or giving up to)
      const a = H.act[b];
      if (a && a !== ACT.yield && a !== ACT.kneel && a !== ACT.marched && a !== ACT.seated && a !== ACT.frozen && a !== ACT.carried) HU.drop(b);
    };
    /* Where a fragment takes a man: by how much of each part he shows it. Flat
       on the ground it is his legs and his side; standing, anywhere. (All of
       them used to be written down as the chest.) */
    HU.frag = function (b) {
      const u = trait(b, 0xF6A + ((G.cap[b] * 997) | 0)), p = G.post[b];
      if (p === POST.prone) return u < 0.14 ? 1 : u < 0.4 ? 2 : u < 0.55 ? 4 : u < 0.7 ? 5 : u < 0.85 ? 6 : 7;
      return u < 0.08 ? 1 : u < 0.32 ? 2 : u < 0.44 ? 3 : u < 0.54 ? 4 : u < 0.64 ? 5 : u < 0.82 ? 6 : 7;
    };
    // down, but on his feet (walking himself out): infantry.js does not crawl him
    HU.afoot = function (r) { return H.act[r] === ACT.walk; };
    // what his legs will do for him, m/s (a tourniquet stops the blood, not the hole)
    HU.lame = function (r) { return H.leg[r] > 0.3; };
    HU.pace = function (r, m, sp) {
      const a = H.act[r];
      if (a === ACT.carry) return Math.min(sp, 1.15);
      if (G.down[r] === 2 || a === ACT.guard) return Math.min(sp, 1.15);
      if (a === ACT.walk) return 0.85;
      const w = H.leg[r];
      if (w <= 0.05 || m === MOVE.crawl) return w > 0.6 ? sp * 0.75 : sp;
      return Math.min(sp, w > 0.6 ? 0.7 : 4.4 - 5.2 * w);
    };
    // the aim: one hand short of a hold
    HU.shake = function (r) { return (1 + H.arm[r] * 1.6 + H.leg[r] * 0.35) * (manned(r) ? 0.85 : 1); };       // (somebody beside him calls where they fall)
    HU.fumble = function (r) { return (1 + H.arm[r] * 1.1) * (manned(r) ? 0.55 : 1); };
    function manned(r) { return I.simT - H.fed[r] < 1.2; }
    HU.canThrow = function (r) { return H.arm[r] < 0.3; };
    // nobody works a rifle at two hundred metres with one arm; close in he does what he can
    HU.canAim = function (r, d) { return H.arm[r] < 0.75 || d < 45; };

    /* ------------------------------------------------------------ A STOPPAGE
       A rifle stops when it stops: every so many rounds, by how it has been
       kept (a militiaman's has not been cleaned since spring; US trials count
       thousands of rounds between stoppages for a clean carbine, dust cuts
       that by an order). The count is the rifle's own, not a roll a shot. */
    const MRBS = { civ: 260, thug: 320, pro: 900, elite: 1700, swat: 2400 };
    function stoppageAfter(r, n) { const t = T_(r), m = MRBS[t.trn] || 900; return Math.max(6, Math.round(-Math.log(1 - 0.995 * trait(r, 0x5A0 + n)) * m * (t.g.cls === "lmg" ? 2.2 : 1))); }
    HU.round = function (r) {
      if (H.act[r] || --H.jam[r] > 0) return false;
      const D = D_(r);
      H.jam[r] = stoppageAfter(r, 1 + (G.shots[r] | 0));
      begin(r, ACT.jam, -1, (1.5 + 3.2 * (1 - D.press)) * HU.fumble(r), trait(r, 0x5A1 + G.shots[r]) < 0.7 ? 1 : 2);     // (1: tap it, rack it. 2: the magazine comes out as well)
      if (H.v[r] === 2) H.e[r] += 2.2;
      G.burst[r] = 0; G.aimT[r] = 0;
      if (G.post[r] === POST.stand && G.postT[r] <= 0 && G.mv[r] === MOVE.hold) setPost(r, POST.kneel, true);
      tally("jams");
      return true;
    };
    // his hands are busy: he does not shoot (the trigger asks each step)
    HU.busy = function (r) {
      const a = H.act[r];
      if (!a) return false;
      if ((a === ACT.jam || a === ACT.sign) && I.simT >= H.e[r]) { end(r); return false; }
      return BUSY[a] === 1;
    };
    HU.act = function (r) { return H.act[r]; };

    /* ------------------------------------------------------------ THE DEAD, for whoever needs what they carried */
    const DEAD = new I32(512).fill(-1); let nDead = 0;
    HU.died = function (b) { HU.drop(b); if (!G.anc[b] && !G.ext[b]) { DEAD[nDead++ & 511] = b; H.tied[b] = 0; } };

    /* ------------------------------------------------------------ MAGAZINES
       On his last one, he looks round: a mate at hand who has plenty, or a man
       who will not be needing his. Same rifle, or it is no use to him. */
    function sourceOf(r, t) {
      let best = -1, bd = 14 * 14;
      const sd = G.side[r], T = G.typ[r], g0 = t.gunId;
      for (let k = Math.max(0, nDead - 512); k < nDead; k++) {
        const o = DEAD[k & 511];
        if (o < 0 || G.life[o] !== LIFE.dead || (G.typ[o] !== T && T_(o).gunId !== g0) || G.ammo[o] < t.magSize) continue;
        const dx = G.x[o] - G.x[r], dz = G.z[o] - G.z[r], d2 = (dx * dx + dz * dz) * (G.side[o] === sd ? 1 : 1.7);
        if (d2 < bd) { bd = d2; best = o; }
      }
      disc(G.x[r], G.z[r], 12, function (o) {
        if (o === r || G.side[o] !== sd || !alive(o) || G.ext[o] || G.anc[o] || T_(o).gunId !== g0) return;
        if (H.act[o] || G.ammo[o] < t.magSize * (G.down[o] ? 1 : 4)) return;
        const dx = G.x[o] - G.x[r], dz = G.z[o] - G.z[r], d2 = (dx * dx + dz * dz) * (G.down[o] ? 0.7 : 1);
        if (d2 < bd) { bd = d2; best = o; }
      });
      return best;
    }
    function takeStep(r, D) {
      const o = H.o[r], t = T_(r);
      if (o < 0 || G.ammo[o] < t.magSize || I.simT - H.t[r] > 16 || (G.life[o] !== LIFE.dead && !alive(o))) { end(r); return false; }
      if (H.e[r] <= 0) {
        // (an arm's length to the side of him, not on top of him)
        const dx = G.x[r] - G.x[o], dz = G.z[r] - G.z[o], d = Math.hypot(dx, dz) || 1;
        if (!go(r, G.x[o] + dx / d * 0.75, G.z[o] + dz / d * 0.75, 0.35)) return true;
        const mate = fighting(o);
        H.e[r] = I.simT + (mate ? 1.9 : 3.4) * HU.fumble(r); H.t[r] = I.simT; H.v[r] = mate ? 1 : 2;
        if (mate && !H.act[o] && G.reloadT[o] <= 0) begin(o, ACT.give, r, H.e[r] - I.simT);
      }
      stopHere(r);
      G.face[r] = Math.atan2(G.x[o] - G.x[r], G.z[o] - G.z[r]);
      if (G.postT[r] <= 0) { const p = low(r) ? POST.prone : POST.kneel; if (G.post[r] !== p && !(G.post[r] === POST.prone)) setPost(r, p, true); }
      if (I.simT < H.e[r]) return true;
      const n = Math.min(G.ammo[o], t.magSize * (H.v[r] === 1 ? 2 : 5));
      G.ammo[o] -= n; G.ammo[r] += n;
      if (H.act[o] === ACT.give) end(o);
      tally(H.v[r] === 1 ? "crossload" : "scavenged");
      end(r);
      void D;
      return false;
    }
    // (infantry.js cqb: the dry man whose mate is right beside him; the hands, for whoever is looking)
    HU.pass = function (r, m, secs) { if (!H.act[r]) begin(r, ACT.take, m, Math.min(3, secs), 3); if (fighting(m) && !H.act[m] && G.reloadT[m] <= 0) begin(m, ACT.give, r, 1.9); };

    /* ------------------------------------------------------------ THE MACHINE GUN HAS TWO MEN
       A gunner who has stopped and is firing gets the nearest rifleman of his
       squad down beside him, on the side the belt goes in. While he is there
       the gun is loaded in half the time, its stoppages cleared in half the
       time, and somebody is watching where the rounds go; and his three belts
       are the gun's. It costs the squad his rifle. When the gun moves he is a
       rifleman again; when the gunner is hit he takes the gun. */
    function isGun(r) { const g = T_(r).g; return !!g && g.cls === "lmg"; }
    function firing(o, secs) { return fighting(o) && isGun(o) && (!H.act[o] || H.act[o] === ACT.jam) && G.aidOn[o] < 0 && (G.mv[o] === MOVE.hold || G.mv[o] === MOVE.step) && (G.post[o] !== POST.stand || G.cvk[o]) && I.simT - Math.max(G.flashT[o], G.contactT[o] - 2) < secs; }
    function crew(sq) {
      let o = -1;
      for (let j = 0; j < 10 && o < 0; j++) { const r = SQ.mem[sq * 10 + j]; if (r >= 0 && firing(r, 5) && !manned(r)) { o = r; for (let k = 0; k < 10; k++) { const p = SQ.mem[sq * 10 + k]; if (p >= 0 && H.act[p] === ACT.feed && H.o[p] === r) o = -1; } } }
      if (o < 0) return;
      let best = -1, bd = 13;
      for (let j = 0; j < 10; j++) {
        const r = SQ.mem[sq * 10 + j];
        if (r < 0 || r === o || !fighting(r) || H.act[r] || SQ.lead[sq] === r || HU.isMedic(r) || isGun(r) || !T_(r).armed || T_(r).g.cls === "sniper" || G.aidOn[r] >= 0 || G.vlt[r] > 0) continue;
        if (G.mv[r] === MOVE.rush || G.mv[r] === MOVE.glide || H.arm[r] > 0.3 || H.leg[r] > 0.6 || G.supp[r] > D_(r).pinAt * 0.6 || (G.tgt[r] >= 0 && D2(r, G.tgt[r]) < 40)) continue;
        const d = D2(r, o) + (H.belts[r] ? 0 : 6);
        if (d < bd) { bd = d; best = r; }
      }
      if (best >= 0) { G.burst[best] = 0; G.aimT[best] = 0; begin(best, ACT.feed, o, 0); tally("crews"); }
    }
    function feedStep(r, D) {
      const o = H.o[r];
      if (o < 0 || G.supp[r] > D.pinAt * 1.3 || G.sqd[o] !== G.sqd[r]) { end(r); return false; }
      if (H.v[r] === 9) {                                    // (he is getting the gun out from under him)
        stopHere(r);
        if (I.simT < H.e[r]) return true;
        if (isGun(o) && !fighting(o)) {
          const ty = G.typ[r], mg = G.mag[r], am = G.ammo[r];
          G.typ[r] = G.typ[o]; G.mag[r] = G.mag[o]; G.ammo[r] = G.ammo[o] + H.belts[r] * T_(o).magSize; H.belts[r] = 0; H.jam[r] = stoppageAfter(r, 7);
          G.typ[o] = ty; G.mag[o] = mg; G.ammo[o] = am;
          ev(EV.gun, r, o, 0); tally("gunTaken");
        }
        end(r);
        return false;
      }
      if (!fighting(o)) {
        if (H.e[r] > 0 && isGun(o) && D2(r, o) < 2 && G.mag[o] + G.ammo[o] > 0) { H.v[r] = 9; H.t[r] = I.simT; H.e[r] = I.simT + 1.8 * HU.fumble(r); return true; }
        end(r); return false;
      }
      if (!firing(o, 14)) { end(r); return false; }
      const h = G.heading[o], lx = Math.cos(h), lz = -Math.sin(h);
      if (H.e[r] <= 0) {
        if (I.simT - H.t[r] > 12) { end(r); H.ask[r] = I.simT + 6; return false; }
        if (!go(r, G.x[o] + lx * 0.8 + Math.sin(h) * 0.05, G.z[o] + lz * 0.8 + Math.cos(h) * 0.05, 0.35)) return true;
        H.t[r] = I.simT; H.e[r] = I.simT + 600;
      }
      // (the gunner has shifted along: so does he)
      if (D2(r, o) > 1.6) { H.e[r] = 0; H.t[r] = I.simT; return true; }
      stopHere(r);
      G.face[r] = h - 0.35;
      const p = G.post[o] === POST.prone ? POST.prone : POST.kneel;
      if (G.post[r] !== p && G.postT[r] <= 0) setPost(r, p, true);
      H.fed[o] = I.simT;
      const t = T_(o);
      if (H.belts[r] && G.ammo[o] < t.magSize) { H.belts[r]--; G.ammo[o] += t.magSize; tally("belts"); }
      return true;
    }

    /* ------------------------------------------------------------ HIS OWN WOUND
       Tied off as soon as nobody is on him: a strap round the limb and the
       bar turned until it stops, or a dressing leaned on where a strap will
       not go. The bleeding is what kills men who were not killed. */
    function safe(r, D) { return G.supp[r] < D.pinAt * 0.75 && (I.simT - G.crackT[r] > 2.2 || (G.cvk[r] && !G.up[r]) || (G.post[r] === POST.prone && G.expo[r] <= 0)); }
    function tieOff(r, D, secs) {
      const hz = G.hz[r], limb = H.leg[r] >= H.arm[r] ? H.leg[r] > 0.1 ? (hz === 6 ? 6 : 7) : 0 : hz === 4 ? 4 : 5;
      begin(r, ACT.tq, -1, secs, limb || 2);
      leaveSpot(r); stopHere(r);
    }
    function tqStep(r, D) {
      stopHere(r);
      if (!G.down[r]) {
        // they are on him again: flat, and he starts over when it lets up
        if (G.supp[r] > D.pinAt * 1.2) { end(r); setPost(r, POST.prone, true); return false; }
        const p = I.simT - G.contactT[r] > 6 || H.v[r] === 4 || H.v[r] === 5 ? POST.kneel : POST.prone;
        if (G.post[r] === POST.stand && G.postT[r] <= 0) setPost(r, p, true);
      }
      if (I.simT < H.e[r]) return true;
      G.bleed[r] *= H.v[r] >= 4 ? 0.08 : 0.4;
      H.tied[r] = 1; tally("tied");
      end(r);
      return false;
    }

    /* ------------------------------------------------------------ FREEZING
       Everybody ducks; most come back up. What wears a man out is staying
       pinned: seconds of rounds landing round him, sooner for the green and
       for the one whose nerve is short, much later for the leader (he has
       something to do). Past it he is not in the fight: face down, hands over
       his head, until it has been quiet for a good while or somebody comes
       and gets him. */
    function nerve(r, D) { return (6 + 26 * trait(r, 0xC04)) * (0.4 + 1.2 * D.press) * (isLead(r) ? 2.6 : 1); }
    function wearing(r, D, dt) {
      const k = G.supp[r] / D.pinAt, z = H.frz[r];
      if (k > 1 && I.simT - G.crackT[r] < 2.5) H.frz[r] = z + dt * Math.min(2, k) * (0.8 + G.stress[r]);
      else if (z > 0) H.frz[r] = Math.max(0, z - dt * 0.4);
      else if (z < 0) H.frz[r] = Math.min(0, z + dt * 0.5);
      return H.frz[r] > nerve(r, D);
    }
    function frozenStep(r, D, dt) {
      stopHere(r);
      if (G.post[r] !== POST.prone && G.postT[r] <= 0) setPost(r, POST.prone, true);
      G.aimT[r] = 0;
      // (nobody near him any more: it leaves him by itself, slowly. An enemy at his elbow wakes anybody)
      const q = 1 - trait(r, 0xC04);
      if (I.simT - G.crackT[r] > 6 + 9 * q || (I.simT - H.t[r] > 16 + 24 * q && G.supp[r] < D.pinAt * 0.6) || (G.tgt[r] >= 0 && D2(r, G.tgt[r]) < 7)) { H.frz[r] = 0; end(r); tally("thawed"); return false; }
      void dt;
      return true;
    }
    /* THE LEADER GOES AND GETS HIM. He is not pinned himself, the man is near:
       over to him, low, a hand on his vest, his mouth at his ear. */
    function rouseStep(r) {
      const o = H.o[r];
      if (o < 0 || !fighting(o) || H.act[o] !== ACT.frozen || I.simT - H.t[r] > 15 || G.supp[r] > D_(r).pinAt * 1.6) { if (o >= 0 && H.act[o] === ACT.frozen && H.o[o] === r) H.o[o] = -1; end(r); return false; }
      if (H.e[r] <= 0) {
        // beside his shoulder, on the side he came from
        const h = G.heading[o], sx = Math.cos(h), sz = -Math.sin(h), s = (G.x[r] - G.x[o]) * sx + (G.z[r] - G.z[o]) * sz >= 0 ? 1 : -1;
        if (!go(r, G.x[o] + sx * s * 0.8 + Math.sin(h) * 0.25, G.z[o] + sz * s * 0.8 + Math.cos(h) * 0.25, 0.4)) return true;
        H.t[r] = I.simT; H.e[r] = I.simT + 2.6; H.o[o] = r;
        ev(EV.rouse, r, o, 0);
      }
      stopHere(r);
      G.face[r] = Math.atan2(G.x[o] - G.x[r], G.z[o] - G.z[r]);
      if (G.postT[r] <= 0 && G.post[r] === POST.stand) setPost(r, POST.kneel, true);
      if (I.simT < H.e[r]) return true;
      // he gets his head up: some of the fear has gone out of him, and he will not go under again at the next burst
      G.supp[o] *= 0.3; G.stress[o] *= 0.7; H.frz[o] = -6; end(o);
      G.contactT[o] = I.simT; setPost(o, POST.kneel);
      if (G.sqd[o] >= 0) G.bnd[o] = -9;                  // (his team has the bound: he goes with it after all)
      tally("roused");
      end(r);
      return false;
    }

    /* ------------------------------------------------------------ THE WOUNDED, CARRIED OUT
       Where they are being gathered: each side's own place, forty to seventy
       metres back from its nearest men, kept while it is still behind them. */
    const NEST = [{ x: NaN, z: NaN, n: 0 }, { x: NaN, z: NaN, n: 0 }], PEN = [{ x: NaN, z: NaN, n: 0 }, { x: NaN, z: NaN, n: 0 }];
    function backFrom(r, d, out) {
      const e = sideMid(G.side[r] ? 0 : 1), m = sideMid(G.side[r]);
      let tx = e.x, tz = e.z;
      if (I.simT - G.lkT[r] < 60) { tx = G.lkx[r]; tz = G.lkz[r]; }
      let dx = G.x[r] - tx, dz = G.z[r] - tz, l = Math.hypot(dx, dz);
      if (!(l > 4)) { dx = m.x - e.x; dz = m.z - e.z; l = Math.hypot(dx, dz) || 1; }
      out.x = G.x[r] + dx / l * d; out.z = G.z[r] + dz / l * d;
      if (I.lane) out.z = Math.max(I.lane.z0, Math.min(I.lane.z1, out.z));
      return out;
    }
    const _bk = { x: 0, z: 0 };
    // the place itself, moved when the fight has moved on (or come to it)
    function place(L, r, d) {
      const q = L[G.side[r] ? 1 : 0];
      backFrom(r, d, _bk);
      const far = Math.hypot(q.x - G.x[r], q.z - G.z[r]);
      if (!(q.x === q.x) || far > d * 2.4 || nearestFoe(r, q.x, q.z) < 25) { q.x = _bk.x; q.z = _bk.z; q.n = 0; }
      return q;
    }
    let _nf = 1e9, _nx = 0, _nz = 0, _ns = 0;
    function visitFoe(o) { if (G.side[o] === _ns || !fighting(o)) return; const dx = G.x[o] - _nx, dz = G.z[o] - _nz, d = dx * dx + dz * dz; if (d < _nf) _nf = d; }
    function nearestFoe(r, x, z) { _nf = 1e9; _nx = x; _nz = z; _ns = G.side[r]; disc(x, z, 26, visitFoe); return Math.sqrt(_nf); }
    function putDown(r, p) {
      const i = PAIR.indexOf(r); if (i >= 0) PAIR.splice(i, 1);
      if (G.aidOn[r] === p) G.aidOn[r] = -1;
      if (H.act[p] === ACT.carried) end(p);
      const h = G.heading[r];
      G.x[p] = G.x[r] + Math.sin(h) * 0.7; G.z[p] = G.z[r] + Math.cos(h) * 0.7; G.y[p] = K.hAt(G.x[p], G.z[p]);
      G.heading[p] = h + Math.PI / 2; G.face[p] = G.heading[p]; G.gx[p] = G.x[p]; G.gz[p] = G.z[p];
    }
    /* HE IS PACKED (infantry.js aidStep). Now he is got out of it, if he
       cannot walk, the squad can spare the man, and it is quiet enough to stand
       up: a man with another across his shoulders is the slowest thing on
       the field. */
    HU.treated = function (r, p) {
      H.tied[p] = 1;
      if (HU.isMedic(r) && G.cap[p] > 0) G.cap[p] = Math.min(0.49, G.cap[p] + 0.06);
      const sq = G.sqd[r];
      if (G.side[p] !== G.side[r] || !G.down[p] || sq < 0 || H.leg[r] > 0.2 || H.arm[r] > 0.2) return;
      let n = 0, busy = 0;
      for (let j = 0; j < 10; j++) { const o = SQ.mem[sq * 10 + j]; if (o >= 0 && fighting(o)) { n++; if (H.act[o] === ACT.carry || H.act[o] === ACT.lift) busy++; } }
      const calm = I.simT - Math.max(G.crackT[r], G.crackT[p]) > 5, back = SQ.task[sq] === TASK.breakc;
      if (busy || (!calm && !back) || (n < 4 && !back && !won(G.side[r])) || G.supp[r] > D_(r).pinAt * 0.5) return;
      const q = place(NEST, r, back ? 60 : 45);
      if (Math.hypot(q.x - G.x[p], q.z - G.z[p]) < 12) return;            // (he is there already)
      begin(r, ACT.lift, p, 2.4); G.aidOn[r] = p; G.aidBy[p] = r;
      begin(p, ACT.carried, r, 0);
      stopHere(r); stopHere(p); G.crT[p] = -1e9;
      PAIR.push(r);
      tally("lifts");
      ev(EV.lift, p, r, 0);
    };
    function carryStep(r, D) {
      const p = H.o[r], a = H.act[r];
      if (p < 0 || !alive(p) || H.act[p] !== ACT.carried || H.o[p] !== r) { if (p >= 0) putDown(r, p); end(r); return false; }
      if (a === ACT.lift) { stopHere(r); if (G.post[r] === POST.prone && G.postT[r] <= 0) setPost(r, POST.kneel, true); if (I.simT >= H.e[r]) { setPost(r, POST.stand, true); begin(r, ACT.carry, p, 0); } return true; }
      if (a === ACT.set) { stopHere(r); if (I.simT >= H.e[r]) { putDown(r, p); end(r); tally("carriedOut"); ev(EV.lift, p, r, 1); } return true; }
      // shot at with him across his shoulders: down with him, and the hole gets another look later
      if (G.supp[r] > D.pinAt * 1.1) { putDown(r, p); end(r); setPost(r, POST.prone, true); return true; }
      const q = place(NEST, r, 45), k = q.n % 6, gx = q.x + (k - 2.5) * 1.5, gz = q.z + ((q.n / 6) | 0) * 2.3;
      leaveSpot(r);
      if (Math.hypot(gx - G.x[r], gz - G.z[r]) < 1 || I.simT - H.t[r] > 75) { q.n++; stopHere(r); begin(r, ACT.set, p, 1.7); return true; }
      if (G.post[r] !== POST.stand && G.postT[r] <= 0) setPost(r, POST.stand, true);
      G.gx[r] = gx; G.gz[r] = gz; G.mv[r] = MOVE.walk;
      return true;
    }

    /* ------------------------------------------------------------ THE MEDIC
       The squad's tenth man (combatkit.js gives him the bag). He goes for a
       man the others would leave to whoever is nearest, from farther, he is at
       it for half as long, and what he ties stays tied. */
    HU.isMedic = function (r) { return G.slot[r] === 9 && G.sqd[r] >= 0; };
    HU.aidR = function (r, D) { return HU.isMedic(r) ? Math.max(D.aid * 2.2, 40) : D.aid; };
    HU.aidSecs = function (r) { return (HU.isMedic(r) ? 0.6 : 1) * HU.fumble(r); };
    HU.aidLeft = function (r) { return HU.isMedic(r) ? 0.05 : 0.12; };
    // may he go, or is the medic on his way (free, on his feet, and near enough)?
    HU.mayAid = function (r, w, d) {
      if (H.act[w] === ACT.tq || H.act[w] === ACT.carried || G.down[w] === 2 || H.leg[r] > 0.5) return false;
      if (d < 5 || HU.isMedic(r)) return true;
      const q = G.sqd[r], m = q >= 0 ? SQ.mem[q * 10 + 9] : -1;
      if (m < 0 || m === r || !fighting(m) || G.aidOn[m] >= 0 || H.act[m] || G.supp[m] > D_(m).pinAt) return true;
      return D2(m, w) > Math.min(40, d * 3 + 8);
    };

    /* ------------------------------------------------------------ GIVING UP
       Nobody rolls for it. What is on him, added up: what he can still do
       (his rounds, his arms, his blood, his legs), who is there with him
       against who is standing over him, and how his army is doing; against
       what he is. A guardsman does not; a conscript cut off with an empty
       rifle and four men coming round the wall does. */
    let _yn = 0, _yf = 0, _ye = -1, _yd = 1e9, _yr = 0, _yR = 0;
    function visitYield(o) {
      if (o === _yr || G.ext[o] === EXT.beast || G.ext[o] === EXT.vehicle || !fighting(o)) return;
      const dx = G.x[o] - G.x[_yr], dz = G.z[o] - G.z[_yr], d2 = dx * dx + dz * dz;
      if (d2 > _yR) return;
      if (G.side[o] === G.side[_yr]) { if (d2 < 484 && !H.act[o]) _yf++; return; }
      // (the ones who have him in front of their rifles)
      if (d2 > 9 && !K.lineClear(G.x[_yr], G.y[_yr] + 1, G.z[_yr], G.x[o], G.y[o] + 1.2, G.z[o])) return;
      _yn++;
      if (d2 < _yd && !G.ext[o] && !G.anc[o]) { _yd = d2; _ye = o; }
    }
    function yields(r, D, t, routed) {
      if (I.simT < H.ask[r]) return false;
      H.ask[r] = I.simT + 0.7;
      // how far off they can be and still have him: across a room; or, for a man who is running or cannot any more, across a street
      const R = H.leg[r] > 0.3 || G.cap[r] < 0.72 ? 60 : routed ? 38 : 22;
      _yn = _yf = 0; _ye = -1; _yd = 1e9; _yr = r; _yR = R * R;
      disc(G.x[r], G.z[r], R, visitYield);
      if (_ye < 0) return false;                              // (nobody of a kind that takes prisoners)
      const d = Math.sqrt(_yd), A = I.army[G.side[r]];
      const dry = t.armed && G.mag[r] + G.ammo[r] <= 0, stuck = G.reloadT[r] > 0 || H.act[r] === ACT.jam || H.act[r] === ACT.frozen;
      let p = (dry ? 0.38 : stuck && d < 14 ? 0.16 : 0) + (1 - G.cap[r]) * 0.7 + H.arm[r] * 0.22 + H.leg[r] * 0.2 +
        Math.max(0, Math.log2((_yn + 0.5) / (_yf + 1))) * 0.2 + Math.min(0.2, G.stress[r] * 0.18) + (routed ? 0.22 : 0) +
        (A ? Math.max(0, 0.5 - A.morale) * 0.3 : 0) + (d < 8 ? 0.08 : 0) - Math.max(0, d - 22) * 0.004;
      if (G.supp[r] > D.pinAt) p += 0.08;
      if (HU.dbg) HU.dbg(r, routed, d, p, 0.42 + D.nerve * 0.5 + 0.34 * (trait(r, 0xD1E) - 0.35), _yn, _yf);
      return p > 0.42 + D.nerve * 0.5 + 0.34 * (trait(r, 0xD1E) - 0.35);
    }
    function giveUp(r) {
      const c = _ye;
      K.dropWork(r); HU.drop(r);
      G.life[r] = LIFE.alive; G.down[r] = 2; G.tgt[r] = -1; G.cand[r] = -1; G.reloadT[r] = 0; G.bnd[r] = -9;
      stopHere(r); setPost(r, POST.stand, true);
      G.face[r] = Math.atan2(G.x[c] - G.x[r], G.z[c] - G.z[r]);
      begin(r, ACT.yield, c, 0);
      I.stats.taken = I.stats.taken || [0, 0]; I.stats.taken[G.side[c]]++;
      tally("yields");
      ev(EV.yield, r, c, 0);
      if ((!H.act[c] || H.act[c] === ACT.sweep) && G.aidOn[c] < 0) begin(c, ACT.cover, r, 0);
    }
    // his guard, if he still has one who means it
    function keeper(r) {
      const c = H.o[r];
      return c >= 0 && fighting(c) && (((H.act[c] === ACT.cover || H.act[c] === ACT.guard) && H.o[c] === r) || (H.act[r] === ACT.seated && H.act[c] === ACT.guard)) ? c : -1;
    }
    let _kc = -1, _kd = 0;
    function visitKeeper(o) {
      if (G.side[o] === G.side[_yr] || !fighting(o) || G.ext[o] || G.anc[o] || G.aidOn[o] >= 0 || (H.act[o] && H.act[o] !== ACT.guard && H.act[o] !== ACT.sweep)) return;
      const d = D2(o, _yr); if (d < _kd) { _kd = d; _kc = o; }
    }
    function captive(r) {
      const a = H.act[r], simT = I.simT, hot = simT - G.crackT[r] < 2.5;
      G.tgt[r] = -1;
      const c = keeper(r);
      if (c < 0) {
        // nobody is holding him. Somebody else of theirs near enough takes him over
        _yr = r; _kc = -1; _kd = 24; disc(G.x[r], G.z[r], 24, visitKeeper);
        if (_kc >= 0) { H.o[r] = _kc; if (H.act[_kc] !== ACT.guard) begin(_kc, a === ACT.seated ? ACT.guard : ACT.cover, r, 0, a === ACT.seated ? 2 : 0); return; }
        // nobody at all: he sits it out a few breaths, and then he goes while he can
        if (H.e[r] <= 0) { H.e[r] = simT + 3 + 5 * trait(r, 0xE5C); return; }
        if (simT < H.e[r] || won(G.side[r] ? 0 : 1) || H.leg[r] > 0.4) { stopHere(r); return; }
        end(r); G.down[r] = 0; G.life[r] = LIFE.routed; G.mag[r] = 0; G.ammo[r] = 0; G.rtS[r] = -9; setPost(r, POST.stand, true);
        tally("bolted"); ev(EV.rout, r, -1, 0);
        return;
      }
      if (a !== ACT.seated) H.e[r] = 0;
      if (hot && a !== ACT.marched) { stopHere(r); if (G.post[r] !== POST.prone && G.postT[r] <= 0) setPost(r, POST.prone, true); return; }
      if (a === ACT.yield) {
        stopHere(r); G.face[r] = Math.atan2(G.x[c] - G.x[r], G.z[c] - G.z[r]);
        if (G.post[r] !== POST.stand && G.postT[r] <= 0) setPost(r, POST.stand, true);
        // "down": when the rifle is close enough to say it
        if (simT - H.t[r] > 1.6 && D2(r, c) < 4.2) begin(r, ACT.kneel, c, 0);
      } else if (a === ACT.kneel) { stopHere(r); if (G.post[r] !== POST.kneel && G.postT[r] <= 0) setPost(r, POST.kneel, true); }
      else if (a === ACT.marched) {
        if (G.post[r] !== POST.stand) { G.mv[r] = MOVE.hold; if (G.postT[r] <= 0) setPost(r, POST.stand, true); return; }
        const q = place(PEN, c, 34), k = H.v[r], gx = q.x + ((k % 5) - 2) * 1.1, gz = q.z + ((k / 5) | 0) * 1.3;
        // (he does not get away from the man behind him by walking fast)
        if (D2(r, c) > 5) { stopHere(r); return; }
        if (Math.hypot(gx - G.x[r], gz - G.z[r]) < 0.7 || simT - H.t[r] > 90) { stopHere(r); begin(r, ACT.seated, c, 0); tally("penned"); return; }
        G.gx[r] = gx; G.gz[r] = gz; G.mv[r] = MOVE.walk;
      } else if (a === ACT.seated) { stopHere(r); if (G.post[r] !== POST.kneel && G.postT[r] <= 0) setPost(r, POST.kneel, true); }
    }
    /* THE MEN WHO TOOK HIM. The one he gave up to keeps the rifle on him from
       two and a half metres; a mate who is not needed goes round behind and
       puts his hands on him; then he is walked back. One man guards all of
       them once they are sitting down; the rest go back to the fight. */
    const _sr = { r: -1, d: 0, c: 0, p: 0 };
    function visitSearcher(o) {
      if (o === _sr.c || G.side[o] !== G.side[_sr.c] || !fighting(o) || G.ext[o] || G.anc[o] || H.act[o] || G.aidOn[o] >= 0 || G.reloadT[o] > 0 || G.supp[o] > D_(o).pinAt * 0.5) return;
      if (G.tgt[o] >= 0 && G.expo[o] > 0) return;
      const d = D2(o, _sr.p); if (d < _sr.d) { _sr.d = d; _sr.r = o; }
    }
    function coverStep(r, D) {
      const p = H.o[r];
      if (p < 0 || !alive(p) || G.down[p] !== 2 || H.o[p] !== r) { end(r); return false; }
      if (G.supp[r] > D.pinAt) { stopHere(r); if (G.post[r] === POST.stand && G.postT[r] <= 0) setPost(r, POST.prone, true); return true; }
      const d = D2(r, p), dx = G.x[r] - G.x[p], dz = G.z[r] - G.z[p];
      G.face[r] = Math.atan2(-dx, -dz);
      if (d > 2.9) { leaveSpot(r); G.gx[r] = G.x[p] + dx / d * 2.4; G.gz[r] = G.z[p] + dz / d * 2.4; if (G.post[r] !== POST.stand) { G.mv[r] = MOVE.hold; if (G.postT[r] <= 0) setPost(r, POST.stand, true); } else G.mv[r] = d > 9 ? MOVE.run : MOVE.glide; H.e[r] = 0; return true; }
      stopHere(r);
      if (G.post[r] !== POST.stand && G.postT[r] <= 0) setPost(r, POST.stand, true);
      if (H.act[p] !== ACT.kneel || G.post[p] !== POST.kneel || H.tied[p] === 7) return true;
      if (H.e[r] <= 0) { H.e[r] = I.simT + 0.9; return true; }
      if (I.simT < H.e[r]) return true;
      // is somebody at it already?
      if (H.v[r]) { const s = H.v[r] === 2 ? r : SRCH.get(p); if (s != null && s >= 0 && H.act[s] === ACT.search && H.o[s] === p) return true; H.v[r] = 0; SRCH.delete(p); }
      _sr.r = -1; _sr.d = 18; _sr.c = r; _sr.p = p; disc(G.x[p], G.z[p], 18, visitSearcher);
      const s = _sr.r >= 0 ? _sr.r : r;
      if (s === r) { H.act[r] = ACT.search; H.e[r] = 0; H.v[r] = 9; return true; }       // (nobody to spare: he slings it and does it himself)
      begin(s, ACT.search, p, 0); SRCH.set(p, s); H.v[r] = 1;
      return true;
    }
    const SRCH = new Map();
    function searchStep(r, D) {
      const p = H.o[r], alone = H.v[r] === 9;
      if (p < 0 || !alive(p) || G.down[p] !== 2 || G.supp[r] > D.pinAt || I.simT - H.t[r] > 40) { SRCH.delete(p); end(r); return false; }
      const h = G.heading[p], bx = G.x[p] - Math.sin(h) * 0.62, bz = G.z[p] - Math.cos(h) * 0.62;
      if (H.e[r] <= 0) {
        // round him, not through him
        const f = (G.x[r] - G.x[p]) * Math.sin(h) + (G.z[r] - G.z[p]) * Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h), s = (G.x[r] - G.x[p]) * rx + (G.z[r] - G.z[p]) * rz >= 0 ? 1 : -1;
        if (f > 0.1) { go(r, G.x[p] + rx * s * 1.4 - Math.sin(h) * 0.5, G.z[p] + rz * s * 1.4 - Math.cos(h) * 0.5, 0.2, true); return true; }
        if (!go(r, bx, bz, 0.22, true)) return true;
        H.e[r] = I.simT + (G.bleed[p] > 0.0008 ? 6.5 : 3.6); H.t[r] = I.simT;
        ev(EV.search, r, p, 0);
      }
      stopHere(r); G.face[r] = h;
      if (I.simT < H.e[r]) return true;
      // whatever he had is on the ground; now he is walked back
      G.mag[p] = 0; G.ammo[p] = 0; G.nad[p] = 0; H.tied[p] = 7;
      if (G.bleed[p] > 0.0008) G.bleed[p] *= 0.12;        // (a dressing on it, if he is leaking: he took a few seconds longer over him)
      SRCH.delete(p);
      const c = H.o[p];
      tally("searched");
      if (alone) begin(r, ACT.guard, p, 0); else { end(r); if (c >= 0 && H.act[c] === ACT.cover) begin(c, ACT.guard, p, 0); }
      const q = place(PEN, r, 34);
      begin(p, ACT.marched, alone ? r : c, 0, q.n++);
      return false;
    }
    let _og = -1, _gd = 0, _gr = 0;
    function visitGuard(o) { if (o !== _gr && G.side[o] === G.side[_gr] && fighting(o) && H.act[o] === ACT.guard && H.v[o] === 2) { const d = D2(o, _gr); if (d < _gd) { _gd = d; _og = o; } } }
    function guardStep(r, D) {
      const p = H.o[r];
      if (p < 0 || !alive(p) || G.down[p] !== 2) {
        // (he has lost this one; if there are others sitting there he stays with them)
        let q = -1; if (H.v[r] === 2) { _yr = r; disc(G.x[r], G.z[r], 9, function (o) { if (G.down[o] === 2 && G.side[o] !== G.side[r] && alive(o)) q = o; }); }
        if (q < 0) { end(r); return false; } H.o[r] = q; return true;
      }
      if (G.supp[r] > D.pinAt * 1.3) { stopHere(r); if (G.post[r] === POST.stand && G.postT[r] <= 0) setPost(r, POST.prone, true); return true; }
      const h = H.act[p] === ACT.marched ? G.heading[p] : Math.atan2(G.x[p] - G.x[r], G.z[p] - G.z[r]), d = D2(r, p);
      G.face[r] = Math.atan2(G.x[p] - G.x[r], G.z[p] - G.z[r]);
      if (H.act[p] === ACT.seated) {
        if (H.v[r] !== 2) {
          // somebody has the others already: he is handed over, and this man goes back to his squad
          _gr = r; _og = -1; _gd = 12; disc(G.x[p], G.z[p], 12, visitGuard);
          if (_og >= 0) { H.o[p] = _og; end(r); tally("handed"); return false; }
          H.v[r] = 2;
        }
        if (d > 4 || d < 2) { const k = 3 / (d || 1); leaveSpot(r); G.gx[r] = G.x[p] + (G.x[r] - G.x[p]) * k; G.gz[r] = G.z[p] + (G.z[r] - G.z[p]) * k; G.mv[r] = G.post[r] === POST.stand ? MOVE.walk : MOVE.hold; }
        else stopHere(r);
        if (G.post[r] !== POST.stand && G.postT[r] <= 0) setPost(r, POST.stand, true);
        return true;
      }
      if (G.post[r] !== POST.stand) { G.mv[r] = MOVE.hold; if (G.postT[r] <= 0) setPost(r, POST.stand, true); return true; }
      leaveSpot(r);
      const gx = G.x[p] - Math.sin(h) * 1.7 + Math.cos(h) * 0.35, gz = G.z[p] - Math.cos(h) * 1.7 - Math.sin(h) * 0.35;
      if (Math.hypot(gx - G.x[r], gz - G.z[r]) < 0.3) stopHere(r); else { G.gx[r] = gx; G.gz[r] = gz; G.mv[r] = d > 5 ? MOVE.run : MOVE.walk; }
      return true;
    }

    /* ------------------------------------------------------------ AFTER
       Nobody left to fight, and it has been quiet for some seconds. */
    const wonT = [-1, -1];
    function won(sd) { return wonT[sd ? 1 : 0] >= 0; }
    HU.quiet = function (sd, foes) { const k = sd ? 1 : 0; if (foes > 0 || (led.firstShot[0] < 0 && led.firstShot[1] < 0)) wonT[k] = -1; else if (wonT[k] < 0) wonT[k] = I.simT; };
    HU.won = won;
    function bodyNear(r, R) {
      let best = -1, bd = R * R;
      for (let k = Math.max(0, nDead - 512); k < nDead; k++) {
        const o = DEAD[k & 511];
        if (o < 0 || G.life[o] !== LIFE.dead || H.tied[o] === 9) continue;
        const dx = G.x[o] - G.x[r], dz = G.z[o] - G.z[r], d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = o; }
      }
      return best;
    }
    /* THE GROUND IS GONE OVER FIRST. Whoever of theirs is still out there and
       not gone (hurt, or face down and not getting up) is walked up on by one
       man each, rifle up; what he does about it is his own business (he puts
       his hands up, or he lies there and somebody sees to him). */
    const LEFT = [{ t: -9, n: 0, r: new I32(160), by: new I32(160) }, { t: -9, n: 0, r: new I32(160), by: new I32(160) }];
    function leftOver(r) {
      const sd = G.side[r] ? 1 : 0, L = LEFT[sd];
      if (I.simT - L.t > 3) {
        L.t = I.simT; L.n = 0;
        for (let o = 0; o < S.rows && L.n < 160; o++) {
          if ((G.side[o] ? 1 : 0) === sd || !alive(o) || G.ext[o] || G.anc[o]) continue;
          if (G.down[o] === 2) { if (H.act[o] !== ACT.yield || keeper(o) >= 0) continue; }
          else if (G.down[o] ? G.cap[o] < 0.2 || H.leg[o] > 0.5 : H.act[o] !== ACT.frozen && H.leg[o] < 0.5) continue;
          let by = -1;
          for (let i = 0; i < L.n; i++) if (L.r[i] === o) by = L.by[i];
          L.r[L.n] = o; L.by[L.n++] = by;
        }
      }
      let best = -1, bd = 250 * 250;
      for (let i = 0; i < L.n; i++) {
        const o = L.r[i], h = L.by[i];
        if (!alive(o) || (G.down[o] === 2 && keeper(o) >= 0) || (h >= 0 && H.act[h] === ACT.sweep && H.o[h] === o)) continue;
        const dx = G.x[o] - G.x[r], dz = G.z[o] - G.z[r], d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
      if (best < 0) return -1;
      L.by[best] = r;
      return L.r[best];
    }
    function sweepStep(r, D) {
      const p = H.o[r];
      if (p < 0 || !alive(p) || (G.down[p] === 2 && keeper(p) >= 0) || G.supp[r] > D.pinAt || !won(G.side[r]) || I.simT - H.t[r] > 120) { end(r); return false; }
      const dx = G.x[r] - G.x[p], dz = G.z[r] - G.z[p], d = Math.hypot(dx, dz) || 1;
      if (d < 40) G.face[r] = Math.atan2(-dx, -dz);
      if (d > 6) { go(r, G.x[p] + dx / d * 4.5, G.z[p] + dz / d * 4.5, 0.5, d < 45); return true; }
      stopHere(r);
      if (G.post[r] !== POST.stand && G.postT[r] <= 0) setPost(r, POST.stand, true);
      if (H.e[r] <= 0) H.e[r] = I.simT + 5;
      if (I.simT > H.e[r]) { end(r); return false; }
      return true;
    }
    // (infantry.js decide, out of contact and with nobody bleeding: true = he has something of his own to do)
    HU.after = function (r, D, sq) {
      const sd = G.side[r] ? 1 : 0;
      if (!won(sd) || I.simT - Math.max(wonT[sd], G.contactT[r] - 4) < 4 + 5 * trait(r, 0xAF7) || G.ext[r]) return false;
      const s = G.slot[r];
      if (s && s !== 9 && H.leg[r] < 0.2 && H.arm[r] < 0.3) { const p = leftOver(r); if (p >= 0) { begin(r, ACT.sweep, p, 0); return sweepStep(r, D); } }
      if (sq >= 0 && SQ.lead[sq] === r) {
        // the leader goes round his men, every one he still has
        for (let j = 0; j < 10; j++) {
          const o = SQ.mem[sq * 10 + j];
          if (o < 0 || o === r || !alive(o) || G.down[o] === 2 || H.frz[o] === -50 || D2(r, o) > 45) continue;
          begin(r, ACT.count, o, 0); return true;
        }
      } else if ((s === 1 || s === 6 || trait(r, 0xAF8) < 0.18) && H.leg[r] < 0.3) {
        const b = bodyNear(r, 34);
        if (b >= 0) { H.tied[b] = 9; begin(r, ACT.check, b, 0); return true; }
      }
      // one in five keeps his rifle up and looks outward; somebody has to
      if (trait(r, 0xAF9) < 0.2 && G.stress[r] < 0.4) { stopHere(r); if (G.post[r] !== POST.kneel && G.postT[r] <= 0) setPost(r, POST.kneel); return true; }
      stopHere(r);
      let lost = 0; if (sq >= 0) for (let j = 0; j < 10; j++) { const o = SQ.mem[sq * 10 + j]; if (o >= 0 && (G.life[o] === LIFE.dead || G.down[o] === 1)) lost++; }
      const hard = G.stress[r] * 0.8 + lost * 0.09 + (1 - G.cap[r]) * 0.8 + (trait(r, 0xAFA) - 0.5) * 0.4 - D.press * 0.25;
      begin(r, hard > 0.3 ? ACT.stare : trait(r, 0xAFB) < 0.55 ? ACT.drink : ACT.rest, -1, hard > 0.3 ? 0 : 6 + 5 * trait(r, 0xAFC));
      if (G.post[r] !== POST.kneel && G.postT[r] <= 0) setPost(r, POST.kneel, true);
      tally(hard > 0.3 ? "stares" : "rests");
      return true;
    };
    function afterStep(r) {
      const a = H.act[r], o = H.o[r];
      if (!won(G.side[r]) || I.simT - G.crackT[r] < 3) { end(r); return false; }
      if (a === ACT.check || a === ACT.count) {
        if (o < 0 || (a === ACT.count && !alive(o)) || I.simT - H.t[r] > 30) { end(r); return false; }
        if (H.e[r] <= 0) {
          const dx = G.x[r] - G.x[o], dz = G.z[r] - G.z[o], d = Math.hypot(dx, dz) || 1, R = a === ACT.check ? 0.8 : 0.85;
          if (!go(r, G.x[o] + dx / d * R, G.z[o] + dz / d * R, 0.35, true)) return true;
          H.e[r] = I.simT + (a === ACT.check ? 4.2 : 2.4); H.t[r] = I.simT;
        }
        stopHere(r); G.face[r] = Math.atan2(G.x[o] - G.x[r], G.z[o] - G.z[r]);
        const p = a === ACT.check || G.down[o] || G.post[o] !== POST.stand ? POST.kneel : POST.stand;
        if (G.post[r] !== p && G.postT[r] <= 0) setPost(r, p, true);
        if (I.simT < H.e[r]) return true;
        if (a === ACT.count) { H.frz[o] = -50; G.stress[o] *= 0.8; tally("counted"); } else tally("checked");
        end(r);
        return false;
      }
      stopHere(r);
      if (G.post[r] !== POST.kneel && G.postT[r] <= 0) setPost(r, POST.kneel, true);
      if (H.e[r] > 0 && I.simT > H.e[r]) { const next = a === ACT.drink ? ACT.rest : trait(r, 0xB00 + (I.simT | 0)) < 0.5 ? ACT.drink : ACT.rest; begin(r, next, -1, 6 + 8 * trait(r, 0xB01 + (I.simT | 0))); }
      return true;
    }

    /* ------------------------------------------------------------ EACH THINK
       (infantry.js decide, first thing.) True: he has been decided for. */
    HU.think = function (r, D, t, inContact, dt) {
      let a = H.act[r];
      // somebody of theirs at his elbow: whatever it was, it waits
      if (a && G.tgt[r] >= 0 && D2(r, G.tgt[r]) < 4 && fighting(G.tgt[r])) { HU.drop(r); a = 0; }
      if (a) {
        switch (a) {
          case ACT.tq: return tqStep(r, D);
          case ACT.frozen: if (yields(r, D, t, false)) { giveUp(r); return true; } return frozenStep(r, D, dt);
          case ACT.rouse: return rouseStep(r);
          case ACT.lift: case ACT.carry: case ACT.set: return carryStep(r, D);
          case ACT.cover: return coverStep(r, D);
          case ACT.search: return searchStep(r, D);
          case ACT.guard: return guardStep(r, D);
          case ACT.sweep: return sweepStep(r, D);
          case ACT.feed: return feedStep(r, D);
          case ACT.take: if (H.v[r] === 3) { if (I.simT >= H.e[r]) end(r); stopHere(r); return true; } if (G.supp[r] > D.pinAt) { end(r); return false; } return takeStep(r, D);
          case ACT.give: if (I.simT >= H.e[r]) { end(r); return false; } stopHere(r); if (H.o[r] >= 0) G.face[r] = Math.atan2(G.x[H.o[r]] - G.x[r], G.z[H.o[r]] - G.z[r]); return true;
          case ACT.sign: case ACT.jam: if (I.simT >= H.e[r]) end(r); return a === ACT.jam && G.mv[r] === MOVE.hold;
          case ACT.check: case ACT.count: case ACT.rest: case ACT.drink: case ACT.stare: return afterStep(r);
          default: end(r);
        }
      }
      if (!inContact) {
        if (H.frz[r] > 0) H.frz[r] = Math.max(0, H.frz[r] - dt);
        if (G.bleed[r] > 0.001 && !H.tied[r] && G.aidOn[r] < 0) { tieOff(r, D, (17 - 6 * D.press) * HU.fumble(r)); return tqStep(r, D); }
        // (hit in the legs and nobody shooting: he keeps up as he can, on his feet; it is the running that is over)
        return t.armed && G.mag[r] + G.ammo[r] < t.magSize * 2 && lookForRounds(r, t, D);
      }
      if (wearing(r, D, dt) && G.vlt[r] <= 0 && G.aidOn[r] < 0) {
        if (yields(r, D, t, false)) { giveUp(r); return true; }
        leaveSpot(r); begin(r, ACT.frozen, -1, 0); tally("frozen"); setPost(r, POST.prone, true); stopHere(r);
        return true;
      }
      if ((G.cap[r] < 0.8 || G.mag[r] + G.ammo[r] <= 0 || G.reloadT[r] > 0 || G.supp[r] > D.pinAt || I.army[G.side[r]].broken) && yields(r, D, t, false)) { giveUp(r); return true; }
      if (G.aidOn[r] >= 0 || G.mv[r] === MOVE.rush || G.mv[r] === MOVE.glide) return false;
      if (G.bleed[r] > 0.0012 && !H.tied[r] && safe(r, D) && !(G.tgt[r] >= 0 && G.expo[r] > 0 && D2(r, G.tgt[r]) < 60)) { tieOff(r, D, (15 - 6 * D.press) * HU.fumble(r)); return tqStep(r, D); }
      if (t.armed && G.mag[r] + G.ammo[r] <= t.magSize && safe(r, D) && lookForRounds(r, t, D)) return true;
      return false;
    };
    function lookForRounds(r, t, D) {
      if (I.simT < H.ask[r]) return false;
      H.ask[r] = I.simT + 2.5;
      const o = sourceOf(r, t);
      if (o < 0) return false;
      begin(r, ACT.take, o, 0);
      return takeStep(r, D);
    }
    // (a man running: cornered by somebody a few steps off, he stops and puts them up)
    HU.running = function (r) {
      const t = T_(r), z = H.act[r] === ACT.frozen;
      if (H.act[r] && !z) HU.drop(r);
      // (the one with his face in the dirt does not hear that they are all going)
      if (z && frozenStep(r, t.D, 0.25)) { if (yields(r, t.D, t, true)) giveUp(r); return true; }
      if (!yields(r, t.D, t, true)) return false; giveUp(r); return true;
    };
    /* THE MAN ON THE GROUND. True: he has been decided for. */
    HU.downed = function (r) {
      if (G.down[r] === 2) { captive(r); return true; }
      const a = H.act[r], D = D_(r);
      // hurt, awake, one of theirs coming at him with a rifle and nobody of his own left near him
      if (a !== ACT.carried && G.cap[r] > 0.2 && H.leg[r] < 0.5 && I.simT > H.ask[r] && I.simT - G.crackT[r] > 2) {
        H.ask[r] = I.simT + 0.7; _yn = _yf = 0; _ye = -1; _yd = 1e9; _yr = r; _yR = 484;
        disc(G.x[r], G.z[r], 22, visitYield);
        if (_ye >= 0 && !_yf) { giveUp(r); return true; }
      }
      if (a === ACT.carried) { const c = H.o[r]; if (c < 0 || !fighting(c) || H.o[c] !== r) { end(r); return false; } G.mv[r] = MOVE.hold; return true; }
      if (a === ACT.tq) { const c = G.aidBy[r]; if (c >= 0 && G.aidOn[c] === r && D2(c, r) < 1.6) { end(r); return false; } return tqStep(r, D); }
      if (a === ACT.walk) {
        // on his own feet, out of it, holding his arm: down again if it comes his way
        const q = place(NEST, r, 45), k = (r * 7) % 9, gx = q.x + (k - 4) * 1.1, gz = q.z + 3 + (k % 3);
        if (I.simT - G.crackT[r] < 2) { end(r); G.post[r] = POST.prone; G.mv[r] = MOVE.hold; return true; }
        if (G.post[r] !== POST.stand) { G.mv[r] = MOVE.hold; if (G.postT[r] <= 0) setPost(r, POST.stand, true); return true; }
        if (Math.hypot(gx - G.x[r], gz - G.z[r]) < 1 || I.simT - H.t[r] > 100) { G.post[r] = POST.prone; G.postT[r] = 0; G.mv[r] = MOVE.hold; begin(r, ACT.prop, -1, 0, 1); tally("walkedOut"); return true; }
        G.gx[r] = gx; G.gz[r] = gz; G.mv[r] = MOVE.walk;
        return true;
      }
      if (a === ACT.prop) { if (I.simT - G.crackT[r] < 3) end(r); G.mv[r] = MOVE.hold; return true; }
      const still = G.crT[r] <= -1e8, helped = G.aidBy[r] >= 0 && alive(G.aidBy[r]) && G.aidOn[G.aidBy[r]] === r;
      if (!still || helped) return false;
      // nobody has come, and he can still use his hands
      if (!H.tied[r] && G.bleed[r] > 0.001 && G.cap[r] > 0.12 && I.simT - G.crackT[r] > 1.5 && (H.leg[r] > 0.15 || H.arm[r] > 0.15)) { tieOff(r, D, 24 - 8 * D.press); return true; }
      const calm = I.simT - G.crackT[r];
      // it was his arm, or he has had the worst of it seen to: he can walk, so nobody has to carry him
      if (H.tied[r] && H.leg[r] < 0.25 && (H.arm[r] > 0.3 ? G.cap[r] > 0.16 : G.cap[r] > 0.38) && calm > 6 + 6 * trait(r, 0x9B2)) {
        const q = place(NEST, r, 45);
        if (Math.hypot(q.x - G.x[r], q.z - G.z[r]) > 12) { begin(r, ACT.walk, -1, 0); setPost(r, POST.stand, true); tally("walks"); return true; }
      }
      // seen to, and quiet: he gets his back off the ground
      if (H.tied[r] && G.cap[r] > 0.18 && calm > 10 + 8 * trait(r, 0x9B0)) { begin(r, ACT.prop, -1, 0); tally("propped"); return true; }
      return false;
    };

    /* ------------------------------------------------------------ THE SQUAD (infantry.js squadTick, after it has decided) */
    const saidT = new Map();
    HU.squad = function (sq, was) {
      const r = SQ.lead[sq], now = SQ.task[sq];
      if (now !== TASK.breakc && now !== TASK.assault && now !== TASK.gone) crew(sq);
      if (r < 0 || !fighting(r) || H.act[r] || G.aidOn[r] >= 0) return;
      const D = D_(r);
      if (G.supp[r] < D.pinAt * 0.9 && G.mv[r] !== MOVE.rush && now !== TASK.gone && D.press > 0.05) {
        let w = -1, bd = 17;
        for (let j = 0; j < 10; j++) { const o = SQ.mem[sq * 10 + j]; if (o < 0 || o === r || H.act[o] !== ACT.frozen || H.o[o] >= 0 || !fighting(o) || I.simT - H.t[o] < 3) continue; const d = D2(r, o); if (d < bd) { bd = d; w = o; } }
        if (w >= 0) { begin(r, ACT.rouse, w, 0); return; }
      }
      if (now === was || G.reloadT[r] > 0 || G.supp[r] > D.pinAt || G.mv[r] === MOVE.rush || G.mv[r] === MOVE.glide || H.arm[r] > 0.3 || D.press < 0.2) return;
      if (I.simT - (saidT.get(sq) || -9) < 4) return;
      let k = 0;
      if (now === TASK.bound || now === TASK.assault || (now === TASK.overwatch && was === TASK.advance)) k = SIGN.go;
      else if (now === TASK.base && (was === TASK.advance || was === TASK.overwatch)) k = SIGN.there;
      else if (now === TASK.flank) { const h = G.heading[r], dx = SQ.flX[sq] - G.x[r], dz = SQ.flZ[sq] - G.z[r]; k = dx * Math.cos(h) - dz * Math.sin(h) >= 0 ? SIGN.left : SIGN.right; }      // (his own +x is his left)
      else if (now === TASK.breakc) k = SIGN.back;
      else if (now === TASK.hold && was === TASK.breakc) k = SIGN.down;
      if (!k) return;
      saidT.set(sq, I.simT);
      if (k === SIGN.there && SQ.thx[sq]) G.face[r] = Math.atan2(SQ.thx[sq] - G.x[r], SQ.thz[sq] - G.z[r]);
      begin(r, ACT.sign, -1, 1.5, k);
      tally("signs");
    };
    /* ------------------------------------------------------------ EACH STEP: the man across the other's shoulders goes where he goes */
    HU.step = function () {
      for (let i = PAIR.length - 1; i >= 0; i--) {
        const r = PAIR[i], p = H.o[r];
        if (p < 0 || !alive(r) || !alive(p) || (H.act[r] !== ACT.carry && H.act[r] !== ACT.lift && H.act[r] !== ACT.set)) { PAIR.splice(i, 1); continue; }
        if (H.act[r] !== ACT.carry) continue;
        G.x[p] = G.x[r]; G.z[p] = G.z[r]; G.y[p] = G.y[r]; G.heading[p] = G.heading[r]; G.vx[p] = 0; G.vz[p] = 0; G.gx[p] = G.x[p]; G.gz[p] = G.z[p];
      }
    };
    // for a tool or a lens that wants to see one of these: put a man in it
    HU.begin = begin; HU.giveUpTo = function (r, c) { _ye = c; giveUp(r); }; HU.freeze = function (r) { H.frz[r] = 99; leaveSpot(r); begin(r, ACT.frozen, -1, 0); setPost(r, POST.prone, true); stopHere(r); };
    void SPOT;
    return HU;
  }
  CBZ.battleHuman = { attach: attach, ACT: ACT, SIGN: SIGN };
  if (typeof module !== "undefined" && module.exports) module.exports = CBZ.battleHuman;
})();
