DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, DW = window.DW;
  DW.game = { known: { reef: "Reef Runner", pelican: "Pelican" }, current: "reef", over() {} }; DW.netWeight = (it) => it.kg * 0.85;
  CBZ.player = CBZ.player || { pos: new THREE.Vector3() };
  const S = DW.SITES[0]; DW.boat.lieTo(S.x + 3, S.z + 4); DW.boat.shot.on = false;
  CBZ.onAlways(40, function (dt) { DW.boat.step(dt); DW.seaStep(dt); DW.puffStep(dt); DW.bubbleStep(dt); });
  CBZ.onAlways(50, function () { const c = DW.dbg; if (c) { CBZ.camera.position.set(...c.at); CBZ.camera.lookAt(...c.look); if (c.fov && CBZ.camera.fov !== c.fov) { CBZ.camera.fov = c.fov; CBZ.camera.updateProjectionMatrix(); } CBZ.camera.updateMatrixWorld(true); CBZ.player.pos.copy(CBZ.camera.position); } });
  DW.dbg = { at: [S.x + 18, 5, S.z + 14], look: [S.x, 1, S.z] };
});
