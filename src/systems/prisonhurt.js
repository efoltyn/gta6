/* ============================================================
   systems/prisonhurt.js — A BEATING IS STILL ON HIM TOMORROW.

   A man put on the floor used to stand up as new. What he took now stays:

     ribs   he walks bent to that side with a hand clamped on them
     arm    it hangs; Doc Mercer puts it in a sling
     head   split and dazed; Doc wraps it
     leg    he limps on it (character.js's own limp)

   for a third of a day to two days of prison time. Coming round he is slow:
   on his feet, bent over with his hands on his knees, then off to where his
   own people are, at half pace. A man with a hurt on him does not go looking
   for a fight, and fights worse if one finds him.

     CBZ.prisonHurt.add(n, kind, side, hours)   .of(n)   .clear(n)
     CBZ.prisonHurt.beat(n, by, sev 0..1)       roll what a beating left
     CBZ.prisonHurt.treat(n)   .treated(n)      the infirmary's half
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now, HP = () => CBZ.hurtPoses;
  const HOUR = 30, KINDS = ["ribs", "arm", "head", "leg"];
  const hurt = new Set();

  function add(n, kind, side, hours) {
    if (!n || !n.char || !n.char.parts || KINDS.indexOf(kind) < 0) return;
    const H = n._hurts || (n._hurts = {});
    const u = now() + HOUR * (hours || 16 + rng() * 20), s = side || (rng() < 0.5 ? -1 : 1);
    if (H[kind]) H[kind].until = Math.max(H[kind].until, u);
    else H[kind] = { side: s, until: u, done: false };
    hurt.add(n); show(n);
  }
  function show(n) {
    const H = n._hurts, ch = n.char, P = HP();
    if (!H || !P) return;
    if (H.ribs) P.ribs(ch, H.ribs.side, H.ribs.done ? 0.75 : 1);
    if (H.arm && H.arm.done) P.sling(ch, H.arm.side);
    if (H.head && H.head.done) P.wrapHead(ch);
    if (H.leg && (!ch.limp || !ch.limp._pr)) { n._limp0 = ch.limp || null; ch.limp = { side: H.leg.side, sev: H.leg.done ? 0.35 : 0.6, _pr: true }; }
  }
  function hide(n, kind) {
    const ch = n.char, P = HP();
    if (kind === "ribs" && P) P.drop(ch, "ribs");
    if (kind === "arm" && P) P.drop(ch, "sling");
    if (kind === "head" && P) P.unwrapHead(ch);
    if (kind === "leg" && ch.limp && ch.limp._pr) { ch.limp = n._limp0 || null; n._limp0 = null; }
  }
  function clear(n) { if (n && n._hurts) { for (const k in n._hurts) hide(n, k); n._hurts = null; } hurt.delete(n); }

  // what a beating of this weight leaves, and whether he is getting up from it
  function beat(n, by, sev) {
    if (!n || n.dead || !n.char) return;
    const steel = !!(by && (by._shankOut || (by._steelT || 0) > 0));
    const r = rng();
    if (r < 0.62) add(n, "ribs"); else if (r < 0.84) add(n, "head"); else add(n, "arm");
    if (rng() < 0.30 * sev) add(n, "head");
    if (rng() < 0.28 * sev) add(n, "arm");
    if (rng() < 0.22 * sev) add(n, "leg");
    if (!steel && rng() < 0.18 + 0.45 * sev) n._beatBad = true;
  }
  function treat(n) {
    const H = n && n._hurts; if (!H) return;
    for (const k in H) H[k].done = true;
    if (n.char && n.char.limp && n.char.limp._pr) n.char.limp.sev = 0.35;
    show(n);
  }

  /* COMING ROUND. Up on his feet he is not himself again: hands on his knees
     till he has his breath, a look round for whoever did it, and off to his own
     people with a hand on what hurts. */
  const OWN = (n) => { const P = CBZ.prisonCars, c = n.yardCar; return P && c >= 0 && P.CARS[c] ? P.CARS[c].yard : null; };
  function shaken(n) {
    if (!DUTY.free(n)) return;
    const wait = 2.6 + rng() * 2.2;
    DUTY.give(n, { kind: "shaken", think(m, dt, D) {
      if (D.t < wait) { DUTY.pose(m, "handsknees"); return DUTY.hold(m); }
      DUTY.pose(m, null);
      const Y = OWN(m), p = m.group.position;
      if (!Y || Math.abs(p.z - Y.z) > 45) return D.t < wait + 3 ? DUTY.hold(m) : null;
      if (D.tx == null) { const a = rng() * 6.283; D.tx = Y.x + Math.cos(a) * 1.6; D.tz = Y.z + Math.sin(a) * 1.6; }
      const v = DUTY.go(m, D.tx, D.tz, 0.55, 0.8);
      return v > 0 && D.t < 40 ? Math.min(v, 1.1) : null;
    } });
  }

  let acc = 0;
  function tick(dt) {
    acc += dt; if (acc < 0.4) return; acc = 0;
    if (!DUTY.on() || !CBZ.npcs) return;
    const t = now();
    for (const n of CBZ.npcs) {
      if (!n || n._crowd || !n.group) continue;
      const down = (n.ko || 0) > 0 && !n.dead;
      if (down && !n._wasDown) {
        n._wasDown = true;
        // put there by hands (ai.js stamps it), not by a taser or a fall
        if (n._downAt && t - n._downAt < 2 && n._downMk !== n._downAt) {
          n._downMk = n._downAt;
          const R = CBZ.vitals && CBZ.vitals.peek ? CBZ.vitals.peek(n) : null;
          beat(n, null, Math.min(1, (R ? (R.koT > 0 ? 0.55 : 0.25) + (R.daze || 0) * 0.3 : 0.4) + (n._hurts ? 0.25 : 0)));
        }
      } else if (!down && n._wasDown) {
        n._wasDown = false;
        if (!n.dead && !n._ward && !n._borne && n._hurts) shaken(n);
      }
    }
    for (const n of hurt) {
      const H = n._hurts;
      if (!H || n.dead) { if (n.dead && n.char && n._hurts) for (const k in H) if (k !== "head") hide(n, k); hurt.delete(n); continue; }
      // a hole in him is a hurt like another once somebody has wrapped it
      let left = 0;
      for (const k in H) { if (H[k].until < t) { hide(n, k); delete H[k]; } else left++; }
      if (!left) { n._hurts = null; hurt.delete(n); continue; }
      if (n.hp != null) n.hp = Math.min(n.hp, (n.maxHp || 100) * 0.72);
      show(n);
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(56.5, tick);
  DUTY.onReset(function () { for (const n of CBZ.npcs || []) { clear(n); if (n) { n._wasDown = false; n._downMk = 0; } } hurt.clear(); });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { hurt.clear(); });

  CBZ.prisonHurt = {
    add, beat, treat, clear, show, KINDS,
    of(n) { return (n && n._hurts) || null; },
    treated(n) { const H = n && n._hurts; if (!H) return true; for (const k in H) if (!H[k].done) return false; return true; },
    count() { return hurt.size; },
  };
})();
