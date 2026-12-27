/* THE STEP IS HEARD WHEN THE FOOT COMES DOWN: the same touchdown that leaves the
   print (entities/gait.js) counts it. Where the gait does not own his feet (a
   crouch, a carried thing), by the ground he covers. Pushing a wall is quiet. */
(function () {
  "use strict";
  const C = window.CBZ, P = C.player;
  let x, z, travel = 0, side = 1, steps = 0;

  C.onUpdate(80, function (dt) {
    const p = P.pos, distance = Math.hypot(p.x - x, p.z - z);
    x = p.x; z = p.z;
    const G = C.playerChar?._gv, feet = C.gait?.contacts?.(C.playerChar), came = feet && G.steps !== steps;
    steps = G ? G.steps | 0 : 0;
    if (!P.grounded || P.dead || P.driving || P._mountedAnimal || P.prone ||
        C.playerChar?.swimming || P.stun > 0 || !(P.speed > .5) ||
        !(distance > .001 && distance < Math.max(.7, dt * 18))) {
      travel = 0;
      return;
    }
    const effort = Math.min(1, P.speed / 7);
    const stride = P.crouch ? .87 : .88 + .86 * effort;
    travel += distance;
    if (feet) { if (!came || travel < stride * .3) return; travel = 0; side = G.stepSide; }
    else { if (travel < stride) return; travel %= stride; side *= -1; }
    const W = C.weather || {}, ground = C.game.mode === "city" && C.ground;
    const water = Math.max(W.wetness || 0, (W.groundWater || 0) * 40,
      (W.intensity || 0) * (1 - (W.snow || 0)));
    const surface = ground && ground.hold(ground.at(x,z), P.speed, water, W.snowCover);
    C.sfx("step", {
      sole: surface?.kind || "asphalt", wet: surface?.wet || 0,
      pan: side * .105, volume: P.crouch ? .38 : .64 + effort * .54,
      pitch: .88 + effort * .18 + side * .014 + Math.random() * .05
    });
  });
})();
