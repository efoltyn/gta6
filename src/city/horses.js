/* ============================================================
   city/horses.js — CBZ.horses: A HORSE (OR A GREYHOUND) TO USE.

   One way to put a horse in the world, for everything that is not the wild
   herd: a race, a paddock, a dealer's corral, a stable, a statue-still photo.
   The body is city/wildlife/beast_bodies.js's (the wild herd's own), the
   movement is beast_move.js's: how fast it goes is read off how far it was
   moved, and the gait follows from that.

     const H = CBZ.horses.make({ breed, coat, sex, seed, tack })
     scene.add(H.group)
     H.drive(dt, { x, y, z, heading, ground, alert, graze, rear, lookYaw })
     H.tack({ saddle: "western", pad: 0x7a2a22, bridle: 1, number: 4 })
     H.rider(char, "jockey" | "western")      a person of ours on its back
     H.dispose()
   heading: forward is (cos h, sin h) in x, z, as every animal here.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;

  /* What each kind is: height at the withers (m), weight, top speed (m/s) and
     how long it holds it, what an ordinary one costs. */
  const BREEDS = {
    mustang:      { name: "Mustang", h: 1.47, kg: 390, top: 15.2, accel: 4.6, wind: .82, price: 1400 },
    quarter:      { name: "Quarter Horse", h: 1.54, kg: 520, top: 17.6, accel: 6.4, wind: .55, price: 5200 },
    thoroughbred: { name: "Thoroughbred", h: 1.65, kg: 510, top: 18.4, accel: 5.2, wind: .8, price: 18500 },
    arabian:      { name: "Arabian", h: 1.52, kg: 430, top: 16.2, accel: 4.9, wind: 1, price: 12800 },
    paint:        { name: "Paint", h: 1.54, kg: 510, top: 16.4, accel: 5.6, wind: .62, price: 6400 },
    draft:        { name: "Clydesdale", h: 1.75, kg: 820, top: 11.8, accel: 3.1, wind: .7, price: 9800 },
    pony:         { name: "Pony", h: 1.22, kg: 230, top: 11.2, accel: 4.2, wind: .75, price: 750 },
  };
  const DOGS = { greyhound: { name: "Greyhound", h: .71, kg: 32, top: 19, accel: 9, wind: .3, price: 1800 } };
  const COATS = ["bay", "dark_bay", "chestnut", "sorrel", "black", "grey", "white", "palomino", "buckskin", "roan", "pinto"];

  function rngOf(seed) { let s = (seed * 7919 + 17) % 2147483647 || 1; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  let n = 0;
  function make(spec) {
    spec = Object.assign({ breed: "quarter", seed: ++n }, spec || {});
    const dog = !!DOGS[spec.breed], row = DOGS[spec.breed] || BREEDS[spec.breed] || BREEDS.quarter;
    const group = CBZ.beastBodies.build(dog ? "greyhound" : "horse", { rng: rngOf(spec.seed), horse: spec });
    if (!group) return null;
    const rig = group.userData.beast, H = { group: group, rig: rig, spec: spec, row: row, char: null, seat: null, urge: 0, heading: 0 };
    if (!dog) group.scale.setScalar(row.h / 1.55);
    const C = { x: 0, y: 0, z: 0, heading: 0, ground: null }; let flat = 0; const level = () => flat;
    H.drive = function (dt, c) {
      Object.assign(C, c); H.heading = C.heading; if (typeof C.ground === "number") { flat = C.ground; C.ground = level; }      // (a height will do for a floor that is flat)
      group.position.set(C.x, C.y, C.z); group.rotation.set(0, -C.heading, 0);
      CBZ.beastMove.pose(rig, dt, C);
      if (H.seat) H.seat.update(dt, H); else if (rig.tack && CBZ.tack) CBZ.tack.tend(rig);
      return H;
    };
    H.tack = function (t) { spec.tack = Object.assign(spec.tack || {}, t); if (dog) CBZ.animalMesh.silks(rig, spec.tack.number, spec.tack.muzzle); else if (CBZ.tack) CBZ.tack.put(group, t); return H; };
    /* H.urge 0..1: how hard he is driving it (hands, back, whip) */
    let wh = 0; Object.defineProperty(H, "whip", { get: function () { return wh; }, set: function (v) { if (v && H.seat) H.seat.strike = true; wh = v; } });      // = 1: one stroke
    H.rider = function (ch, style) {
      if (H.seat) { H.seat.end(); H.seat = null; } H.char = ch || null; if (!ch || dog || !CBZ.tack) return H;
      if (!ch.group.parent && group.parent) group.parent.add(ch.group);
      H.seat = CBZ.tack.sit(group, ch, style); return H;
    };
    H.dispose = function () { if (H.seat) { H.seat.end(); H.seat = null; } if (group.parent) group.parent.remove(group); };
    if (spec.tack) H.tack(spec.tack);
    return H;
  }
  CBZ.horses = { BREEDS: BREEDS, DOGS: DOGS, COATS: COATS, make: make };
})();
