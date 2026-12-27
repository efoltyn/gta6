#!/usr/bin/env node
/* tools/neck-anchor-check.mjs — A TURNED NECK STAYS IN ITS COLLAR.
   The neck is one piece with the head and turns with it; its foot stands still in the body (faces.js twist, character.js
   neckWeights). For a man and a woman, grown and old, in 75 poses of the head each, every second point of the neck is looked at
   from outside: is it in front of the shirt that lies round it? Plain node, no browser, 12 s.
     node tools/neck-anchor-check.mjs        exit 0 = nowhere more than 2 mm */
import { loadRig } from "./lib/rig-vm.mjs";
const { CBZ, THREE: T } = loadRig(["src/entities/footwear.js"]);
const ray = new T.Raycaster(), p = new T.Vector3(), o = new T.Vector3(), d = new T.Vector3(), OUT = 0.35; let bad = 0;
for (const build of ["m", "f"]) for (const age of [25, 70]) {
  const rig = CBZ.human.build({ build, age, skin: 0xb87955, torso: 0x315f94, arms: 0x315f94, legs: 0x202c3c, shoes: 0x201a18, hair: 0x2b1b12 }), { neck, head } = rig, body = neck.parent;
  CBZ.human.faceLod(rig, true); rig.group.updateMatrixWorld(true);
  const cloth = [...(rig.skinSlots.torso || []), ...(rig.skinSlots.collar || [])].filter((m) => m && m.isMesh && m.visible), n = head.geometry.attributes.position.count;
  let worst = 0, out = 0, at = "";
  for (const y of [0, 0.35, 0.7, 1.0, 1.3]) for (const x of [0, 0.3, -0.4]) for (const z of [0, 0.25]) {
    neck.rotation.set(x, y, z); rig.group.updateMatrixWorld(true);
    for (let i = 0; i < n; i += 2) {
      head.getVertexPosition(i, p); if (p.y > -0.33) continue; p.applyMatrix4(head.matrixWorld);
      o.set(neck.position.x, 0, neck.position.z - 0.02); body.localToWorld(o); o.y = p.y; d.copy(p).sub(o); const l = d.length(); if (l < 1e-3) continue;
      o.addScaledVector(d.divideScalar(l), OUT); ray.set(o, d.negate()); let r = -1;
      for (const m of cloth) { const q = []; m.raycast(ray, q); for (const h of q) if (h.distance < OUT) r = Math.max(r, OUT - h.distance); }
      if (r > 0.02 && l > r + 3e-4) { out++; if (l - r > worst) { worst = l - r; at = ` (nod ${x}, turn ${y}, tilt ${z})`; } }
    }
  }
  console.log(`${build} ${age}: ${out} points out, the farthest ${(worst * 1000).toFixed(1)} mm${at}`); if (worst > 0.002) bad++;
}
if (bad) { console.log("SKIN COMES OUT THROUGH THE COLLAR"); process.exit(1); }
