// Verify the rendered neck base in torso coordinates, including both LODs.
// The final vertex in headGeometry is the centre of the neck's buried cap.
import assert from "node:assert/strict";
import { loadRig } from "./lib/rig-vm.mjs";

const { CBZ, THREE } = loadRig(["src/entities/footwear.js"]);
const p = new THREE.Vector3();
let samples = 0;
for (const build of ["m", "f"]) for (const age of [7, 25, 70]) {
  const rig = CBZ.human.build({ build, age, skin: 0xb87955, torso: 0x315f94, arms: 0x315f94,
    legs: 0x202c3c, shoes: 0x201a18, hair: 0x2b1b12 });
  const { neck, head } = rig;
  for (const near of [true, false]) {
    CBZ.human.faceLod(rig, near);
    const cap = head.geometry.attributes.position.count - 1;
    for (const x of [-0.87, 0, 0.48, 1.05]) for (const y of [-1.4, 0, 0.8, 1.4]) for (const z of [-0.7, 0, 0.7]) {
      neck.rotation.set(x, y, z);
      rig.group.updateMatrixWorld(true);
      head.getVertexPosition(cap, p);
      p.applyMatrix4(head.matrix).applyMatrix4(neck.matrix).sub(neck.position).divideScalar(neck.scale.y * head.scale.y);
      // The authored base sits 0.04 behind and 0.24 below the pivot (character.js NECK_BOT).
      assert(Math.hypot(p.x, p.z) < 0.045 && p.y < -0.23,
        JSON.stringify({ build, age, near, x, y, z, cap: p.toArray() }));
      samples++;
    }
  }
}
console.log('Neck base stayed anchored in ' + samples + ' poses.');
