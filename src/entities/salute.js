/* ============================================================
   entities/salute.js — A HAND AT THE BROW.

   A general at the flag, a captain at the front and ten men on the President's steps saluted with two numbers on the
   shoulder joint (x -2.55, z 0.9). Nothing bent the elbow, so the arm stood straight out, across and up, with the hand
   thirty centimetres in front of the face: not a salute, and worse than none.
   This is the arm solver's work (entities/character.js charArmTo.plant): the open hand goes to a place beside the right
   brow, palm down and forward, and the elbow finds itself out at the side, at the height of the shoulder.

   PUBLIC  CBZ.saluteArm(ch, k)   k 0..1, every frame AFTER the pose; k = 0 once gives the arm back.
   LOAD    after entities/character.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || CBZ.saluteArm) return;
  // in the body's own frame (it faces +z, its right hand is at -x), from the middle of the head
  const AT = [-0.19, 0.05, 0.14], FINGERS = [0.9, 0.2, -0.2], BACK = [0, 0.5, -0.85];
  const UP = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), f = new THREE.Vector3(), n = new THREE.Vector3();
  CBZ.saluteArm = function (ch, k) {
    const A = CBZ.charArmTo; if (!ch || !A || !A.plant) return false;
    if (!(k > 0)) { if (ch._saluting) { ch._saluting = false; A.plantRelease(ch, "r"); } return false; }
    const head = ch.head || (ch.parts && ch.parts.head); if (!head || !ch.group) return false;
    const yaw = ch.group.rotation.y || 0; ch.group.updateWorldMatrix(true, true); head.getWorldPosition(p);
    n.set(AT[0], AT[1], AT[2]).applyAxisAngle(UP, yaw); p.add(n); f.set(FINGERS[0], FINGERS[1], FINGERS[2]).normalize().applyAxisAngle(UP, yaw); n.set(BACK[0], BACK[1], BACK[2]).normalize().applyAxisAngle(UP, yaw);
    ch._saluting = true; return A.plant(ch, p, "r", n, f, Math.min(1, k), "open") != null;
  };
})();
