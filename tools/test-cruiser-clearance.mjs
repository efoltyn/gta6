// Real motorcade posts, cabin models and chair rig. Check the first frame,
// including distant actors between scheduled pose updates. Heights in mm.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: frontier ? "phone" : "desktop" });
const root = new T.Group(),
  P = C.player;
C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing", cityHolstered: true });
P.pos.set(91.5, 0, 0);
C.playerChar.group.position.copy(P.pos);
C.camera.position.set(94, 2, -4);
C.city.arena = { root, roads: [], lots: [], shopLots: [], groundHeightAt: () => 0 };
C.cityWorldEnsure();
for (const model of ["Police Pursuit", "Bison Frontier", "Adler Kanzler"]) {
  const car = C.cityMakeCar(90, 0, 0, false, C.cityEcon.carByName(model), 0.1);
  C.cityMaterializeCar(car);
  car._motorcade = true;
  for (const slot of ["driver", "shotgun"]) {
    const s = C.carSeats.seat(car, slot),
      p = C.cityPostNpc(92, 0, {
        src: "motorcade",
        archetype: "security",
        job: "police officer",
        armed: true,
        weapon: "Pistol",
        controlled: true,
        allowVisibleSpawn: true,
      });
    assert(s && p?.group);
    const place = C.carSeatPlacement(car, slot);
    C.camera.position.set(90, 2, -40);
    p._spawnHidden = slot === "shotgun";
    assert(C.motorcade.kit.seatIn(p, car, slot));
    const readings = [];
    for (let n = 0; n <= 36; n++) {
      if (n === 4) {
        C.camera.position.set(90, 2, -4);
        p.group.visible = true;
        p._spawnHidden = false;
      }
      if (n === 12) p.char.seatRef = null;
      if (n) C.npcLife.syncAttached(p, 1 / 30, 1);
      place.parent.updateWorldMatrix(true, true);
      const max = new T.Box3().setFromObject(p.char.neck).max;
      const over = place.parent.worldToLocal(max).y - s.roofY;
      readings.push(Math.round(over * 1000));
    }
    print(model, slot, readings[0], Math.max(...readings), readings.at(-1));
    assert(Math.max(...readings) < 0, "head above the roof of " + model + " " + slot);
    assert(p.char.sitting);
    assert(p.char.parts.ll.rotation.x < -0.7);
    C.motorcade.kit.unseat(p, 93, 1);
    assert.equal(p.char.sitting, false);
    assert.equal(p.group.scale.x, 1);
    assert(!p._npcAttached);
  }
}
