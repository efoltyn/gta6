/* EVERYBODY'S PISTOL IS ON HIS HIP UNTIL IT IS IN HIS HAND.

   The player's always was. Anybody else's was nowhere: an armed guard, a dealer, a deputy
   carried his in the air until the frame he needed it, and the one on a policeman's belt
   was four boxes behind his back. Now whoever has a pistol wears it (entities/dutykit.js:
   the gun he really carries, in the holster cut for it, the place on the hip the player's
   has), and the holster is empty while the gun, or the taser, is out. Taken from him, it
   stays empty.

   One mesh a person, the kit's own; people past HIP_D wear none until they are nearer.

     CBZ.hipGuns()   how many are being worn now */
(function () {
  "use strict";
  const C = window.CBZ;
  if (!C || !C.onAlways) return;
  const HIP_D = 60, NEAR2 = HIP_D * HIP_D, FAR2 = (HIP_D + 12) * (HIP_D + 12), ON = new Set(), out = { gun: false, taser: false };
  let t = 0, at = 0;
  const nameOf = (a) => a.weapon && a.weapon !== "Taser" ? a.weapon : a._beltGun || null;
  function wants(a) {
    if (!a || a.dead || a.isPlayer || !a.char || !a.char.body || a.culled || a.inCar && !a.group) return null;
    const K = C.dutyKit, cop = a.kind === "cop" || a.swat;
    if (!cop && !a.armed) return null;                       // (a policeman's `armed` is only: it is out)
    return K.gunIdOf(nameOf(a) || (cop ? "Pistol" : ""));
  }
  function look(a, cam) {
    const K = C.dutyKit, ch = a.char, p = a.pos || a.group && a.group.position, kit = ch && ch._dutyKit, mine = kit && kit.userData.kind === "sidearm";
    const d = p ? (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 : 1e9, id = d < (mine ? FAR2 : NEAR2) ? wants(a) : null;
    if (!kit && !id) return ON.delete(a);
    if (mine && !id) { K.strip(ch); return ON.delete(a); }
    if (id && !(a._hipJ && !a._hipJ.done)) {
      const rec = kit ? null : { duty: "sidearm", gun: id }, on = () => { if (rec) K.wear(ch, rec); else K.arm(ch, id); };
      if (!C.inPieces || C.cardUp || C.game.state !== "playing" || rec === null && ((kit.userData.opts.gun || "sidearm") === id)) on();
      // (his holster is cut to his hip: 60 ms on a phone for the first man of his build. With pauses, then)
      else a._hipJ = C.inPieces((function* () { try { yield* K.steps(ch, rec, rec ? null : id); if (!a.dead && a.char === ch && !!ch._dutyKit === !rec) { on(); if (ch._dutyKit) ON.add(a); } } finally { a._hipJ = null; } })(), { name: "a holster", soon: true, gone: () => C.bodyGone(a, ch) });
    }
    if (ch._dutyKit) ON.add(a);
  }
  // after the guns of the frame are up or down (actorweapons.js), before the bodies are drawn
  C.onAlways(95.6, function (dt) {
    const K = C.dutyKit, g = C.game, cam = C.camera && C.camera.position;
    if (!K || !K.show || !cam) return;
    for (const a of ON) {
      const ch = a.char;
      if (!ch || !ch._dutyKit || a.group && !a.group.parent) { ON.delete(a); continue; }      // (who has left the world is not held here; look() finds who comes back)
      const q = a._weaponProp, id = q && q.visible && q.parent ? q.userData.weaponId : null, own = ch && ch._dutyKit && ch._dutyKit.userData.opts;
      if (!own) continue;
      out.taser = id === "taser" || !!a._taserLost;
      out.gun = (!!id && id === (own.gun || "sidearm")) || !!a._disarmed;
      K.show(ch, out);
    }
    if ((t -= dt) > 0 || !g || g.mode !== "city") return;
    t = 0.12;                                                // a third of the town each time
    for (const L of [C.cityPeds, C.cityCops]) if (L) for (let i = at % 3; i < L.length; i += 3) look(L[i], cam);
    at++;
  });
  C.hipGuns = () => ON.size;
})();
