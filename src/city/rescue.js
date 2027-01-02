/* ============================================================
   city/rescue.js: HURT, AND NOT ALONE. (Gang City, the President, Frontier)

   You went down, and everybody who works for you stood around and watched you bleed.
   Now whoever is yours comes: the Secret Service, the guards you pay, your crew, your
   gang and the gangs on good terms with it.

     he runs to you      and until he is there you stay down, unless you push yourself up
     he kneels           both hands on the wound: you lose little while he is at it (vitals.js care)
     a scratch           he ties it off, and you get up
     it is serious       they take you to a doctor. One has you over his shoulder, another
                         runs ahead to the wheel

   WHERE TO. A hospital has to tell the police of every gunshot wound it sees. So:
     the President, and whoever has nothing to hide with guards or friends who do not either:
                         the hospital
     a gang, or anybody the police want: never. THEIR OWN PLACE: the crew's hideout, your house,
                         the flat of one of them, whichever is nearest. They ring a doctor who
                         asks nothing. He comes in at the door with his bag, kneels down by the
                         mattress, and wants two thousand in cash. What you do not have on you
                         the one who brought you pays. No papers, no questions, and the stars you
                         came with are still yours
     none of that near   HIS place: he works out of a ground-floor flat, always the same one. (One
                         man, one address a city. If he is killed, there is another)
     no car either       he comes to where you lie

   HOW YOU GET THERE
     on his shoulder     it is round the corner
     a helicopter        the medical one for the President; your own, if you have one. It puts
                         down on the nearest open ground, you lie on its stretcher, he sits by you
     the state car       when the President is near it and nothing can land
     a car               yours, theirs, or the nearest one that stands there
     an ambulance        there is no car: somebody rings, and it comes (not for a gang)

   AT THE HOSPITAL  you are carried in through the emergency doors and laid on a bed in a bay
   (city/civic_rooms.js). A doctor sees to you for a few seconds, you pay (death.js, the
   same bill), and you get up when you like.

   IT IS YOUR BODY. Lie or stand still and they do all that. Push yourself up and walk off,
   and they let you. On his shoulder, hold a movement key for a second: he puts you down.
   Whoever carries you can be shot; then the next one picks you up.

   Nothing here is drawn or moved by this file that somebody else does already: the carrying
   is systems/verbs.js, the wound systems/vitals.js, the walking custody.js and the house's
   own plan, the seats boarding.js and passengerseat.js, the flight playeraircraft.js.

   Cost: four looks a second at your own state; people only once you are hurt.
   API  CBZ.cityRescue = { start(ped) "get me help", state(), stop(), job() }
   Flag: CONFIG.RESCUE (?cfg_RESCUE=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate || !CBZ.game || CBZ.cityRescue) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.RESCUE == null) CFG.RESCUE = true;
  const RUN = 5, HAUL = 3.6;               // m/s: to you, and with you
  const COME = 70, CARS = 75, ROUND = 70;  // m: how far somebody comes, a car may stand, a hospital is "round the corner"
  const AIR_FROM = 260, LAWN = 110;        // m: nearer than that nobody flies; how far they carry you to where it lands
  const GRAVE_BLOOD = 0.74, GRAVE_HP = 0.25;
  const FEE = 2000, RING = 22, HIGH = 7;   // what a doctor who asks nothing takes; s before he can be there; m up a stair they carry you
  const STATS = { jobs: 0, treated: 0, tied: 0, car: 0, air: 0, ambulance: 0, foot: 0, column: 0, den: 0, here: 0, refused: 0, last: "" };

  let J = null, clock = 0, DT = 0.016, acc = 0, quiet = 0, hinted = false;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const me = function () { return CBZ.player; }, body = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const V = function () { return CBZ.verbs; }, VT = function () { return CBZ.vitals; }, B = function () { return CBZ.boarding; }, O = function () { return CBZ.presidentOffice; };
  const playing = function () { return CFG.RESCUE !== false && g.mode === "city" && g.state === "playing" && !!(CBZ.city && CBZ.city.arena) && !(CBZ.jailHost && CBZ.jailHost.on); };
  const president = function () { const P = CBZ.presidency; return !!(P && P.seat && safe(P.seat, null)); };
  const note = function (t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s || 3); };
  function pushing() { const k = CBZ.keys || {}; return !!(k.w || k.a || k.s || k.d || k[" "]); }

  /* ---- WHO IS YOURS -------------------------------------------------------------- */
  function yours(p) {
    if (!p || p.kind === "dog" || p.child) return false;
    const W = CBZ.cityOrders2; if (W && W.worksForYou && W.worksForYou(p)) return true;
    const a = p.gang && CBZ.cityPlayerGangId ? CBZ.cityPlayerGangId() : null;
    return !!a && (p.gang === a || !!(CBZ.cityAreAllied && CBZ.cityAreAllied(a, p.gang)));
  }
  function fit(p) {
    return !!(p && !p.dead && p.pos && p.group && p.char && !(p.ko > 0) && !p.restraint && !p.surrender && !p._custodyJob && !p._npcAttached && !p._parked && !p._dormant &&
      p.state !== "flee" && VT().state(p) === "ok" && !(p._protUnit && CBZ.cityGuardReeling && CBZ.cityGuardReeling(p)));
  }
  // (a guard is sooner the one than a secretary who stands nearer)
  const guard = function (p) { return !!(p._protUnit || p.armed || p.gang || p.companion || p.kind === "security" || p.kind === "cop"); };
  // the floor you are on: on a shoulder you lie 1.7 m above it, and the friend beside you counted as a storey below
  const myFloor = function () { const P = me().pos, f = CBZ.floorAt ? +CBZ.floorAt(P.x, P.z, P.y + 0.2) : NaN; return f <= P.y && P.y - f < 2.4 ? f : P.y; };
  const far = function (q, y) { const P = me().pos; return Math.hypot(q.x - P.x, q.z - P.z) + Math.abs((q.y || 0) - (y == null ? P.y : y)) * 3; };
  // whoever can come, the nearest first: on your floor, or with a way to it
  function around(r, not) {
    const P = me().pos, y = myFloor(), L = [];
    for (const A of [CBZ.cityPeds, CBZ.cityCops]) if (A) for (const p of A) {
      if (!p || !p.pos || (not && not.indexOf(p) >= 0) || Math.abs(p.pos.x - P.x) > r || Math.abs(p.pos.z - P.z) > r) continue;
      if (!yours(p) || !fit(p) || p._rescue || p.inCar || (p._cbzSeat && Math.abs(p._cbzSeat.veh.v || 0) > 1)) continue;
      const d = far(p.pos, y); if (d <= r) L.push({ p: p, d: d + (p.rage ? 14 : 0) + (p._cbzSeat ? 5 : 0) + (p._order ? 8 : 0) + (guard(p) ? 0 : 9) });
    }
    L.sort(function (a, b) { return a.d - b.d; });
    const out = []; let asked = 0;
    for (const q of L) {
      if (Math.abs(q.p.pos.y - y) > 1.5) { if (out.length || asked++ > 2 || !way(q.p.pos, { x: P.x, y: y, z: P.z })) continue; }   // (the man on the roof has no way down)
      out.push(q.p); if (out.length >= 4) break;
    }
    return out;
  }

  /* ---- WHAT THEY SAY: [the Secret Service, somebody you pay, your own] ------------ */
  const SAY = {
    come: ["The President is hit! Get to him!", "Boss is down! I'm coming!", "He's hit! I got him, I got him!"],
    asked: ["Yes, sir. Lean on me.", "Right away, boss. Hold on to me.", "Yeah. Come on, I got you."],
    hurt: ["Sir, you're bleeding. Stand still.", "You're bleeding, boss. Stand still a second.", "You're bleeding, man. Stand still."],
    hold: ["Stay with me, sir. Look at me.", "Stay still, boss. I have to stop this.", "Don't move. Let me tie this up."],
    tied: ["That'll hold, sir. Easy getting up.", "That'll hold. Take it slow, boss.", "That'll hold. You're good. Get up."],
    woke: ["Sir? Sir! Can you hear me?", "Boss? Hey. Look at me.", "Hey. Hey! Wake up."],
    air: ["Medevac to us, now! We're not waiting for a car!", "Call the pilot. I want it on the ground right here!", "Call the pilot! Get that bird down here!"],
    here: ["That's our ride, sir. Here we go.", "There it is. Up you come, boss.", "There it is. Come on, up."],
    car: ["We're going to the hospital, sir. Hold on.", "I'm taking you to the hospital. Hold on.", "We're going to the hospital. Hold on to me."],
    foot: ["The hospital's right there, sir. Hold on.", "Hospital's right there. Hold on, boss.", "Hospital's right there. Hold on."],
    call: ["There's no car here. Ambulance, now!", "No car. I'm calling an ambulance.", "We got no car. Somebody call an ambulance!"],
    box: ["We're boxed in! Get him out!", "We're boxed in! Get him out!", "We're boxed in! Get him out, next car!"],
    wheel: ["I'll drive! Get him in!", "I'll drive! Get him in!", "I'll drive! Get him in the back!"],
    go: ["Go! Go! Go!", "Keep your eyes open, boss. Nearly there.", "Stay awake. Talk to me."],
    in: ["I need a doctor! Now!", "Somebody help! He's bleeding!", "Hey! He needs a doctor!"],
    down: ["Yes, sir. Putting you down.", "All right. Your call, boss.", "All right, all right. You're down."],
    bye: ["We'll be right outside, sir.", "I'll wait outside, boss.", "I'll be outside. Take your time."],
    // he works out of a flat of his own, and you are brought to him
    dcar: ["", "They'd arrest you at a hospital, boss. I know a doctor who works from home. Hold on.", "No hospital, they call the cops on a gunshot. I know a doctor who works from home."],
    dfoot: ["", "No hospital, boss. I know a doctor right round the corner.", "No hospital, they call the cops. I know a doctor right round the corner."],
    dhome: ["", "We're there, boss. The doctor's waiting.", "We're here. The doctor's waiting."],
    // no hospital (the President has nothing to do with these)
    hcar: ["", "They'd arrest you at a hospital, boss. I'm taking you to @. A doctor's coming there.", "No hospital, they call the cops on a gunshot. We're going to @. I know a doctor."],
    hfoot: ["", "No hospital. @'s right there, boss. A doctor's coming.", "No hospital, they call the cops. @'s right there. I'm calling the doctor."],
    hspot: ["", "You can't go to a hospital, boss. I'm calling a doctor to come here.", "No hospital, they call the cops. I'm calling the doctor to come here."],
    hair: ["", "No hospital. Call the pilot! We're going to @.", "No hospital. Call the pilot! We're going to @."],
    hin: ["", "Out of the way! He's hit!", "Move! Move! He's hit! Clear the bed!"],
    hhome: ["", "We're there, boss. Hold on to me.", "We're here. Hold on, I got you."],
    hwait: ["", "The doctor's nearly here, boss. Stay with me.", "Doctor's nearly here. Keep looking at me."],
    hself: ["", "Nobody's coming. I'll do it myself, boss.", "Nobody's coming. I'll do it myself. Hold still."],
    hrest: ["", "I'll pay the rest, doctor.", "I got the rest, doc."],
    gbye: ["", "That'll hold, boss. Let's get out of here.", "That'll hold. Can you stand? Let's get out of here."],
    hbye: ["", "Get some sleep, boss. I'll be at the door.", "Get some sleep. Nobody gets past me."],
  };
  // (the same lines for a woman)
  const her = function (s) { return s.replace(/\bsir\b/g, "ma'am").replace(/\bSir\b/g, "Ma'am").replace(/\bHe\b/g, "She").replace(/\bhe\b/g, "she").replace(/\bhim\b/g, "her"); };
  function tell(p, key, secs) {
    if (!p || p.dead || !CBZ.speech || !CBZ.speech.say) return;
    if (J && J.H && J.H.hush) key = J.H.of === "doc" && SAY["d" + key] ? "d" + key : SAY["h" + key] ? "h" + key : key;
    const Z = CBZ.presidency, k = Z && Z.serves && safe(function () { return Z.serves(p); }, "") === "security" ? 0 : p.gang || p.companion || p.recruited || p.kind === "crew" ? 2 : 1, t = (SAY[key] ? SAY[key][k] : key).replace(/(^|\. )?@/, function (m, a) { const w = J.H.say(p); return a == null ? w : a + w.charAt(0).toUpperCase() + w.slice(1); }), s = (me().gender || g.playerGender) === "f" ? her(t) : t;
    safe(function () { CBZ.speech.say(p, s, { secs: secs || Math.max(1.9, s.length * 0.062), force: true }); });
  }

  /* ---- HE IS OURS FOR A WHILE: off his post, his orders and his quarrel, and back to them after */
  function claim(p) {
    if (p._rescue) return; p._rGo = null;      // (how near he got the last time says nothing about this one)
    p._rescue = { companion: p.companion, controlled: p.controlled, own: !p._order };
    if (O() && O().walkCancel) O().walkCancel(p);
    p._protIndoor = null; p.staffPost = null; p.companion = false; p.path = null; p.finalGoal = null;
    if (!p._order) p._order = { kind: "rescue", target: body(), t: 0, rescue: true };
    p.rage = null; p.npcTarget = null; p.curTarget = null; p.controlled = true;
    if (p._cbzSeat && B() && B().alight) safe(function () { B().alight(p, { silent: true }); });
  }
  function free(p) {
    const w = p && p._rescue; if (!w) return;
    p._rescue = null; kneel(p, false); stopWalk(p);
    if (p._rSeat) unseat(p);
    if (w.own && p._order && p._order.rescue) p._order = null;
    p.companion = w.companion; p.controlled = w.controlled; p._cbzDriving = null;
    if (!p.dead && !p._cbzSeat && CBZ.protection && CBZ.protection.release) safe(function () { CBZ.protection.release(p); });
  }

  /* ---- WAYS. Through a building, by its doors and stairs: the plan the Mansion's own people
     walk by (president_office.js houseRoute), which knows any house. Outside: the street's. */
  const upOr = function (q) { return (q.y || 0) - (CBZ.floorAt ? +CBZ.floorAt(q.x, q.z) || 0 : 0) > 1; };
  function indoors(q) { const N = CBZ.cityNav; return !!((O() && O().houseOf && safe(function () { return O().houseOf(q); })) || (N && N.indoorLotAt && safe(function () { return N.indoorLotAt(q.x, q.z); })) || upOr(q)); }
  function way(a, b) {
    const W = O(); if (!W || !W.houseRoute) return null;
    const home = W.houseOf && safe(function () { return W.houseOf(a) || W.houseOf(b); });
    return safe(function () { return W.houseRoute({ x: a.x, y: a.y || 0, z: a.z }, { x: b.x, y: b.y || 0, z: b.z }, !home); }, null);
  }
  function stopWalk(p) { if (p._rWay) { p._rWay = null; if (O()) O().walkCancel(p); } }
  /* OUT OF THE WAY: whoever only stands about there steps aside for him. (A secretary stood
     in the gap between two chairs, and nobody got to the President.) */
  const makeWay = CBZ.makeWay = function (p, q, dt) {
    let x = q.x - p.pos.x, z = q.z - p.pos.z; const l = Math.hypot(x, z); if (l < 0.05) return; x /= l; z /= l;
    for (const o of CBZ.cityPeds || []) {
      if (!o || o === p || !o.pos || o.dead || o.ko > 0 || o._npcAttached || o._propSeat || o._propBed || o._cbzSeat || o._cbzArc || o._verbS && !o._verbS.done || o._rescue || o.restraint) continue;
      const a = o.pos.x - p.pos.x, b = o.pos.z - p.pos.z, f = a * x + b * z, s = a * z - b * x; if (f < -0.2 || f > 1.5 || Math.abs(s) > 0.75 || Math.abs(o.pos.y - p.pos.y) > 1) continue;
      const k = (s < 0 ? -1 : 1) * 2.4 * dt; o.pos.x += z * k; o.pos.z -= x * k; if (CBZ.collide) CBZ.collide(o.pos, 0.3, o.pos.y, o.pos.y + 1.7);
      if (Math.abs(s) < 0.5 && f < 0.9) { o.pos.x += x * 1.2 * dt; o.pos.z += z * 1.2 * dt; }
    }
  };
  // he goes there, and says how far he still has
  function go(p, q, v, dt, stop) {
    const d = hyp(p.pos, q), dy = Math.abs(p.pos.y - (q.y || 0)), W = O();
    if ((p._verbS && !p._verbS.done) || p._cbzArc || p._cbzSeat) return d;
    kneel(p, false); if (d < 40) makeWay(p, (W && W.walkInfo && p._rWay && (W.walkInfo(p) || {}).at) || q, dt);
    // (no nearer for a second: something stands there the street's way knows nothing of, and the exact one is looked for)
    const G = p._rGo && hyp(p._rGo, q) < 1.5 ? p._rGo : (p._rGo = { x: q.x, z: q.z, b: 1e9, t: clock, far: 0 }), dd = d + dy * 3;
    if (dd < G.b - 0.2) { G.b = dd; G.t = clock; } else if (clock - G.t > 1) G.far = clock + 8;
    if (W && W.walkHouse && d < 60 && (d > 2.4 || dy > 0.9 || (d > 0.6 && G.far > clock)) && (p._rWay || ((p._rNo || 0) < clock && (dy > 0.9 || G.far > clock || indoors(p.pos) || indoors(q))))) {
      const w = p._rWay;
      if (!w || !W.walkBusy(p) || hyp(w, q) > 2.2) {
        if (!W.mayPlan || W.mayPlan()) {
          const pts = way(p.pos, q); p._rWay = null;
          if (pts && pts.length && W.walkHouse(p, { x: q.x, y: q.y || 0, z: q.z, pts: pts }, { tag: "rescue", speed: v })) p._rWay = { x: q.x, z: q.z }; else p._rNo = clock + 2;
        }
      }
      if (p._rWay) return d + dy;
      if (dy > 0.9) return d + dy;
    } else stopWalk(p);
    if (CBZ.custody && CBZ.custody.walk) CBZ.custody.walk(p, q.x, q.z, v, dt, stop == null ? 0.4 : stop);
    return d + (dy > 0.9 ? dy : 0);
  }
  function face(p, q) { if (p.group) p.group.rotation.y = Math.atan2(q.x - p.pos.x, q.z - p.pos.z); }
  function stand(p) { p.speed = 0; p.state = "idle"; p.moveOrder = null; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); }
  function kneel(p, on) {
    const ch = p.char, M = CBZ.moves; if (!ch || !M || !M.kneel) return;
    if (on) {
      if (!p._rKneel) { p._rKneel = true; stand(p); face(p, me().pos); safe(function () { M.kneel(p, { look: { x: me().pos.x, z: me().pos.z } }); }); }
      else if (ch.kneelB > 0.9 && !ch.pose) ch.pose = "tend";
    } else if (p._rKneel) { p._rKneel = false; if (ch.pose === "tend") ch.pose = null; safe(function () { M.kneel(p, false); }); }
  }

  /* ---- ARE YOU HURT --------------------------------------------------------------- */
  function need() {
    const P = me(), T = VT(); if (!P || P.dead || !T || P.driving || P._aircraft || P._swim || P._mountedAnimal || P._pulledOut || (g.invuln || 0) > 0) return null;
    if ((CBZ.cineOn && CBZ.cineOn()) || (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) || (V() && V().playerHeld && V().playerHeld())) return null;
    const s = T.state(P), b = T.blood(P), hp = P.hp / (P.maxHp || 200), r = T.bleedRate(P);
    if (s === "down" || s === "ko") return "down";
    if (s !== "ok") return null;
    return b < GRAVE_BLOOD || (hp < GRAVE_HP && r > 0) ? "grave" : r > 0.0008 && hp < 0.55 ? "hurt" : null;
  }
  /* HIT IN THE CAR, and it is one of yours who drives: he does not stop to look, he drives you there.
     In the President's column the whole column turns (motorcade.js headHome asks bound()). */
  function grave() { const P = me(), T = VT(); return T.state(P) !== "ok" || T.blood(P) < GRAVE_BLOOD || (T.bleedRate(P) > 0.0008 && P.hp < (P.maxHp || 200) * (president() ? 0.75 : 0.5)); }
  function bound() { const P = me(); if (!P || !P.pos || !grave()) return null; const H = CBZ.cityHospitalFor && CBZ.cityHospitalFor(P.pos.x, P.pos.z); return H ? { x: H.step.x + H.step.out.x * 7, z: H.step.z + H.step.out.z * 7 } : null; }
  function aboard() {
    const P = me(), c = P && P._vehicle, M = CBZ.motorcade; if (!c || P.dead || c.dead || !grave()) return false;
    const col = !!(M && M.active && M.active() && M.car && M.car() === c); if (c.player && !col) return false;
    const d = wheelman(c); if (!d || !yours(d)) return false; const H = whereTo(d, P.pos); if (!H || H.d > 9000) return false;
    const by = (B() && B().aboard ? safe(function () { return B().aboard(c); }, []) : []).filter(function (p) { return p !== d && yours(p); })[0] || d;
    if (c._motorcade && !col) return false;
    J = { st: "drive", t: 0, all: 0, n: "aboard", lead: by, men: by === d ? [d] : [d, by], driver: d, grave: true, was: "ok", wraps: 0, still: 0, off: 0, push: 0, lost: 0, bad: [], H: H, car: c, how: "car", to: null, next: "bed", aboard: true, rung: clock };
    STATS.jobs++; tell(by, H.hush ? "car" : "go");
    if (col) { J.how = "column"; J.st = "column"; J.rolled = true; J.men = []; STATS.column++; M.evacuate("the President is hit"); return true; }
    claimSeat(d); if (by !== d) claimSeat(by); STATS.car++; c._persistWas = c._persist; c._persist = true;
    const k = CBZ.cityKerbSpot ? safe(function () { return CBZ.cityKerbSpot(H.step.x, H.step.z, { reach: 90, ignore: c }); }, null) : null;
    J.goal = k && hyp(k, H.step) < 60 ? { x: k.x, z: k.z } : { x: H.step.x + H.step.out.x * 7, z: H.step.z + H.step.out.z * 7 }; c.ai = true; c.parked = false; c.pullover = 0; route(); return true;
  }
  function look() {
    if (me() && me()._vehicle) { if (clock >= quiet && !(g.invuln > 0)) aboard(); return; }
    const n = need(); if (!n || clock < quiet) return;
    const L = around(n === "down" ? COME : 26); if (L.length) begin(n, L[0]);
  }
  function begin(n, lead) {
    J = { st: "come", t: 0, all: 0, n: n, lead: lead, men: [lead], grave: n === "asked" || n === "grave" || (n === "hurt" && president()), was: n, wraps: 0, still: 0, off: 0, push: 0, lost: 0, bad: [], H: null };
    STATS.jobs++; claim(lead); tell(lead, n === "down" ? "come" : n === "asked" ? "asked" : "hurt");
    return J;
  }
  function to(st) { J.st = st; J.t = 0; J.down = null; }
  function end(why, wait) {
    const j = J; if (!j) return; J = null; STATS.last = why; quiet = clock + (wait || 0);
    if (j.S && !j.S.done) safe(function () { V().release(j.S, me().dead ? "drop" : "set"); });
    if (j.car && !j.amb && j.how === "car") { if (j.st === "drive" || j.st === "board") halt(j.car); if (j.car.npcDriver === j.driver) j.car.npcDriver = null; j.car._persist = j.car._persistWas; }
    for (const p of j.men) { if (p._rescue && p._cbzSeat && !p._rescue.seated) free1(p); free(p); }
    for (const p of j.hired || []) leave(p, j.H);
    if (j.bird) birdAway(j);
    if (j.amb) { if (me()._vehicle !== j.amb) lend(j.amb); else j.amb._rescueLeft = true; }
    if (VT()) VT().care(me(), 0);
  }
  // he cannot go on: the next one
  function next() {
    const gone = J.lead; if (J.S && !J.S.done) safe(function () { V().release(J.S, "drop"); }); J.S = null;
    free(gone); J.men = J.men.filter(function (p) { return p !== gone && fit(p); });
    let p = J.men.find(function (q) { return q !== J.driver && far(q.pos) < COME; }) || around(COME, [gone])[0];
    if (!p || ++J.lost > 4) { end("nobody left", 3); return; }
    if (J.men.indexOf(p) < 0) J.men.push(p); claim(p); J.lead = p; tell(p, "come"); to("come");
  }
  function walksOff(dt) {                                    // on your feet, and not standing still for it
    const P = me(); if (VT().state(P) !== "ok") { J.off = 0; J.still = 0; return false; }
    if (pushing() || (P._phys && P._phys.down > 0)) { J.off += dt; J.still = 0; } else J.still += dt;
    return J.off > (J.was === "down" ? 2.2 : 7);
  }

  /* ---- WHERE TO ---------------------------------------------------------------------
     A hospital tells the police of a gunshot. Nobody of a gang goes near one, and nobody they want. */
  function hush(p) { return !president() && !!((p && p.gang) || (g.wanted | 0) > 0 || (CBZ.cityPlayerGangId && CBZ.cityPlayerGangId())); }
  const first = function (p) { return String(p && p.name || "him").split(" ")[0]; };
  /* THEIR OWN PLACE, the nearest: what the crew holds, where you live, where one of them lives
     (city/housing.js: the lease, and the door on the corridor he has the key to).
       say(p)      what he calls it     y   the floor     has(bed, way)   is that bed in it */
  const behind = function (D) { return function (b, w) { return Math.abs((b.y || 0) - D.floorY) < 1.4 && w.some(function (e, i) { const f = w[i - 1] || e, a = e.x - f.x, c = e.z - f.z, k = Math.max(0, Math.min(1, ((D.x - f.x) * a + (D.z - f.z) * c) / (a * a + c * c || 1))); return Math.abs((e.y || 0) - D.floorY) < 1.4 && Math.hypot(f.x + a * k - D.x, f.z + c * k - D.z) < 0.9; }); }; };
  // HIS ADDRESS: a flat on the ground floor of one of the city's blocks, by a hash; the next one when he is dead. The block is known
  // from the start, the door to the flat only once somebody has been near (its rooms are built then): it is found when they bring you
  let HIS = null, MAN = null, nth = 0;
  const man = function () { if (MAN && MAN.dead) { nth++; MAN = null; } return nth; };
  const face1 = function () { return CBZ.seedStream ? CBZ.seedStream("quack:" + man()) : null; };      // (his face and his name)
  function doorOfHis() {
    const A = CBZ.city.arena, n = man(), home = g.cityHome && g.cityHome.lot; if (HIS && HIS.A === A && HIS.n === n && !HIS.lot.demolished && HIS.lot !== home) return HIS;
    let best = null; for (const l of A.homeLots || []) {
      const b = l.building; if (!b || l.kind !== "tower" || l.demolished || l === home || (b.storeys || b.floors || 1) > 12) continue;
      const k = CBZ.hash01 ? CBZ.hash01(l.cx, l.cz, 0x9d1 + n) : 0.5; if (!best || k < best.k) best = { A: A, n: n, lot: l, k: k, d: null };
    }
    return HIS = best;
  }
  function doorHis() {
    const h = HIS; if (!h || h.d || !CBZ.cityUnitDoorsOn) return h && h.d;
    let b = null, bk = 2; for (const d of CBZ.cityUnitDoorsOn(h.lot.building, 0.14, 0.5)) { const k = d.free || d.playerTenant ? 3 : CBZ.hash01 ? CBZ.hash01(d.x, d.z, 0x9d1 + h.n) : 0.5; if (k < bk) { bk = k; b = d; } }
    return h.d = b;
  }
  // which door in the block it is, as soon as there is one
  function flatOf(H) { const D = H && H.find && !H.flat ? safe(H.find, null) : null; if (!D) return false; H.flat = D; H.y = D.floorY; H.has = safe(function () { return CBZ.cityHomeDoor.behind(H.lot.building, D); }, null) || behind(D); return true; }
  function den(p) {
    const P = me().pos, A = CBZ.city.arena, L = [], seen = new Set();
    const put = function (l, far, o) {
      const b = l && l.building; if (!b || !b.door || l.demolished || seen.has(l) || (b.sealedT != null && !b.playerTurf)) return; seen.add(l);
      const d = Math.hypot(b.door.x - P.x, b.door.z - P.z); if (d < 9000) L.push(Object.assign({ lot: l, door: b.door, d: d, s: d + far, hush: true }, o));
    };
    for (const id of new Set([p.gang, CBZ.cityPlayerGangId && CBZ.cityPlayerGangId()])) {
      const G = id && CBZ.cityGangById ? CBZ.cityGangById(id) : null;
      for (const l of (G && G.turf) || []) put(l, l.building && l.building.abandoned ? 0 : 500, { of: "crew", say: function () { return "our place"; } });
    }
    const h = g.cityHome && g.cityHome.lot, R = h && CBZ.cityHomeDoor ? safe(function () { return CBZ.cityHomeDoor.room(h); }, null) : null, rec = R && R.rec;
    if (h && !((rec ? rec.gy : g.cityHome.home && g.cityHome.home.floorY) > HIGH)) put(h, 0, { of: "yours", y: rec ? rec.gy : 0, say: function () { return "your place"; }, has: rec && rec.flat && !rec.house ? function (b) { return rec.inside(b); } : null });
    const with1 = new Set([p].concat(J ? J.men : [])); for (const q of CBZ.cityPeds || []) if (q && q.gang && q.gang === p.gang && !q.dead && q.pos && far(q.pos) < 45) with1.add(q);
    for (const q of with1) {
      if (!q || q._protUnit && !q.gang || !CBZ.cityHomeOf) continue; const l = safe(function () { return CBZ.cityHomeOf(q); }, null), u = q._unit, y = (u && u.floorY) || 0;
      if (!l || l.kind === "motel" || y > HIGH) continue;
      const find = u && CBZ.cityUnitDoorForLease ? function () { return CBZ.cityUnitDoorForLease(u); } : null, block = A.homeLots.indexOf(l) >= 0 && l.kind === "tower"; if (!find && block) continue;
      put(l, 60 + y * 12, { of: "his", y: y, who: q, block: block, find: find, say: function (w) { return w === q ? "my place" : first(q) + "'s place"; } });
    }
    const D = doorOfHis(); if (D) put(D.lot, 200, { of: "doc", y: 0.14, block: true, find: doorHis, say: function () { return "the doctor's place"; } });
    L.sort(function (a, b) { return a.s - b.s; }); const H = L[0]; if (H) { H.step = CBZ.cityLotStep(H.lot); flatOf(H); } return H || null;
  }
  const whereTo = function (p, at) { return hush(p) ? den(p) : CBZ.cityHospitalFor ? CBZ.cityHospitalFor(at.x, at.z) : null; };

  /* ---- AND HOW ---------------------------------------------------------------------- */
  function plan() {
    const P = me().pos, q = hush(J.lead), H = J.H = whereTo(J.lead, P);
    if (q) { if (H) STATS.den++; if (J.rung == null) J.rung = clock; if (!H) { here(); return; } }
    if (!H || H.d > 9000) { tell(J.lead, "tied"); end("no hospital", 40); return; }
    if (H.d < ROUND && !upOr(P)) { J.how = "foot"; STATS.foot++; tell(J.lead, "foot"); J.to = null; J.next = "bed"; to("lift"); return; }
    if (H.d > AIR_FROM && !J.noAir && callBird(H)) { J.how = "air"; STATS.air++; tell(J.lead, "air"); if (standOff()) to("lift"); else to("wait"); return; }
    if (column()) { J.how = "column"; STATS.column++; tell(J.lead, "car"); to("lift"); return; }
    const c = carNear();
    if (c) { J.how = "car"; STATS.car++; takeCar(c); tell(J.lead, "car"); to("lift"); return; }
    if (!J.noAir && !(H.d > AIR_FROM) && callBird(H)) { J.how = "air"; STATS.air++; tell(J.lead, "air"); if (standOff()) to("lift"); else to("wait"); return; }
    if (q) { if (H.d < 260 && !upOr(P)) { J.how = "foot"; STATS.foot++; tell(J.lead, "foot"); J.to = null; J.next = "bed"; to("lift"); } else here(); return; }
    if (!J.noAmb && callAmbulance()) { J.how = "ambulance"; STATS.ambulance++; tell(J.lead, "call"); to("wait"); return; }
    tell(J.lead, "tied"); end("no way there", 40);
  }
  // nowhere to take you, or nothing to take you in: the doctor comes to where you lie
  function here() { J.H = { hush: true, here: true, say: function () { return "here"; } }; J.how = "here"; STATS.here++; J.noBed = true; tell(J.lead, "spot"); to("doctor"); }
  // ---- a car
  // (the seat's record says who: {kind, ref}. The record itself was asked whether it was yours, so a car with your own man at the wheel was no good)
  const wheelman = function (c) { const o = c.npcDriver ? null : CBZ.carSeats && CBZ.carSeats.occupant ? safe(function () { return CBZ.carSeats.occupant(c, "driver"); }, null) : null, w = c.npcDriver || (o && (o.ref || o)); return w && !w.dead && w !== me() && !w.isPlayer ? w : null; };
  function usable(c) {
    if (!c || c.dead || c.player || !c.pos || !c.group || c.airClass || c._cineLocked || c._heldBy || J.bad.indexOf(c) >= 0 || Math.abs(c.v || 0) > 0.8 || Math.abs(c.pos.y - me().pos.y) > 3.2 && !upOr(me().pos)) return false;
    if (c._motorcade || c._custodyUnit || c._raceCar || (CBZ.isMarineHull && CBZ.isMarineHull(c))) return false;
    const w = wheelman(c); if (w && !yours(w)) return false;
    // no bus and no motorcycle, and nothing with other people sitting in it (your friends had laid you in the city bus, between nine passengers)
    if (c.model && (c.model.bus || c.model.body === "motorcycle") || CBZ.carSeats && CBZ.carSeats.bodies && safe(function () { return CBZ.carSeats.bodies(c, function (a) { return !a.dead && a !== w && a !== me() && !a._rescue && !yours(a) ? true : undefined; }) || c.occ && c.occ.seats.some(function (s) { return CBZ.carSeats.sitter(c, s.slot) === "ambient"; }); }, false)) return false;
    return !(c._emergency && c._emergency !== "ambulance") && !(c.model && c.model.livery === "police" && !president());
  }
  function carNear() {
    const P = me().pos, L = [];
    for (const c of CBZ.cityCars || []) {
      const d = c && c.pos ? hyp(c.pos, P) : 1e9; if (d > CARS || !usable(c)) continue;
      L.push({ c: c, s: d + (c.owned ? -25 : c._security ? -25 : wheelman(c) ? -15 : c.ai ? 30 : 0) });
    }
    L.sort(function (a, b) { return a.s - b.s; });
    // (one that can get out of its place first: with a car or a wall at both ends it is the last they try)
    const M = L.slice(0, 10), shut = new Set(M.filter(function (q) { return safe(function () { return shutIn(q.c); }, false); })); M.sort(function (a, b) { return shut.has(a) - shut.has(b) || a.s - b.s; });
    for (let i = 0; i < M.length; i++) {
      const c = M[i].c; if ((c._sleep || c._proxy || c._deferred || !c._occFrame) && CBZ.cityWakeCar) safe(function () { CBZ.cityWakeCar(c); });
      if (safe(function () { return B().seatFor(c); }, null)) return c;
    }
    return null;
  }
  function shutIn(c) {
    const h = c.heading || 0, s = Math.sin(h), k = Math.cos(h), l = ((c._visualDims || c.dims || {}).length || 4.6) / 2 + 1.5;
    const hit = function (d) { const x = c.pos.x + s * d, z = c.pos.z + k * d, q = { x: x, y: c.pos.y, z: z, skipCar: c }; CBZ.collideSlide(q, 0.7, c.pos.y + 0.25, c.pos.y + 1.5); return Math.hypot(q.x - x, q.z - z) > 0.05; };
    return hit(l) && hit(-l);
  }
  function takeCar(c) {
    J.car = c; c._persistWas = c._persist; c._persist = true; c.parked = true;
    const at = wheelman(c); if (at) { J.driver = at; J.men.push(at); claimSeat(at); }
    seatSpot(); J.next = "seat";
    if (!J.driver) {
      const p = J.men.find(function (q) { return q !== J.lead && fit(q); }) || around(45, J.men)[0];
      if (p) { claim(p); if (J.men.indexOf(p) < 0) J.men.push(p); J.driver = p; tell(p, "wheel"); }
    }
  }
  function claimSeat(p) { if (!p._rescue) p._rescue = { companion: p.companion, controlled: p.controlled, own: false, seated: !!p._protUnit }; }      // (the one whose car it is stays at his wheel)
  function seatSpot() {
    let s = null; for (const id of ["rearR", "rearL", null]) { const q = safe(function () { return B().seatFor(J.car, id); }, null); if (q && !safe(function () { return CBZ.carSeats.occupant(J.car, q.id); }, null) && (!s || hyp(q, J.lead.pos) < hyp(s, J.lead.pos) - (q.id === "shotgun" ? -6 : 0))) s = q; }
    J.seat = s ? s.id : null; J.to = s ? { x: s.x, y: J.car.pos.y, z: s.z } : null; return s;
  }
  // ---- the President's own column
  function column() {
    const M = CBZ.motorcade; if (!president() || !M || !M.car || !M.run || !M._boardPlayer || (M.active && M.active())) return false;
    const c = M.car(); if (!c || !c.pos || hyp(c.pos, me().pos) > CARS || Math.abs(c.v || 0) > 0.5) return false;
    J.car = c; if (!seatSpot()) { J.car = null; return false; }
    J.next = "column"; return true;
  }
  // ---- an ambulance
  function callAmbulance() {
    if (!CBZ.cityDispatchEmergencyAt) return false;
    const P = me().pos, e = safe(function () { return CBZ.cityDispatchEmergencyAt("ambulance", P.x, P.z, { y: P.y }); }, null);
    if (!e) return false; J.amb = e; forYou(e); return true;
  }
  // it was called for you: no other body of the street on its way, and it does not turn back before it is here
  function forYou(e) { const P = me().pos; if (e.target) { e.target._emgClaimed = false; e.target = null; } e.tx = P.x; e.tz = P.z; e.give = 95; if (e.state === "leave") { e.state = "drive"; e.t = 0; e.stuckT = 0; } }
  function lend(e) { if (CBZ.cityEmergencyLend) CBZ.cityEmergencyLend(e, false); }
  // ---- a helicopter: the medical one, or yours
  function ownBird() {
    const h = CBZ.airOwnedHeli ? CBZ.airOwnedHeli() : null; if (h && !h._ferry) return { craft: h };
    const A = CBZ.cityAssistant, L = A && A.vehicles ? safe(A.vehicles, []) : [], v = L.find(function (q) { return q.kind === "heli"; });
    return v ? (v.craft ? { craft: v.craft } : v.rec ? { rec: v.rec } : { name: v.label, src: v.src }) : null;
  }
  function callBird(H) {
    if (!CBZ.airFerry || !CBZ.airFlyTo || !CBZ.airLandNear || !CBZ.airParkFlyable) return false;
    const pres = president(), own = pres ? null : ownBird(); if (!pres && !own) return false;
    const P = me().pos;
    const pad = CBZ.airLandNear(P.x, P.z, 13, LAWN, function (q) { q.y = CBZ.floorAt ? +CBZ.floorAt(q.x, q.z) || 0 : 0; return !(indoors(P) || hyp(q, P) < 45) || !!way(P, q); });
    const there = pad && CBZ.airLandNear(H.step.x, H.step.z, 14, 190); if (!there) return false;
    let c = own && own.craft, rec = own && own.rec, mint = !c && !rec, src = rec ? rec.pos : c ? c.pos : (own && own.src) || H.step, air = null;
    const d = Math.max(1, hyp(src, pad)), k = Math.min(1, 620 / d);
    if (mint || d > 900) air = { x: pad.x + (src.x - pad.x) * k, z: pad.z + (src.z - pad.z) * k };
    if (mint) {
      c = safe(function () { return CBZ.airParkFlyable({ x: air.x, y: 0, z: air.z, heading: 0, variant: pres ? "medical" : "vip", name: pres ? "Medevac" : own.name || "Helicopter", livery: pres ? { body: 0xf2f2ef, belly: 0xc8262c, accent: 0xf2c230 } : undefined }); }, null);
      if (!c) return false;
    }
    const b = { c: c, rec: rec, mint: mint, pres: pres, pad: pad, there: there, is: "comes" };
    b.f = safe(function () { return CBZ.airFerry({ craft: rec ? null : c, rec: rec, to: { x: pad.x, y: pad.y, z: pad.z }, air: air,
      onLanded: function (f) { b.is = "waits"; b.c = f.craft; }, onFail: function () { if (b.is === "comes") b.is = "lost"; } }); }, null);
    if (!b.f) { if (mint) CBZ.airUnpark(c); return false; }
    b.c = b.f.craft; flown(b.c); J.bird = b; return true;
  }
  function flown(c) { if (CBZ.airEnsurePilot) safe(function () { CBZ.airEnsurePilot(c); }); const p = c.group && c.group.userData && c.group.userData.pilot; if (p) p.visible = true; }
  const birdAt = function (b) { return b.rec && b.is === "waits" && b.rec.pos ? { pos: b.rec.pos, heading: (b.rec.heading || 0) - (b.rec.modelYawOffset || 0) } : b.c; };
  // beside its cabin door, on your side of it
  function birdDoor(b) {
    const c = birdAt(b), h = c.heading || 0; let best = null;
    for (const s of [-1, 1]) { const q = { x: c.pos.x + Math.cos(h) * s * 2.5 + Math.sin(h) * 0.2, y: b.pad.y, z: c.pos.z - Math.sin(h) * s * 2.5 + Math.cos(h) * 0.2 }; if (!best || hyp(q, J.lead.pos) < hyp(best, J.lead.pos)) best = q; }
    return best;
  }
  // where he stands with you until it is down: on the way there, out of the wind of it. (Near enough: he waits where you lie)
  function standOff() {
    const b = J.bird, P = me().pos, L = way(P, { x: b.pad.x, y: b.pad.y, z: b.pad.z }); if (hyp(P, b.pad) < 24 && !indoors(P)) return false;
    let q = null; if (L) for (const w of L) { if (hyp(w, b.pad) < 15) break; if (!w.stair && !w.door && Math.abs((w.y || 0) - b.pad.y) < 1) q = w; }
    const e = L && L[L.length - 1], f = q || P, d = hyp(f, b.pad);
    if (d > 20 && (q || !indoors(P))) q = { x: b.pad.x + (f.x - b.pad.x) * 16 / d, y: b.pad.y, z: b.pad.z + (f.z - b.pad.z) * 16 / d };
    if (!q || !e) return false; J.to = { x: q.x, y: q.y || 0, z: q.z }; J.next = "aboard"; return true;
  }
  const AWAY = [];
  function birdAway(j) {
    const b = j.bird; if (!b || b.gone) return; b.gone = true; if (me()._aircraft === b.c) { b.gone = false; b.left = true; AWAY.push(b); return; }
    if (b.mint && !b.c.destroyed) AWAY.push(b);               // (yours stays where it came down)
  }
  function tickAway() {
    for (let i = AWAY.length - 1; i >= 0; i--) {
      const b = AWAY[i], c = b.c; if (!c || c.destroyed) { AWAY.splice(i, 1); continue; }
      if (me()._aircraft === c) { b.wait = clock + 3; continue; }
      if (!b.mint) { AWAY.splice(i, 1); continue; }
      if (b.off || c._ferry || clock < (b.wait || (b.wait = clock + 5))) continue;
      b.off = true; flown(c);
      const a = Math.atan2(c.pos.x - b.pad.x, c.pos.z - b.pad.z), gone = function () { const k = AWAY.indexOf(b); if (k >= 0) AWAY.splice(k, 1); CBZ.airUnpark(c); };
      if (!safe(function () { return CBZ.airFerry({ craft: c, to: { x: c.pos.x + Math.sin(a) * 900, z: c.pos.z + Math.cos(a) * 900 }, onLanded: gone, onFail: gone }); }, null)) gone();
    }
  }
  /* ---- WHO WORKS THERE ------------------------------------------------------------- */
  // (rng: whose face and name it is, when it is to be the same man every time)
  function hire(job, q, rng) {
    const o = { src: "rescue:" + job, job: job, archetype: "professional", armed: false, aggr: 0, allowVisibleSpawn: true }; if (rng) o.rng = rng;
    const p = safe(function () { return CBZ.cityPostNpc(q.x, q.z, o); }, null); if (!p) return null;
    if (q.y != null) { p.pos.y = q.y; if (p.group) p.group.position.y = q.y; }
    const cat = /^(medic|town) /.test(job) ? null : CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null, fit2 = cat && (job === "paramedic" ? cat.ems : cat.scrubs || cat.doctor || cat.nurse);
    if (fit2 && CBZ.cityRecolorRig) safe(function () { CBZ.cityRecolorRig(p.char, fit2.colors, fit2); });
    p._iOnly = true; p.controlled = true; p._rHired = true; (J.hired = J.hired || []).push(p); return p;
  }
  const ATHOME = [];       // (the doctor in his own flat: he stays there, and is not drawn on when you are gone)
  function leave(p, H) {
    if (!p || p.dead) return; kneel(p, false); if (p._rHome) { stopWalk(p); stand(p); ATHOME.push(p); return; } stopWalk(p); p.controlled = false; p._rHired = false;
    const gone = function () { if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); };
    if (p._cbzSeat) { if (B() && B().alight) safe(function () { B().alight(p, { silent: true }); }); }
    // (out of a place of yours the way he came, by the door and down the street: with no way told him he went from the
    // camera to the nearest wall, over the mattress you lay on, and stood there)
    let w = null; if (H && H.hush && !H.here && H.step && indoors(p.pos)) { const s = H.step, o = s.out; w = way(p.pos, { x: s.x, y: CBZ.floorAt ? +CBZ.floorAt(s.x, s.z) || 0 : 0, z: s.z }); if (w) w.push({ x: s.x + o.x * 3, z: s.z + o.z * 3 }, { x: s.x + o.x * 3 + o.z * 45, z: s.z + o.z * 3 - o.x * 45 }); }
    if (!(CBZ.leave && CBZ.leave.go && safe(function () { return CBZ.leave.go(p, { tag: "rescue", remove: gone, route: w, walk: w && O().leaveWalk, hold: w && O().leaveHold }); }, false))) gone();
  }

  /* ---- THE STEPS ------------------------------------------------------------------- */
  const STEP = {
    // he runs to you
    come: function (dt) {
      // somebody is a good deal nearer by now: he it is, and the first one comes too
      if (far(J.lead.pos) > 9 && (J.nearT || 0) < clock) {
        J.nearT = clock + 1; const q = around(COME, J.men)[0];
        if (q && Math.abs(q.pos.y - me().pos.y) < 1.5 && far(q.pos) + 7 < far(J.lead.pos)) { claim(q); J.men.push(q); J.lead = q; J.t = 0; tell(q, "come"); }
      }
      const p = J.lead, P = me(), n = need();
      VT().care(P, 1);
      if (!n && !J.grave && VT().unbandaged && !VT().unbandaged(P)) { end("well again"); return; }
      if (walksOff(dt) && far(p.pos) > 2.5) { if (J.off > 14) { end("walks off", 30); return; } }
      const d = go(p, P.pos, RUN, dt, 0.95);
      if (d < 1.35) { stopWalk(p); stand(p); to("tend"); tell(p, VT().state(P) === "ko" ? "woke" : "hold"); }
      else if (J.t > 45 || (p._rGo && clock - p._rGo.t > 9)) next();
    },
    // on his knees beside you, both hands on it
    tend: function (dt) {
      const p = J.lead, P = me(), T = VT(), s = T.state(P), down = s !== "ok"; T.care(P, 2);
      if (walksOff(dt)) { if (J.was === "down" || J.off > 9) { tell(p, "down"); end("walks off", 45); STATS.refused++; return; } }
      if (hyp(p.pos, P.pos) > 1.6) { go(p, P.pos, down ? RUN : 3.4, dt, 0.9); return; }
      stopWalk(p); if (!p._rKneel) { stand(p); face(p, P.pos); } kneel(p, down);
      if (T.blood(P) < GRAVE_BLOOD || (P.hp < (P.maxHp || 200) * GRAVE_HP && !J.wraps && T.bleedRate(P) > 0) || (T.peek(P) && (T.peek(P).critical || T.peek(P).collapsed))) J.grave = true;
      if (!down && J.still < 0.7) return;
      if (T.bandaging(P) >= 0) return;
      if (T.bleedRate(P) > 0.0006 && J.wraps < 5) { if (T.bandage(p, P, { roll: true, durMul: 0.75 })) J.wraps++; else if ((J.miss = (J.miss || 0) + dt) > 4) J.wraps = 9; return; }
      P.hp = Math.max(P.hp, (P.maxHp || 200) * 0.24); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (s === "ko") T.bringRound(P);
      if (J.grave) { plan(); return; }
      STATS.tied++; tell(p, "tied"); end("tied off", 20);
    },
    // for what he called: he stays down there with you
    wait: function (dt) {
      const p = J.lead, P = me(), b = J.bird; VT().care(P, 2);
      if (walksOff(dt)) { tell(p, "down"); STATS.refused++; end("walks off", 60); return; }
      if (hyp(p.pos, P.pos) > 1.7) go(p, P.pos, 3.4, dt, 0.9); else { stopWalk(p); if (!p._rKneel) stand(p); kneel(p, VT().state(P) !== "ok"); }
      if (b) {
        if (b.is === "waits") { b.seen = true; J.to = birdDoor(b); J.next = "aboard"; tell(p, "here"); to("lift"); }
        else if (b.is === "lost" || J.t > 100) { J.bird = null; AWAY.push(b); J.noAir = true; plan(); }
        return;
      }
      const e = J.amb, left = e ? hyp(e.pos, P.pos) : 0; if (e && (J.ambD == null || left < J.ambD - 3)) { J.ambD = left; J.ambT = clock; }
      // (wedged somewhere on its way for twenty seconds: nobody goes on waiting for it)
      if (!e || e.dead || e.player || J.t > 90 || (e.state !== "work" && clock - J.ambT > 20)) { J.amb = null; J.noAmb = true; plan(); return; }
      if (e.state !== "work") forYou(e);      // (it stops at the nearest kerb it can drive to: they carry you from here to there)
      if (hyp(e.pos, P.pos) < 140 && (e.state === "work" || (Math.abs(e.v || 0) < 0.3 && J.t > 4 && hyp(e.pos, P.pos) < 30))) {
        CBZ.cityEmergencyLend(e, true); e.v = 0; if (CBZ.cityWakeCar) safe(function () { CBZ.cityWakeCar(e); });
        if (!safe(function () { return B().seatFor(e); }, null)) { if ((J.miss2 = (J.miss2 || 0) + dt) > 5) { lend(e); J.amb = null; J.noAmb = true; plan(); } return; }
        const m = hire("paramedic", e.pos); if (m) { safe(function () { B().load(m, e, "driver"); }); J.driver = m; e.npcDriver = m; }
        J.car = e; seatSpot(); J.next = "seat"; tell(p, "here"); to("lift");
      }
    },
    // over his shoulder
    lift: function (dt) {
      const p = J.lead, P = me(); VT().care(P, J.t < 1 ? 2 : 3); drivers();
      if (J.next === "bed" && !J.to) J.to = doorIn();
      if (walksOff(dt)) { tell(p, "down"); STATS.refused++; end("walks off", 60); return; }
      kneel(p, false); p.controlled = true;
      if (hyp(p.pos, P.pos) > 2.6) { go(p, P.pos, 3.4, dt, 0.9); if (J.t > 12 && clock - ((p._rGo || {}).t || 0) > 5 || J.t > 45) next(); return; }      // (from the hospital's door it is a way; he is given up when he gets no nearer)
      stopWalk(p); stand(p);
      if (J.t < 0.45) return;
      const S = safe(function () { return V().carry(p, body(), { far: 2.8, noStruggle: true }); }, null);
      if (S) { J.S = S; J.way = null; J.push = 0; to("haul"); } else if (J.t > 5) { if (++J.lost > 3) end("cannot lift", 20); else to("lift"); }
    },
    haul: function (dt) {
      const p = J.lead, P = me(), S = J.S; VT().care(P, S && !S.done && (S.phase === "hold" || S.phase === "drive") ? 3 : 2); drivers();
      // (in the flat already, and twice he gets no hold of you, between the bed and the wall: then it is done where you lie. He had lifted
      // and let go nine times, and given up)
      if ((!S || S.done) && J.next === "bed" && J.H && J.H.hush && indoors(P.pos) && hyp(P.pos, J.H.flat || J.H.door) < 14 && (J.slip = (J.slip || 0) + 1) > 1) { J.S = null; J.next = "floor"; J.lost = 0; to("floor"); return; }
      if (!S || S.done) { J.S = null; if (++J.lost > 5) end("dropped", 10); else to("lift"); return; }
      if (S.phase !== "hold") { if (J.t > 9) { V().release(S, "set"); J.S = null; to("lift"); J.lost++; } return; }
      if (!hinted) { hinted = true; note(CBZ.touchMode ? "Hold the stick to be put down." : "Hold a movement key to be put down.", 3.5); }
      J.push = pushing() ? J.push + dt : 0;
      if (J.push > 0.9) { tell(p, "down"); STATS.refused++; end("put me down", 60); return; }
      if (J.next === "bed") findBed();
      if (J.next === "aboard" && J.bird) {
        const b = J.bird; if (b.is === "lost" || J.all - (b.at || (b.at = J.all)) > 110) { V().release(S, "set"); J.S = null; AWAY.push(b); J.bird = null; J.noAir = true; to("again"); return; }
        // (not half way down the stairs: the way is a new one then, and it began with going up again)
        if (b.is === "waits" && !b.seen && Math.abs(p.pos.y - b.pad.y) < 1 && (!indoors(p.pos) || hyp(p.pos, J.to) < 1.2)) { b.seen = true; J.to = birdDoor(b); J.way = null; J.stuck = 0; tell(p, "here"); }
        if (!b.seen && hyp(p.pos, J.to) < 1.2) {
          // still a long way off: nobody stands there half a minute with a man on his shoulder. Down, and a hand on the wound
          if (hyp(b.c.pos, b.pad) > 90 || b.c.pos.y - b.pad.y > 45) { V().release(S, "set"); J.next = "wait"; to("set"); return; }
          stand(p); face(p, b.c.pos); return;
        }
      }
      const r = J.down || J.next === "floor" ? "there" : walkOn(S, p, dt);
      if (r === "there") { if (putDown(S, p, dt)) to("set"); }
      else if (r === "stuck") { if (J.next === "bed" && J.bed) { if (indoors(p.pos) && hyp(p.pos, J.to) < 10) J.bad.push(J.bed); J.bed = null; J.to = doorIn(); J.way = null; J.stuck = 0; if (++J.lost > 4) J.next = "floor"; } else { V().release(S, "set"); J.S = null; if ((J.wedged = (J.wedged || 0) + 1) > 2) { if (J.bird) { AWAY.push(J.bird); J.bird = null; J.noAir = true; } else if (J.car) J.bad.push(J.car); free2(); J.wedged = 0; J.to = null; } to("again"); } }
    },
    // (they did not get through: once more from here, and only then another way)
    again: function () { VT().care(me(), 2); if (J.t < 1) return; if (J.to && (J.bird || (J.car && !J.car.dead))) { J.way = null; J.stuck = 0; to("lift"); } else if (++J.lost > 6) end("no way out", 20); else plan(); },
    set: function () {
      VT().care(me(), 3); drivers(); stand(J.lead);
      if (J.S && !J.S.done && J.t < 1.6) return; J.S = null; to(J.next);
    },

    /* ---- the car ---- */
    seat: function () {
      const c = J.car, P = me(); VT().care(P, 3); doorOpen();
      if (!c || c.dead || (c.player && P._vehicle !== c)) { free2(); plan(); return; }
      if (!J.driver || !fit2(J.driver)) J.driver = J.lead;
      if (P._vehicle === c) { to("board"); return; }
      c.npcDriver = J.driver; c.ai = false; c.v = 0;
      if (hyp(P.pos, c.pos) > 6) { to("lift"); return; }
      P._kdGrace = 1; if (J.seat && CBZ.cityRideVehicle(c, J.seat, { quiet: true })) { to("board"); return; }
      if (J.t > 0.6) { seatSpot(); if (!J.seat || J.t > 2) { J.bad.push(c); c.npcDriver = null; free2(); plan(); } }
    },
    board: function (dt) {
      const c = J.car, P = me(); VT().care(P, 3);
      if (!ride()) return;
      if (!J.driver || !fit2(J.driver)) J.driver = J.lead;      // (down before he was at the wheel: the one beside you drives)
      drivers(); const d = J.driver, in1 = inSeat(d, c, "driver");
      if (!in1) { if (J.t > 14 && !d._cbzArc && B().load) { free1(d); c.npcDriver = null; safe(function () { B().load(d, c, "driver"); }); c.npcDriver = d; } 
        if (J.t > 22) {
          // (he does not get there: who is with you moves over to the wheel)
          if (d === J.lead || J.swap || !fit2(J.lead) || hyp(J.lead.pos, c.pos) > 8) { end("nobody at the wheel", 10); return; }
          J.swap = true; safe(function () { B().alight(d, { silent: true }); }); free1(J.lead); c.npcDriver = J.driver = J.lead; J.dT = clock + 1.6; J.t = 0;
        }
        return;
      }
      if (J.lead !== d && !inSeat(J.lead, c) && fit(J.lead) && (J.lead._cbzArc ? J.t < 15 : J.t < 10 && safe(function () { return B().seatFor(c); }, null))) { if (!J.lead._cbzArc && (J.askT || 0) < clock) { J.askT = clock + 1.2; safe(function () { B().board(J.lead, c, { role: "guard", run: true }); }); } return; }
      // whoever else is with you gets in as well, as long as there is a seat
      if (J.t < 10 && !J.amb) {
        let more = false;
        for (const q of CBZ.cityPeds || []) {
          if (!q || q === d || q === J.lead || q.dead || !q.pos || hyp(q.pos, c.pos) > 14 || Math.abs(q.pos.y - c.pos.y) > 2 || (J.men.indexOf(q) < 0 && !(q.companion || q.recruited || q.gang === "player" || (q._protUnit && yours(q)))) || !fit2(q) || (q._cbzSeat && !q._cbzArc)) continue;
          if (!q._cbzArc) { if (!q._cbzSeat && (q._rAskT || 0) < clock && safe(function () { return B().seatFor(c); }, null)) { q._rAskT = clock + 4; safe(function () { B().board(q, c, { role: "crew", run: true }); }); } }
          if (q._cbzArc) more = true;
        }
        if (more) return;
      }
      c.npcDriver = d; d.inCar = c; d._cbzDriving = { car: c, rescue: true }; c.ai = true; c.parked = false; c.pullover = 0; c.abandoned = false; if (!J.H.hush) J.H = CBZ.cityHospitalFor(c.pos.x, c.pos.z) || J.H;
      const k = CBZ.cityKerbSpot ? safe(function () { return CBZ.cityKerbSpot(J.H.step.x, J.H.step.z, { reach: 90, ignore: c }); }, null) : null;
      J.goal = k && hyp(k, J.H.step) < 60 ? { x: k.x, z: k.z } : { x: J.H.step.x + J.H.step.out.x * 7, z: J.H.step.z + J.H.step.out.z * 7 };
      route(); tell(J.lead === d ? d : J.lead, "go"); to("drive");
    },
    drive: function (dt) {
      const c = J.car, P = me(); VT().care(P, 3);
      const d = c && c.pos ? hyp(c.pos, J.goal) : 1e9, v = Math.abs(c ? c.v || 0 : 0), rd = c && c._routeDrive;
      if (P._vehicle !== c) { if (hyp(P.pos, J.H.step) < 45) { J.next = "bed"; J.to = null; outOf(); to("out"); } else { STATS.refused++; end("got out", 45); } return; }
      if (!ride()) return;
      if (!J.driver || J.driver.dead || J.driver.ko > 0) { end("driver down", 4); return; }
      if (v < 3) roomFor(c, dt);
      if (d < 6.5 || (rd && rd.arrived && d < 30 && v < 1) || (d < 26 && v < 0.4 && J.t > 4 && (J.slow = (J.slow || 0) + dt) > 2.5)) { halt(c); J.next = "bed"; J.to = null; outOf(); to("out"); return; }
      // he has not got three metres further in six seconds, twice: the car is no good to you, out of it and into the next. (By its speed
      // it was driving: it flickered while he pushed at the car in front, and you would have lain there for good)
      const a = J.cAt; if (!a || hyp(c.pos, a) > 3) J.cAt = { x: c.pos.x, z: c.pos.z, t: clock, n: 0 };
      else if (clock - a.t > 6 && !J.amb) { a.t = clock; if (++a.n > 1 && J.bad.length < 5) { halt(c); J.bad.push(c); tell(J.driver, "box"); J.cAt = null; J.over = true; outOf(); to("out"); return; } route(); }
      if (v < 0.5) J.slow2 = (J.slow2 || 0) + dt; else J.slow2 = 0;
      if (!rd || J.slow2 > 7) { J.slow2 = 0; if (++J.lost > 9) { halt(c); outOf(); J.next = "bed"; J.to = null; to(hyp(c.pos, J.H.step) < 140 ? "out" : "left"); return; } route(); }
    },
    left: function () { end("could not get there", 10); },
    column: function (dt) {
      const M = CBZ.motorcade, P = me(); VT().care(P, 3);
      if (!J.rolled) {
        P._kdGrace = 1; if (!(P._vehicle === J.car || M._boardPlayer())) { if (J.t > 2) { J.bad.push(J.car); J.car = null; J.to = null; J.noAir = true; J.S = null; to("again"); } return; }
        const H = J.H; J.goal = { x: H.step.x + H.step.out.x * 7, z: H.step.z + H.step.out.z * 7 }; J.rolled = M.run({ principal: "player", to: J.goal, name: "the hospital" });
        if (!J.rolled) { end("column would not roll", 10); return; }
        for (const p of J.men) if (p !== J.driver) { free(p); }
        return;
      }
      if (P._vehicle === J.car && !(hyp(J.car.pos, J.H.step) < 60 && Math.abs(J.car.v || 0) < 0.5 && J.t > 8)) {
        // (inside the grounds it does not drive off: out, and the people there see to you)
        J.idle = Math.abs(J.car.v || 0) < 0.3 ? (J.idle || 0) + dt : 0; if (J.idle > (J.aboard ? 3 : 45) || J.t > 300) { outOf(); end("column lost", 1); } return;
      }
      if (hyp(P.pos, J.H.step) > 70) { end("got out", 45); return; }
      // the agent who sat beside you carries you in; then whoever of yours stands there; then an orderly
      const c = J.car, by = c && (CBZ.cityPeds || []).find(function (p) { return p && p._cbzSeat && !p._cbzArc && inSeat(p, c) && p !== wheelman(c) && yours(p) && fit2(p); });
      J.car = null; J.next = "bed"; J.to = null; if (P.driving && CBZ.cityVehicleGetOut) CBZ.cityVehicleGetOut(); J.lead = by || around(25)[0] || orderly(); if (!J.lead) { end("nobody there"); return; } J.men = [J.lead]; if (!J.lead._rHired) claim(J.lead); to("out");
    },

    /* ---- the helicopter ---- */
    aboard: function () {
      const b = J.bird, P = me(); VT().care(P, 3);
      if (!b || !b.c || b.c.destroyed) { J.bird = null; J.noAir = true; plan(); return; }
      b.c.rotorRate = Math.max(b.c.rotorRate || 0, 24);
      if (!P._aircraft) {
        if (J.asked && J.t < 7) return; J.asked = true; P._kdGrace = 1;
        const ok = b.rec ? CBZ.cityBoardMilitaryVehicle && CBZ.cityBoardMilitaryVehicle(b.rec) : CBZ.airBoard(b.c, { pax: true, now: true });
        if (b.rec) b.rec._crewFlies = true;
        if (!ok || J.t > 7) { J.noAir = true; AWAY.push(b); J.bird = null; plan(); } return;
      }
      b.c = P._aircraft; flown(b.c); sitBy(J.lead, b.c);
      b.fly = CBZ.airFlyTo({ to: { x: b.there.x, z: b.there.z }, onLanded: function () { b.is = "there"; }, onFail: function () { if (b.is !== "there") b.is = "lost"; } });
      if (!b.fly) { end("would not fly", 5); return; }
      b.is = "flies"; tell(J.lead, "go"); if (b.pres && CBZ.cityPhoneNotify) safe(function () { CBZ.cityPhoneNotify({ app: "news", from: "Breaking", text: "The President has been flown to hospital." }); });
      to("fly");
    },
    fly: function () {
      const b = J.bird, P = me(); VT().care(P, 3);
      if (b.is === "there") {
        if (P._aircraft) { if (!b.out) { b.out = true; CBZ.cityPlayerAircraftExit(); } else if (J.t > 400) end("stuck aboard"); return; }
        if (J.lead._rSeat) { const q = { x: P.pos.x + 0.9, z: P.pos.z + 0.9 }; unseat(J.lead, q); }
        J.next = "bed"; J.to = null; if (!J.H.hush) J.H = CBZ.cityHospitalFor(P.pos.x, P.pos.z) || J.H; birdAway(J); J.bird = null; to("out");
      } else if (b.is === "lost" || !P._aircraft) { if (J.lead._rSeat) unseat(J.lead, { x: P.pos.x + 1, z: P.pos.z + 1 }); end("flight over", 10); }
    },

    /* ---- and in ---- */
    out: function (dt) {
      const P = me(); VT().care(P, 3);
      if (P.driving || P._aircraft || P._doorArc) { if (J.t > 6 && CBZ.cityExitVehicle) { CBZ.cityExitVehicle(); J.t = 3; } return; }
      // whoever drove you carries you in, when the other one did not get aboard: your man, or the paramedic
      const D = J.driver, dc = J.amb || J.car; if (D && D !== J.lead && fit2(D) && hyp(D.pos, P.pos) < 12 && (J.lead.dead || hyp(J.lead.pos, P.pos) > 30)) { J.lead = D; if (dc && dc.npcDriver === D) dc.npcDriver = null; if (J.men.indexOf(D) < 0) J.men.push(D); }
      J.left = dc; J.leftT = clock + 1;
      for (const p of J.men) if (p._cbzSeat && !p._cbzArc && (p._rOutT || 0) < clock) { p._rOutT = clock + 2; p._cbzDriving = null; safe(function () { B().alight(p, { silent: true }); }); }
      if (J.t < 0.8) return;
      const here = function (q) { return q._rHired || hyp(q.pos, P.pos) < 60; };
      let p = J.lead; if (p.dead || J.t > 9 || !here(p)) p = null;      // (no seat for him: he stayed where you took off)
      if (p && !p._cbzSeat && !p._cbzArc && fit2(p)) { p.inCar = null; if (J.over) { J.over = false; free2(); J.to = null; J.way = null; plan(); return; } tell(p, J.H.hush && J.H.of !== "crew" ? "home" : "in"); to("lift"); return; }
      if (!p) { p = J.men.find(function (q) { return fit2(q) && !q._cbzSeat && here(q); }) || orderly(); if (!p) { end("nobody there", 5); return; } if (J.men.indexOf(p) < 0 && !p._rHired) { claim(p); J.men.push(p); } J.lead = p; J.t = 0; }
    },
    bed: function (dt) {
      const P = me(), b = J.bed; VT().care(P, 3); if (!b) { stand(J.lead); to("floor"); return; }
      const clear = offPath(J.lead, P.pos, safe(function () { return CBZ.propEntryPoint(b); }, null), dt);
      if (P._propBed !== b && hyp(P.pos, b) > 3.5) { J.bed = J.to = null; to("lift"); return; }
      // (you see yourself lie there from the open side of the bed, over its foot: the curtain hangs on the other)
      if (P._propBed === b && CBZ.cam && (J.camT = (J.camT || 0) + dt) < 1.3) {
        const e = safe(function () { return CBZ.propEntryPoint(b); }, null); if (e && !J.eye) { const s = Math.max(0.3, hyp(e, b)); J.eye = { a: Math.atan2((e.x - b.x) / s - (b.hx || 0) * 0.9, (e.z - b.z) / s - (b.hz || 0) * 0.9) }; }
        if (J.eye) lookAt(dt);
      }
      if (P._propBed === b && CBZ.moves && CBZ.moves.posture(P) === "lie") { to("doctor"); return; }
      if (P._propBed === b && J.t < 8) return;
      if (P._propBed !== b && (clear || J.t > 2.5) && (J.askT || 0) < clock) { J.askT = clock + 1; P._propSleepS = { back: true, flat: true, fold: false, vary: 0.5, phase: 1 }; if (!safe(function () { return CBZ.propSleep(P, b, { lieOnly: true }); }, false) && J.t > 3) { J.bed = null; } }
      if (J.t > 9) J.bed = null;
    },
    // (a clinic with no bed free: where he put you down)
    floor: function () { to("doctor"); J.noBed = true; },
    doctor: function (dt) {
      const P = me(), T = VT(), q = J.bed || P.pos; T.care(P, 3); if (!J.H.hush) drift(); else if (!J.doc) { ringing(dt, q); return; }
      if (!J.doc) { J.doc = doctor(q) || J.lead; J.docT = 0; }
      const D = J.doc; if (J.H.hush) { quack(dt, D, q); return; }
      if (D !== J.lead && !D.dead) { if (go(D, bedside(q, D), 2.6, dt, 0.35) > 0.9 && J.t < 14) { if (J.bed && P._propBed !== J.bed) leaves(); return; } stopWalk(D); stand(D); face(D, q); }
      if (!J.docT) tell(D, D === J.lead ? "hold" : "Lie still. I can close that.", 2.6);
      if (D.char && !D.char.pose && D !== J.lead) D.char.pose = "tend";
      J.docT += dt; const m = P.maxHp || 200; P.hp = Math.min(m, P.hp + m * dt / 7); if (T.bleedRate(P) > 0.0006) T.dress(P, { blood: 0.1 });
      if (J.bed && P._propBed !== J.bed && J.docT < 6) { leaves(); return; }
      if (J.docT < 7) return;
      if (D.char && D.char.pose === "tend") D.char.pose = null;
      const pres = president(), stars = g.wanted | 0; CBZ.cityPlayerMended();
      if (pres && stars && CBZ.cityWantedReset) { CBZ.cityWantedReset(); if (CBZ.cityPoliceGrace) CBZ.cityPoliceGrace(25); }
      const bill = pres ? 0 : CBZ.cityHospitalBill(stars);
      if (D !== J.lead) tell(D, "You lost a lot of blood. Get up slowly.", 3);
      note(pres ? "Patched up." : bill > 0 ? "Patched up. The hospital took $" + bill + "." : "Patched up. You couldn't pay, so the hospital ate it.", 3.2);
      const L = J.lead; if (L !== D) setTimeout(function () { tell(L, "bye"); }, 2600);
      STATS.treated++; end("treated", 8);
    },
  };
  /* ---- HE WHO ASKS NOTHING ---- */
  // you got up and went, or you did not lie there long enough
  function gone(dt) {
    const P = me(); if (J.bed) { if (P._propBed === J.bed) return false; leaves(); return true; }
    if (!walksOff(dt)) return false; tell(J.lead, "down"); STATS.refused++; end("walks off", 45); return true;
  }
  // until he is there the one who brought you has his hands on the wound
  function ringing(dt, q) {
    const p = J.lead, P = me(), by = places(q).a; if (gone(dt)) return;
    if (!J.bed && J.t < 1.5 && indoors(P.pos)) lookAt(dt);      // (on the bare floor of a room, in a corner as a rule: the lens was at the wall and you were not in the picture)
    if (J.host && !J.host.dead && J.host._rHome) { J.doc = J.host; J.docT = 0; J.t = 0; return; }
    if (!p._rHired && fit(p)) { if (hyp(p.pos, by) > 0.8 && !p._rKneel) go(p, by, 2, dt, 0.3); else { stopWalk(p); kneel(p, true); } }
    if (J.t > 5 && !J.said) { J.said = true; tell(p, "wait"); }
    if (clock < J.rung + RING || J.t < 3) return;
    if ((J.docAsk || 0) < clock) { J.docAsk = clock + 0.8; J.doc = doctor(q); if (J.doc) { J.docT = 0; J.t = 0; return; } }
    if (clock > J.rung + RING + 35 && J.t > 20) { J.doc = p; J.docT = 0; J.t = 0; tell(p, "self"); }
  }
  function quack(dt, D, q) {
    const P = me(), T = VT(), p = J.lead, self = D === p; if (gone(dt)) return;
    if (!self && D.dead) { J.host = null; J.doc = null; J.rung = clock; J.said = false; return; }
    if (!self && !J.docT) {
      if (O() && (J.doorT = (J.doorT || 0) - dt) <= 0) { J.doorT = 0.2; const y = D.group.rotation.y, x = D.pos.x + Math.sin(y) * 1.1, z = D.pos.z + Math.cos(y) * 1.1; O().pushFront(x, z, D.pos.y, 2); O().openDoorAt(x, z, D.pos.y, 1.4); }
      const d = hyp(D.pos, q), by = bedside(q);
      if (d < 4.5 && !J.room && Math.abs(D.pos.y - (q.y || 0)) < 1) { J.room = (!by.across && aside(q, D)) || { x: p.pos.x, y: p.pos.y, z: p.pos.z }; tell(D, D._rHome ? "I have him. Did anybody see you come in?" : "Where's he hit? Let me see.", 2.6); }
      if (J.room && !p._rHired && fit(p)) go(p, J.room, 1.8, dt, 0.25); else if (!p._rKneel && fit(p)) kneel(p, true);
      // (he lets the other one step back first; and where he gets no nearer to it he kneels down there)
      if (J.room && J.t0 == null) J.t0 = J.t; if (J.room && J.t - J.t0 < 2.5 && hyp(p.pos, by) < 0.9) { stopWalk(D); stand(D); face(D, q); return; }
      const left = go(D, by, 3, dt, 0.3); if (left < (J.near == null ? 1e9 : J.near) - 0.1) { J.near = left; J.nearT = clock; }
      if (left > 0.8 && !(left < 1.4 && clock - J.nearT > 2)) { if (J.t > 60) { leave(D, J.H); J.hired = J.hired.filter(function (o) { return o !== D; }); J.doc = p; J.docT = 0; J.t = 0; tell(p, "self"); } return; }
      stopWalk(D); stand(D);
    }
    if (!self && !p._rHired && fit(p)) { if (J.room && hyp(p.pos, J.room) > 0.32 && J.docT < 4) go(p, J.room, 1.8, dt, 0.25); else { stopWalk(p); stand(p); face(p, q); } }
    const low = onFloor() || self, was = J.docT, at = function (t) { return was < t && J.docT >= t; };
    if (!self && hyp(D.pos, bedside(q)) > 0.5 && J.docT < 2.5) go(D, bedside(q), 1.6, dt, 0.3);      // (the other one is out of her way by now: right up to you)
    else if (low) kneel(D, true); else { face(D, q); if (D.char && !D.char.pose) D.char.pose = "tend"; }
    J.docT += dt; const m = P.maxHp || 200; P.hp = Math.min(m, P.hp + m * dt / 12); if (T.bleedRate(P) > 0.0006) T.dress(P, { blood: 0.1 });
    if (!self && at(1)) tell(D, "This is going to hurt. Hold him down.", 2.6);
    if (!self && at(6)) tell(D, "That's the worst of it. Breathe.", 2.4);
    if (J.docT < 11) return;
    if (D.char && D.char.pose === "tend") D.char.pose = null; kneel(D, false);
    CBZ.cityPlayerMended();
    if (self) { note("Patched up, as well as " + first(p) + " could.", 3.2); STATS.tied++; }
    else {
      const you = Math.min(FEE, Math.max(0, Math.floor(g.cash || 0))), rest = FEE - you; if (you) CBZ.city.addCash(-you); if (rest) p.cash = Math.max(0, (p.cash || 0) - rest); D.cash = (D.cash || 0) + FEE;
      tell(D, "It's closed. Two thousand, cash. " + (D._rHome ? "You were never here." : "I was never here."), 3.2);
      note("Patched up. " + (you === FEE ? "The doctor took $2,000 in cash." : you ? "You had $" + you + ". " + first(p) + " paid the rest." : first(p) + " paid the doctor."), 3.4);
      if (rest) setTimeout(function () { tell(p, "hrest"); }, 2400); STATS.treated++;
    }
    const bye = J.H.here ? "gbye" : "hbye"; setTimeout(function () { tell(p, bye); }, 5200); end("treated", 8);
  }
  // from which side you can be seen lying there: no wall close by, nobody in front of the lens (between two mattresses it stood at your feet)
  function lookAt(dt) {
    if (!J.eye) J.eye = { a: CBZ.cam.yaw }; if (!J.eye.ok) { J.eye.ok = true; J.eye.a = roomToSee(J.eye.a); }
    if (CBZ.lerpAngle) { CBZ.cam.yaw = CBZ.lerpAngle(CBZ.cam.yaw, J.eye.a, 1 - Math.pow(0.01, dt)); CBZ.cam.pitch += ((J.bed ? 0.42 : 0.6) - CBZ.cam.pitch) * Math.min(1, dt * 4); }
  }
  function roomToSee(a0) {
    const b = J.bed, P = me().pos, o = b ? { x: b.x - (b.hx || 0) * 0.9, z: b.z - (b.hz || 0) * 0.9 } : P, y = b ? (b.top || 0) + 0.3 : P.y + 0.5, D = 2.2, ck = Math.cos(0.42), sk = Math.sin(0.42); let best = a0, w = -1e9;
    for (let k = 0; k < 12; k++) {
      const a = a0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.5, x = Math.sin(a) * ck, z = Math.cos(a) * ck, e = new THREE.Vector3(o.x + x * D, y + sk * D, o.z + z * D);
      if (CBZ.camPullback) CBZ.camPullback(o.x, y, o.z, e, 0.25, 0.05); const d = Math.hypot(e.x - o.x, e.y - y, e.z - o.z); let s = d - Math.abs(a - a0) * 0.35;
      if (b) s -= Math.max(0, (x * (b.hx || 0) + z * (b.hz || 0)) / ck - 0.25) * 2;      // (not from over the pillow: the lens is in your own head there, and you see a blanket)
      for (const p of J.men.concat(J.host || [], J.doc || [])) { if (!p.pos) continue; const u = (p.pos.x - o.x) * x / ck + (p.pos.z - o.z) * z / ck, v = Math.abs((p.pos.x - o.x) * z / ck - (p.pos.z - o.z) * x / ck); if (u > 0 && u < d + 0.4 && v < 0.5) s -= 0.9; }
      if (s > w) { w = s; best = a; }
    }
    return best;
  }
  // who carried you stands where he let you down, between you and the bed: a step to the side, and only then you get in. (You had
  // walked into him eight times and stayed on the floor beside an empty bed)
  function offPath(p, a, e, dt) {
    if (!e || p.dead) return true; const x = e.x - a.x, z = e.z - a.z, l = Math.hypot(x, z); if (l < 0.5) { stand(p); return true; }
    const u = ((p.pos.x - a.x) * x + (p.pos.z - a.z) * z) / l, v = ((p.pos.x - a.x) * z - (p.pos.z - a.z) * x) / l; if (u < -0.5 || u > l + 0.6 || Math.abs(v) > 0.85) { stand(p); return true; }
    for (const k of v < 0 ? [-1, 1] : [1, -1]) { const q = { x: p.pos.x + z / l * (k * 1.05 - v), y: p.pos.y, z: p.pos.z - x / l * (k * 1.05 - v) }; if (CBZ.sweepCircle && CBZ.sweepCircle(p.pos, q, 0.3, p.pos.y + 0.3, p.pos.y + 1.6, {})) continue; go(p, q, 2, dt, 0.1); return false; }
    stand(p); return true;
  }
  // You lie a metre and a half in front of him, and a flat is not four wide: facing its side wall he put you down through it, in the
  // neighbour's. He turns to the nearest side that has room, and then lets you down
  function putDown(S, p, dt) {
    const y = p.group ? p.group.rotation.y : 0, q = p.pos;
    // (the wall by a ray from his chest: a swept circle leaves out what it touches to begin with, and with you on his shoulder he is right up
    // against it. Then the furniture; where that is on every side, any side without a wall will do)
    const wall = function (a) { return !!(CBZ.rayColliders && CBZ.rayColliders(q.x, q.y + 1, q.z, Math.sin(a) * 1.85, 0, Math.cos(a) * 1.85, 1, null, { any: true })); };
    const clutter = function (a) { return !!(CBZ.sweepCircle && CBZ.sweepCircle(q, { x: q.x + Math.sin(a) * 1.5, z: q.z + Math.cos(a) * 1.5 }, 0.28, q.y + 0.35, q.y + 1.5, {})); };
    if (!J.down) {
      J.down = { a: y, t: clock };
      pick: for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 16; k++) { const a = y + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.4; if (!wall(a) && (pass || !clutter(a))) { J.down.a = a; break pick; } }
    }
    const a = J.down.a; if (Math.abs(Math.atan2(Math.sin(a - y), Math.cos(a - y))) > 0.25 && clock - J.down.t < 2.5) { V().walk(S, S, p.pos.x + Math.sin(a) * 0.3, p.pos.z + Math.cos(a) * 0.3, 0.5, dt, a); return false; }
    J.down = null; V().release(S, "set"); return true;
  }
  const fit2 = function (p) { return p && !p.dead && !(p.ko > 0) && p.group && p.char; };
  // up before he is done, or shot off it: back down with you. Three times; he who wants to go goes
  function leaves() {
    const P = me(); if (hyp(P.pos, J.bed) > 2.6 || (J.relay || 0) > 3) { STATS.refused++; end("left the bed", 20); return; }
    if (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(P)) return;
    J.relay = (J.relay || 0) + 1; tell(J.doc || J.lead, "Stay down.", 1.6); J.askT = 0; to("bed");
  }
  function drift() { const p = J.lead; if (p && !p._verbS) { stand(p); if (J.bed) face(p, J.bed); } }
  // everybody who was with the car lets go of it
  function free1(p) { if (p && p._cbzSeat && B()) safe(function () { B().alight(p, { silent: true }); }); }
  function free2() {
    const c = J.car, d = J.driver; if (c && c.npcDriver === d) c.npcDriver = null; if (c) c._persist = c._persistWas;
    if (d && d !== J.lead) { if (d._rHired) { J.hired = J.hired.filter(function (q) { return q !== d; }); leave(d); } else { free1(d); free(d); J.men = J.men.filter(function (q) { return q !== d; }); } }
    if (J.amb) { lend(J.amb); J.amb = null; J.noAmb = true; } J.driver = null; J.car = null; J.seat = null;
  }
  const inSeat = function (p, c, id) { return !!(p && p._cbzSeat && p._cbzSeat.veh === c && !p._cbzArc && (!id || p._cbzSeat.id === id)); };
  // the one who drives runs ahead to the wheel
  function drivers() {
    const c = J.car, d = J.driver; if (J.next === "bed") return;      // (you are there: he had got out, and this sent him back to the wheel)
    // one of yours was quicker and sits at the wheel (your crew gets into your car by itself): then he drives. The one who
    // was to had stood at that door for twenty seconds, and they gave up
    const o = c && J.how !== "column" && CBZ.carSeats ? safe(function () { return CBZ.carSeats.occupant(c, "driver"); }, null) : null, at = o && o.ref;
    if (at && at !== d && at !== me() && !at.dead && inSeat(at, c, "driver") && yours(at)) { J.driver = at; c.npcDriver = at; if (J.men.indexOf(at) < 0) J.men.push(at); claimSeat(at); return; }
    if (J.how === "column" || !c || !d || d === J.lead && J.st !== "board" || d._cbzArc || inSeat(d, c, "driver") || d.dead) return;
    // as far as the door he goes like anybody else here, round walls and through doors. ("Get in" walks straight at the car: you lay in a
    // house, the car stood behind it, and he ran against the wall from inside for twenty seconds)
    if ((J.whT || 0) < clock) { J.whT = clock + 0.5; J.wh = safe(function () { const w = B().seatById(c, "driver"); return w ? c.group.localToWorld(new THREE.Vector3(w.outX, 0, w.outZ)) : null; }, null); }
    const s = J.wh, q = d.pos;
    if (s && (hyp(q, s) > 5 || (CBZ.rayColliders && CBZ.rayColliders(q.x, q.y + 1, q.z, s.x - q.x, 0, s.z - q.z, 1, null, { any: true })))) { d.controlled = true; go(d, { x: s.x, y: c.pos.y, z: s.z }, 4.6, DT, 0.6); return; }
    if ((J.dT || 0) > clock) return; J.dT = clock + 1.1; stopWalk(d);
    const was = c.npcDriver; c.npcDriver = null;
    safe(function () { return B().board(d, c, { slot: "driver", role: "driver", run: true }); });
    c.npcDriver = was || null;
  }
  function ride() { const P = me(), c = J.car; if (c && !c.dead && P._vehicle === c && !c.player) { if (J.driver && !J.driver.dead) c.npcDriver = J.driver; return true; } if (c && c.player) { end("yours to drive", 10); return false; } if (J.st === "board") { end("got out", 30); return false; } return true; }
  // everybody out at the end of the way: also who of yours had got into the back by himself. Nobody told him, and he sat there for good
  function emptyCar() {
    const c = J.left; if (!c || (J.leftT || 0) > clock) return; J.leftT = clock + 1.5; if (c === me()._vehicle) return;
    for (const q of safe(function () { return B().aboard(c); }, null) || []) if (!q._cbzArc && !q.restraint && !q.hostage && yours(q)) { q._cbzDriving = null; safe(function () { B().alight(q, { silent: true }); }); }
  }
  function doorOpen() { if (J.car && J.seat && B().door) safe(function () { B().door(J.car, J.seat, 1); }); }
  function route() { const c = J.car; safe(function () { CBZ.cityRouteDrive(c, { mode: "goto", goalX: J.goal.x, goalZ: J.goal.z, topV: 23, offRoadTopV: 9, stopDist: 3, allowOffRoad: true, dirty: true, heed: false }); }); }
  // whoever stands before the bumper goes to the side: a driver does not wait for him with you bleeding on the back seat
  function roomFor(c, dt) {
    const h = c.heading || 0, fx = Math.sin(h), fz = Math.cos(h); if (!CBZ.custody || !CBZ.custody.walk) return;
    for (const o of CBZ.cityPeds || []) {
      if (!o || !o.pos || o.dead || o.ko > 0 || o._cbzSeat || o._cbzArc || o._npcAttached || o._propSeat || o.restraint) continue;
      const a = o.pos.x - c.pos.x, b = o.pos.z - c.pos.z, f = a * fx + b * fz, s = a * fz - b * fx; if (Math.abs(f) > 8 || Math.abs(s) > 2.1 || Math.abs(o.pos.y - c.pos.y) > 1.5) continue;
      const k = s < 0 ? -3.4 : 3.4; CBZ.custody.walk(o, c.pos.x + fx * f + fz * k, c.pos.z + fz * f - fx * k, 3.4, dt, 0.3);
    }
  }
  function halt(c) { if (!c) return; if (CBZ.cityClearRouteDrive) safe(function () { CBZ.cityClearRouteDrive(c, false); }); c._routeDrive = null; c.ai = false; c.v = 0; c.vx = c.vz = 0; c.parked = true; }
  function outOf() { const P = me(); if (P._vehicle && CBZ.cityVehicleGetOut) CBZ.cityVehicleGetOut(); }
  function orderly() { if (J.H.hush) return null; const H = J.H, q = doorIn(); return q && CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen({ x: q.x, y: q.y, z: q.z }) && hyp(q, me().pos) < 6 ? null : hire("paramedic", q || H.step); }
  function doorIn() {
    const H = J.H || (J.H = CBZ.cityHospitalFor(me().pos.x, me().pos.z)), s = H.step, d = H.door, f = CBZ.floorAt ? +CBZ.floorAt(s.x, s.z) || 0 : 0; let y = (H.lot.building.baseY || 0) + 0.15; if (Math.abs(f - y) > 0.8) y = f;
    if (H.flat) { const D = H.flat, k = (D.side || 1) * 1.6; return { x: D.x + (D.runX ? 0 : k), y: D.floorY, z: D.z + (D.runX ? k : 0) }; }      // (inside his own door)
    return { x: d.x - s.out.x * 2.6, y: y, z: d.z - s.out.z * 2.6 };
  }
  /* ROUND THE BED. a: where you were put down from, b: across from it, f: the foot of it, then along it and a step back.
     A place counts when he gets to it. The doctor who waited there for you works from across; else he has your side, and
     whoever carried you goes out of his way. In a ward he stands across. */
  function places(b) {
    const y = b.y || 0, e = J.bed ? CBZ.propEntryPoint(b) : { x: b.x + 0.9, z: b.z }, k = Math.hypot(e.x - b.x, e.z - b.z) || 1, x = (e.x - b.x) / k, z = (e.z - b.z) / k, hx = J.bed ? b.hx : -z, hz = J.bed ? b.hz : x, l = (J.bed ? b.len || 2 : 1.8) / 2 + 0.55;
    const at = function (u, v) { return { x: e.x + x * u + hx * v, y: y, z: e.z + z * u + hz * v }; };
    return { a: at(0, 0), b: { x: 2 * b.x - e.x, y: y, z: 2 * b.z - e.z }, f: { x: b.x - hx * l, y: y, z: b.z - hz * l }, rest: [at(0, -1.2), at(1.1, -0.7), at(1.1, 0.7), at(0, 1.2)] };
  }
  const gets = function (a, q) { const w = way(a, q), e = w && w[w.length - 1]; return !!e && hyp(e, q) < 0.35; };
  function bedside(b) {
    if (!J.H.hush) { const q = places(b); return J.bed ? q.b : q.a; }
    return J.side && J.bed && hyp(J.side.of, b) < 0.3 ? J.side : places(b).a;
  }
  const onFloor = function () { return !J.bed || (J.bed.top || 0) - (J.bed.y || 0) < 0.45; };
  function aside(b, D) {
    const q = places(b), low = onFloor();      // (a mattress stops nobody: to the foot of it he went over your legs)
    for (const o of low ? [q.rest[0], q.rest[3], q.rest[1], q.rest[2], q.f] : [q.f].concat(q.rest)) if (!(D && hyp(D.pos, o) < 1.1) && gets(q.a, o)) return o;
    return null;
  }
  // he has heard you ring, and stands by the bed he uses for it
  function athome(b) {
    const i = ATHOME.findIndex(function (p) { return p === MAN && !p.dead && hyp(p.pos, b) < 14; }); if (i >= 0) { J.host = ATHOME.splice(i, 1)[0]; (J.hired = J.hired || []).push(J.host); return; }      // (you are back before he has had his coffee)
    const s = places(b), o = gets(s.a, s.b), q = o ? s.b : aside(b); if (!q || (CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen(q, { minDistance: 6 }))) return;
    const p = hire("medic on call", q, face1()); if (!p) return; J.host = MAN = p; p._rHome = true; if (o) J.side = Object.assign(q, { of: { x: b.x, z: b.z }, across: true }); stand(p); face(p, b); if (CBZ.wornKit) safe(function () { CBZ.wornKit.wear(p.char, "steth"); });
  }
  // a free bed on the emergency floor he can carry you to (its rooms are built as you come near)
  function findBed() {
    if ((J.bedT || 0) > clock) return; J.bedT = clock + 0.6; if (J.bed) { if (J.H.of === "doc" && !J.host) athome(J.bed); if (J.to && hyp(J.to, J.bed) < 2.2) return; J.bed = null; }      // (another one has you now, and was on his way to the door: he stopped there, and you lay twelve metres off)
    const l = J.H.lot, b0 = l.building, cx = b0.ox != null ? b0.ox : l.cx, cz = b0.oz != null ? b0.oz : l.cz, r = Math.max(b0.w || 30, b0.d || 30) / 2 + 1, p = J.lead; if (hyp(p.pos, J.H.door) > 34) return;
    if (flatOf(J.H)) { J.to = doorIn(); J.way = null; J.stuck = 0; } else if (J.H.block && !J.H.flat) return;      // (into the hall, and there he sees which door it is)
    // (a place of ours: any bed, a mattress on the floor, down here before up a stair; in a block only the one behind his own door)
    const H = J.H, from = H.flat || p.pos, far1 = function (b) { return hyp(b, from) + Math.abs((b.y || 0) - (H.flat ? H.flat.floorY : H.y || p.pos.y)) * 8; };
    const L = (CBZ.propBeds || []).filter(function (b) { return b && !b.occupant && Math.abs(b.x - cx) < r && Math.abs(b.z - cz) < r && J.bad.indexOf(b) < 0 && (H.hush ? (b.y || 0) < HIGH + 1 && !(b.len < 1.7) : b.kind === "hospital" && Math.abs((b.y || 0) - p.pos.y) < 1.4); }).sort(function (a, c) { return far1(a) - far1(c); });
    for (let i = 0; i < L.length && i < 5; i++) {
      const e = CBZ.propEntryPoint(L[i]); if (!e || e.ok === false) continue; const q = { x: e.x, y: L[i].y || 0, z: e.z }, w = way(p.pos, q);
      if (w && (!H.has || H.has(L[i], w))) { J.bed = L[i]; J.to = q; J.way = null; J.stuck = 0; if (H.of === "doc" && !(J.host && !J.host.dead)) athome(L[i]); return; }
    }
  }
  function doctor(q) {
    const at = [], E = CBZ.leave, H = J.H;
    /* ONE WHO ASKS NOTHING: in his own clothes, with his bag. He comes from the street, in at the door;
       to where you lie out there, from round a corner */
    const ring = function (s) { const p = hire(CBZ.FRONTIER ? "town doctor" : "medic on call", s, face1()); if (p) J.host = MAN = p; if (p && !CBZ.FRONTIER && CBZ.wornKit) safe(function () { CBZ.wornKit.wear(p.char, "medbag"); }); return p; };
    if (H.hush) {
      if (H.here) {
        for (let k = 0; k < 10; k++) {
          const a = (J.docK = (J.docK || 0) + 1) * 2.4, r = 44 - (J.docK % 5) * 5, s = { x: q.x + Math.sin(a) * r, y: 0, z: q.z + Math.cos(a) * r }; s.y = CBZ.floorAt ? +CBZ.floorAt(s.x, s.z) || 0 : q.y || 0;
          if (Math.abs(s.y - (q.y || 0)) < 1.6 && !indoors(s) && !(CBZ.cityWaterAt && CBZ.cityWaterAt(s.x, s.z)) && (!E || !E.unseen || E.unseen(s, { minDistance: 14 }))) return ring(s);
        }
        return null;
      }
      const o = H.step, s = { x: o.x, y: CBZ.floorAt ? +CBZ.floorAt(o.x, o.z) || 0 : 0, z: o.z };
      if ((!E || !E.unseen || E.unseen(s, { minDistance: 4 })) && way(s, bedside(q))) return ring(s);
      if (clock < J.rung + RING + 6) return null;
    }
    if (!H.hush) for (const p of CBZ.cityPeds || []) if (p && !p.dead && /^(doctor|nurse|surgeon|paramedic)$/i.test(p.job || "") && !p.vendor && !p._rescue && !p._ward && hyp(p.pos, q) < 22 && Math.abs(p.pos.y - (q.y || 0)) < 1.5) at.push(p);
    if (at.length) { at.sort(function (a, b) { return hyp(a.pos, q) - hyp(b.pos, q); }); const p = at[0]; claim(p); J.men.push(p); return p; }
    const me0 = me().pos;
    for (let r = 5; r <= 13; r += 2) for (let k = 0; k < 12; k++) {
      const s = { x: q.x + Math.sin(k * 0.52 + r) * r, y: q.y || 0, z: q.z + Math.cos(k * 0.52 + r) * r };
      if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(s.x, s.z) !== CBZ.cityNav.indoorLotAt(me0.x, me0.z)) continue;
      if (E && E.unseen && !E.unseen(s, { minDistance: 4 })) continue;
      if (way(s, bedside(q))) return H.hush ? ring(s) : hire("doctor", s);
    }
    return null;
  }
  const onStairs = function (p, w) { return !!w.pts && Math.abs(p.pos.y - w.y0) > 0.6 && Math.abs(p.pos.y - (J.to.y || 0)) > 0.6; };
  /* A CAR IN HIS WAY, the one that brought you as a rule, where no way is planned yet: round the corner
     of it that costs him least. A planned way knows the cars that stand there; he keeps to it, and one that
     rolled into it since is planned round (the two rules at once sent him left and right in a knot of five). */
  const cuts = (ax, az, bx, bz, hx, hz) => { let t0 = 0, t1 = 1; for (const [a, d, h] of [[ax, bx - ax, hx], [az, bz - az, hz]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(a) >= h) return false; continue; } let u = (-h - a) / d, v = (h - a) / d; if (u > v) { const k = u; u = v; v = k; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 >= t1) return false; } return true; };
  function roundCar(p, x, z) {
    for (const c of CBZ.cityCars || []) {
      if (!c.pos || Math.abs(c.pos.y - p.pos.y) > 2 || hyp(c.pos, p.pos) > 8 || Math.abs(c.v || 0) > 1.5) continue;
      const D = c._visualDims || c.dims || {}, hl = (D.length || 4.6) / 2, hw = (D.width || 1.9) / 2, s = Math.sin(c.heading || 0), k = Math.cos(c.heading || 0);
      const al = (p.pos.x - c.pos.x) * s + (p.pos.z - c.pos.z) * k, aw = (p.pos.x - c.pos.x) * k - (p.pos.z - c.pos.z) * s, bl = (x - c.pos.x) * s + (z - c.pos.z) * k, bw = (x - c.pos.x) * k - (z - c.pos.z) * s;
      const off = (l, w) => Math.max(Math.abs(l) - hl, Math.abs(w) - hw), m = Math.max(0.02, Math.min(0.45, off(al, aw) - 0.03, off(bl, bw) - 0.03)); if (off(bl, bw) < 0 || !cuts(al, aw, bl, bw, hl + m, hw + m)) continue;
      let best = null, bd = 1e9;
      for (const u of [1, -1]) for (const v of [1, -1]) { const l = u * (hl + 0.7), w = v * (hw + 0.7), d0 = Math.hypot(l - al, w - aw), d = d0 + Math.hypot(l - bl, w - bw) + (d0 < 0.2 ? 60 : 0) + (cuts(al, aw, l, w, hl + m, hw + m) ? 40 : 0) + (cuts(l, w, bl, bw, hl + m, hw + m) ? 4 : 0); if (d < bd) { bd = d; best = { x: c.pos.x + l * s + w * k, z: c.pos.z + l * k - w * s, id: u * 2 + v }; } }
      return best;
    }
    return null;
  }
  // him with you on his shoulder, one step further: "go" | "there" | "stuck"
  // THROUGH THE MIDDLE OF HIS DOOR: the way knows the next corner, which lies a little to the side, and with you on his shoulder
  // he walked into the frame and stood there
  function thru(pts, from) {
    const D = J.H && J.H.flat; if (!D || !pts) return pts; const s = function (q) { return D.runX ? q.z - D.z : q.x - D.x; }, u = function (q) { return D.runX ? q.x - D.x : q.z - D.z; };
    for (let i = 0; i < pts.length; i++) {
      const a = i ? pts[i - 1] : from, b = pts[i], sa = s(a), sb = s(b); if (sa * sb >= 0 || Math.abs((b.y || 0) - D.floorY) > 1.2 || Math.abs(u(a) + (u(b) - u(a)) * sa / (sa - sb)) > 0.9) continue;
      const g = function (v) { return { x: D.x + (D.runX ? 0 : v), y: b.y, z: D.z + (D.runX ? v : 0), mid: true }; }, d = sa > 0 ? 0.75 : -0.75;
      return pts.slice(0, i).concat(g(d), g(-d), pts.slice(i));
    }
    return pts;
  }
  function walkOn(S, p, dt) {
    const q = J.to; if (!q) return "stuck"; const d = hyp(p.pos, q), dy = Math.abs(p.pos.y - (q.y || 0));
    if (d < (J.next === "seat" || J.next === "column" ? 0.75 : J.next === "aboard" ? 0.9 : 0.5) && dy < 1.2) return "there";
    const w = J.way;
    if (!w || hyp(w.q, q) > 1 || (J.stuck > 2.2 && !w.again && !onStairs(p, w))) {
      const near = d < 70 && (dy > 0.9 || indoors(p.pos) || indoors(q) || d < 34);
      if (near && O() && O().mayPlan && !O().mayPlan()) { stand(p); return "go"; }      // (one way is looked for at a time: his turn comes in a quarter of a second)
      J.way = { q: { x: q.x, z: q.z }, pts: near ? thru(way(p.pos, q), p.pos) : null, i: 0, at: clock, y0: p.pos.y, again: !!w && J.stuck > 2.2 };
      // (no way found twice from the same spot: he goes on counting, or he would stand there for good)
      J.blind = J.way.pts || !near ? 0 : (J.blind || 0) + 1; if (J.blind < 2) { J.best = 1e9; J.stuck = w && J.stuck > 2.2 ? 0.5 : 0; }
    }
    const W = J.way; let x = q.x, z = q.z;
    // (an arm short of the bed with a night table in the way: that is at the bed. He walked up and down before it for forty seconds and laid you on the floor)
    // (and in a flat with no bed, as far in as it goes)
    if (J.next === "bed" && J.stuck > (J.bed ? 0.5 : 1.5) && d < 1.5 && dy < 1.2 && W.pts && W.i >= W.pts.length - 1 && (J.bed || indoors(p.pos))) return "there";
    if (W.pts && W.pts.length) {
      // (your legs are a metre in front of him: on a landing they are at the wall before he is at the turn. Near
      // enough, then. Only there: in front of a doorway it took him past the opening and into the wall beside it)
      const turning = (i) => { for (let k = i - 1; k <= i + 1; k++) if (W.pts[k] && W.pts[k].stair) return Math.abs(p.pos.y - (W.pts[i].y || 0)) < 0.5; return false; };
      while (W.i < W.pts.length - 1 && hyp(p.pos, W.pts[W.i]) < (W.pts[W.i].mid ? 0.28 : J.stuck > 0.4 && turning(W.i) ? 1.4 : W.pts[W.i].stair ? 0.4 : 0.55)) { W.i++; J.best = 1e9; J.stuck = 0; }
      // (and with you held out in front he comes no nearer than a metre to a wall: short of a corner right at one he takes the next
      // leg from where he is, if that one is free of walls. He hung at every such corner for four seconds)
      const c1 = W.pts[W.i], c2 = W.pts[W.i + 1]; if (c2 && J.stuck > 0.4 && !c1.stair && !c2.stair && !c1.mid && hyp(p.pos, c1) < 1.1 && CBZ.sweepCircle && !CBZ.sweepCircle(p.pos, c2, 0.22, p.pos.y + 1.1, p.pos.y + 1.6, {})) { W.i++; J.best = 1e9; J.stuck = 0; }
      const n = W.pts[W.i]; x = n.x; z = n.z;
      // the doors in front of him: the street door before he is there, a room's when he is up against it (not every one he passes)
      if ((J.doorT = (J.doorT || 0) - dt) <= 0 && O() && O().pushFront) {
        J.doorT = 0.2; const l = Math.hypot(x - p.pos.x, z - p.pos.z) || 1, k = Math.min(l, 1.3) / l, ax = p.pos.x + (x - p.pos.x) * k, az = p.pos.z + (z - p.pos.z) * k, y = p.pos.y;
        O().pushFront(ax, az, y, 2.4); if (J.stuck > 0.15) O().openDoorAt(ax, az, y, 1.5);
      }
      for (const k of [W.i, W.i + 1]) { const e = W.pts[k]; if (e && e.door && hyp(p.pos, e) < 3 && O().openDoorAt) O().openDoorAt(e.x, e.z, e.y || 0, 1.4); }
    } else {
      const n = CBZ.custody && CBZ.custody.next ? safe(function () { return CBZ.custody.next(p, q.x, q.z); }, null) : null; if (n) { x = n.x; z = n.z; }
      // right up against something (the bonnet of the ambulance) no way begins: a few steps along it, one side and then the other
      if (J.stuck > 1.2) { const a = x - p.pos.x, b = z - p.pos.z, l = Math.hypot(a, b) || 1, k = J.blind & 1 ? 3 : -3; x = p.pos.x + b / l * k; z = p.pos.z - a / l * k; }
      if (clock - W.at > 2.5 && d < 30) J.way = null;                       // (near enough for the exact way round what stands there)
    }
    if (J.next === "seat" && d < 7) doorOpen();
    const car = roundCar(p, x, z), rc = W.pts ? null : car, ri = rc ? rc.id : 0; if (rc) { x = rc.x; z = rc.z; } if (ri !== (W.rc || 0)) { W.rc = ri; if ((W.rn = (W.rn || 0) + 1) < 9) J.best = 1e9; }
    const l = Math.hypot(x - p.pos.x, z - p.pos.z), left = l + (W.pts ? (W.pts.length - W.i) * 100 : d);
    const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(x - p.pos.x, z - p.pos.z) - p.group.rotation.y), Math.cos(Math.atan2(x - p.pos.x, z - p.pos.z) - p.group.rotation.y)));
    if (turn > 0.6 && turn < (J.turn == null ? 9 : J.turn) - 0.005) J.stuck = Math.max(0, J.stuck - dt); J.turn = turn;       // (turning round with a man on your shoulder takes its time)
    if (left < J.best - 0.15) { J.best = left; J.stuck = Math.max(0, J.stuck - dt * 2); } else J.stuck += dt;
    if (car && W.pts && J.stuck > 0.4 && clock - W.at > 1.2) { J.way = null; if ((J.jam = (J.jam || 0) + 1) > 12) { J.jam = 0; return "stuck"; } }
    makeWay(p, { x: x, z: z }, dt); V().walk(S, S, x, z, d < 2 ? 1.9 : HAUL, dt);
    return J.stuck > 6 ? "stuck" : "go";
  }

  /* ---- IN THE CABIN. You lie on the stretcher of the medical one (airframes.js cabin.litter)
     or sit in the back of your own; he sits in the crew's seat beside you. */
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _pl = {};
  const cabinOf = function (c) { const A = CBZ.airframes, r = A && A.rig && c && c.group ? safe(function () { return A.rig(c.group); }, null) : null; return r && r.meta && r.meta.cabin ? { rig: r, cab: r.meta.cabin } : null; };
  function sitBy(p, c) {
    const C = cabinOf(c), L = C && C.cab.seats; if (!L || !L.length || !CBZ.npcLife || !CBZ.npcLife.attach || !CBZ.airPilotNode) return false;
    const s = L[C.cab.litter ? 0 : Math.min(1, L.length - 1)], n = CBZ.airPilotNode(c), fl = C.cab.floorY || 0;
    kneel(p, false); stopWalk(p); p.group.visible = true; p._seatHold = true;
    const ok = safe(function () { return CBZ.npcLife.attach(p, n, { x: s.x, y: fl, z: s.z, yaw: s.face || 0, pose: "sit", state: "sit", cushionH: C.cab.cushion || 0.42, floorBelow: 0 }); }, false);
    if (ok) { p._rSeat = c; p.inCar = null; } return ok;
  }
  function unseat(p, q) {
    p._rSeat = null; p._seatHold = false; const at = q || p.pos;
    safe(function () { CBZ.cityUnseat(p, { x: at.x, z: at.z, ground: true, state: "walk" }); }); p.controlled = true;
  }
  const LIE = { back: true, flat: true, fold: false, vary: 0.5, phase: 1.2 };
  let laid = null;
  function inCabin(dt) {
    const P = me(), c = J && J.bird && P && P._aircraft === J.bird.c ? J.bird.c : null, ch = CBZ.playerChar;
    if (!c || !ch) { if (laid && ch) { ch.lying = null; ch.sitting = false; ch.seatRef = null; ch.group.rotation.set(0, laid.heading || 0, 0); laid = null; } return; }
    const C = cabinOf(c); if (!C) return;
    if (laid !== c) { laid = c; ch.postureSink = null; ch.seatBlend = null; ch._seatSunk = ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0; if (ch.model) ch.model.position.set(0, 0, 0); }   // (the crouch he was lowered in went with him: hips through the mattress)
    const G = ch.group, T = C.cab.litter; let y;
    if (T) {
      // on his back, the head to the tail: the sum that puts a sleeper on a mattress
      const hip = (ch.hipY || 0.95) * ((G.userData && G.userData.humanScale) || (ch.model && ch.model.scale.x) || 1); P._propSleepS = LIE; if (!ch.lying) ch.lying = Object.assign({}, LIE); ch.sitting = false;
      y = safe(function () { return CBZ.propLiePlace(P, { x: T.x, y: 0, z: T.z, hx: 0, hz: -1, face: Math.atan2(-1, 0), len: 2, top: T.top, kind: "litter" }, _pl).y; }, T.top);
      _p.set(T.x, y, T.z + hip); _e.set(0, Math.atan2(-1, 0), Math.PI / 2, "XYZ");
    } else { const s = C.cab.seats[0]; if (!s) return; ch.sitting = true; ch.seatRef = { cushion: C.cab.cushion || 0.42, floorBelow: 0, kind: "chair" }; _p.set(s.x, C.cab.floorY || 0, s.z); _e.set(0, s.face || 0, 0, "XYZ"); }
    const R = CBZ.airframes.toRoot; if (R) { const w = R(C.rig, _p.x, _p.y, _p.z); _p.set(w.x, w.y, w.z); }
    c.group.updateMatrixWorld(); _m.makeRotationFromEuler(_e).setPosition(_p).premultiply(c.group.matrixWorld);
    _m.decompose(G.position, _q, _s); G.quaternion.copy(_q); G.visible = true;
    if (CBZ.animChar) CBZ.animChar(ch, 0, dt);
  }

  /* ---- THE MONITOR over the stretcher and over a hospital bed: YOUR heart, as long as
     you lie under it. One small canvas, the traces written by a sweeping pen at the rate
     your blood and your wounds make it beat. */
  const MON = { W: 192, H: 124, w: 142 };
  let mon = null;
  function monitorAt(P) {
    const c = J && J.bird && P._aircraft === J.bird.c ? J.bird.c : null, C = c && cabinOf(c), m = C && C.cab.litter && C.cab.litter.monitor;
    if (m) { const R = CBZ.airframes.toRoot, w = R ? R(C.rig, m.x, m.y, m.z) : m; return { to: c.group, x: w.x, y: w.y, z: w.z, yaw: C.rig.noseX ? Math.PI / 2 : 0, w: m.w, h: m.h }; }
    if (!P._propBed || !CBZ.bedMonitors) return null; let best = null, bd = 2.4;
    CBZ.bedMonitors.forEach(function (q) { const d = hyp(q, P.pos); if (d < bd && Math.abs(q.y - P.pos.y) < 2.2) { bd = d; best = q; } });
    return best && { to: CBZ.scene, x: best.x, y: best.y, z: best.z, yaw: best.yaw, w: best.w, h: best.h };
  }
  function monitor(dt) {
    const P = me(), at = P && typeof document !== "undefined" ? monitorAt(P) : null;
    if (!at) { if (mon && mon.mesh.parent) mon.mesh.parent.remove(mon.mesh); return; }
    if (!mon) {
      const cv = document.createElement("canvas"); cv.width = MON.W; cv.height = MON.H; const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t })); m.name = "bed_monitor"; m.userData.noSeal = true; m.castShadow = m.receiveShadow = false;
      mon = { mesh: m, t: t, g: cv.getContext("2d"), x: 0, beat: 0, br: 0, hr: 0, y: [0, 0, 0], tick: 0, say: 0 };
    }
    const M = mon, g = M.g, fresh = M.mesh.parent !== at.to;
    if (fresh) { at.to.add(M.mesh); M.x = 0; M.say = 0; M.hr = 0; g.fillStyle = "#05080b"; g.fillRect(0, 0, MON.W, MON.H); }
    M.mesh.position.set(at.x, at.y, at.z); M.mesh.rotation.set(0, at.yaw, 0); M.mesh.scale.set(at.w, at.h, 1);
    if ((M.tick += dt) < 0.05) return; const step = Math.min(M.tick, 0.2); M.tick = 0;
    const lost = Math.max(0, 1 - VT().blood(P)), hurt = Math.max(0, 1 - P.hp / (P.maxHp || 200)), want = P.dead ? 0 : Math.min(168, 66 + hurt * 36 + lost * 260);
    M.hr = M.hr ? M.hr + (want - M.hr) * Math.min(1, step / 2.5) : want;
    const r0 = 13 + hurt * 9 + lost * 40, X = (q) => q * 44, n = 4, Y = [30, 66, 100];
    // the pen: a dark gap ahead of it, a line behind it
    const x0 = M.x; let x1 = x0 + X(step); g.fillStyle = "#05080b"; g.fillRect(x0, 0, x1 - x0 + 9, MON.H - 16);
    for (let i = 1; i <= n; i++) {
      M.beat = (M.beat + step / n * M.hr / 60) % 1; M.br = (M.br + step / n * r0 / 60) % 1; const t = M.beat, x = x0 + (x1 - x0) * i / n, px = x0 + (x1 - x0) * (i - 1) / n;
      const e = !M.hr ? 0 : t < 0.1 ? Math.sin(t * 31) * 3 : t > 0.2 && t < 0.24 ? -4 : t >= 0.24 && t < 0.32 ? 20 * (1 - Math.abs(t - 0.28) / 0.04) : t >= 0.32 && t < 0.37 ? -5 : t > 0.5 && t < 0.68 ? Math.sin((t - 0.5) * 17.4) * 4 : 0;
      const o = (1 - Math.min(0.7, lost * 2.4)) * (14 * Math.exp(-Math.pow((t - 0.35) / 0.12, 2)) + 6 * Math.exp(-Math.pow((t - 0.62) / 0.1, 2))) * (M.hr ? 1 : 0), b = P.dead ? 0 : 7 * Math.sin(M.br * 6.283), v = [e, o, b];
      for (let k = 0; k < 3; k++) { g.strokeStyle = ["#4ae06a", "#4ab8ff", "#ffd84a"][k]; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, Y[k] - M.y[k]); g.lineTo(x, Y[k] - v[k]); g.stroke(); M.y[k] = v[k]; }
    }
    M.x = x1 > MON.w ? 0 : x1;
    if ((M.say -= step) <= 0) {
      M.say = 0.8; g.fillStyle = "#05080b"; g.fillRect(MON.w + 4, 0, MON.W, MON.H); g.fillRect(0, MON.H - 17, MON.W, 17); g.textAlign = "right";
      const sys = Math.round(122 - lost * 170 - hurt * 10), q = [[Math.round(M.hr), "#4ae06a"], [Math.round(Math.max(78, 99 - lost * 34 - hurt * 3)), "#4ab8ff"], [Math.round(r0), "#ffd84a"]];
      for (let k = 0; k < 3; k++) { g.fillStyle = q[k][1]; g.font = "700 22px sans-serif"; g.fillText(P.dead ? "--" : q[k][0], MON.W - 4, 32 + k * 35); g.font = "700 7px sans-serif"; g.fillText(["HR", "SpO2", "RESP"][k], MON.W - 4, 11 + k * 35); }
      g.textAlign = "left"; g.fillStyle = "#f0f0f0"; g.font = "700 11px sans-serif"; g.fillText("NIBP " + (P.dead ? "--/--" : sys + "/" + Math.round(sys * 0.64)), 5, MON.H - 5);
    }
    M.t.needsUpdate = true;
  }

  /* ---- THE CLOCK ------------------------------------------------------------------- */
  CBZ.onUpdate(36.55, function (dt) {
    DT = dt = Math.min(dt || 0.016, 0.1); clock += dt;
    if (!playing()) { if (J) end("the world went"); return; }
    if (AWAY.length) tickAway();
    for (let i = ATHOME.length - 1; i >= 0; i--) { const p = ATHOME[i]; if (p.dead) ATHOME.splice(i, 1); else if (far(p.pos) > 40 || (far(p.pos) > 12 && CBZ.leave && CBZ.leave.unseen(p.pos))) { ATHOME.splice(i, 1); p._rHome = false; if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); } }
    if (!J) { if ((acc += dt) < 0.25) return; acc = 0; offer(); look(); return; }
    J.t += dt; J.all += dt; const P = me(), p = J.lead;
    for (const q of J.men) if (q !== p && q !== J.driver && !q._rHired && fit(q)) { if (go(q, P.pos, RUN - 1, dt, 3) < 4) { stopWalk(q); stand(q); face(q, P.pos); } }
    if (P.dead) { end("dead"); return; }
    if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) { end("arrested", 20); return; }
    if (J.all > 600) { end("too long", 20); return; }
    if (!p._rSeat && !p._cbzSeat && !p._rHired && !fit(p) && J.st !== "doctor" && J.st !== "column") { if (J.st === "drive") { end("nobody left", 4); return; } if (J.st === "board" && J.driver !== p) { J.lead = J.driver; return; } next(); return; }
    // (in a seat or on a stretcher the fall is over: it went on feeling for the floor with his legs)
    const ch = CBZ.playerChar; if ((P._vehicle || P._aircraft) && ch && ch.fall && ch.fall.on) { if (CBZ.bodyFall) CBZ.bodyFall.clear(P); ch.fall.on = false; }
    const f = STEP[J.st]; if (f) f(dt); else end("?" + J.st);
    if (J && J.left) emptyCar();
  });
  CBZ.onUpdate(61, function (dt) { inCabin(dt); monitor(dt); });

  /* ---- YOU ASK FOR IT: whoever is yours and stands there ---- */
  let offered = false;
  function offer() {
    const I = CBZ.interactions; if (offered || !I || !I.register) return; offered = true;
    I.register("ped", { id: "rescue-hospital", prio: 71, campaignSafe: true, anyone: true, label: "Get me help",
      canShow: function (p) { const P = me(); return !J && playing() && fit(p) && yours(p) && (P.hp < (P.maxHp || 200) * 0.6 || VT().blood(P) < 0.85 || !!VT().unbandaged(P)); },
      onSelect: function (p) { start(p); } });
  }
  function start(p) {
    if (J || !playing()) return false; p = p || around(COME)[0]; if (!p) return false;
    begin("asked", p); return true;
  }
  CBZ.cityRescue = { start: start, bound: bound, state: function () { return J ? J.st : null; }, stop: function () { end("stopped", 30); }, job: function () { return J; }, stats: STATS, yours: yours,
    _quiet: function (s) { quiet = clock + (s || 0); }, _way: way, _den: den };
})();
