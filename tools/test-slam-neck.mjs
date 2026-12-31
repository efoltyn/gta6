// A real player grip, throw, airborne ragdoll and its wall/ground contacts.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
const v = loadVerbsVM({ mode: "city", seed: Number(process.env.CBZ_SEED ?? 85) }),
  C = v.CBZ,
  V = C.verbs,
  T = v.THREE;
v.ctx.setInterval = () => {};
C.CONFIG.RAGDOLL_ANY_MODE = true;
const scene = new T.Scene();
scene.add(C.playerChar.group);
C.city = { playerActor: V.playerActor() };
C.interactions = new Proxy(
  {},
  {
    get() {
      return () => {};
    },
  },
);
for (const f of ["systems/trauma", "city/ragdoll", "city/restrain"])
  vm.runInContext(readFileSync(new URL("../src/" + f + ".js", import.meta.url), "utf8"), v.ctx, {
    filename: f,
  });
v.updaters.sort((a, b) => a.order - b.order);
assert(C.cityThrowStart);
const start = C.cityThrowStart,
  slam = C.trauma.slam;
let impacts = [],
  started;
C.cityThrowStart = (p, k) => {
  started = k;
  start(p, k);
};
C.trauma.slam = (p, s, o) => {
  impacts.push([s.toFixed(2), !!o.wall]);
  return slam(p, s, o);
};
C.rigEyePx = () => 100;
for (const hz of [60, 30, 120])
  for (const wall of [1.1, 1.5, 2.4, 0]) {
    v.clearActors();
    v.world({ colliders: wall ? [{ minX: -3, maxX: 3, minZ: wall, maxZ: wall + 0.5, y0: 0, y1: 4 }] : [] });
    const b = v.actor({ x: 0, z: 0.78, yaw: Math.PI, bot: true });
    C.player.pos.set(0, 0, 0);
    C.playerChar.group.position.copy(C.player.pos);
    C.playerChar.group.rotation.set(0, 0, 0);
    C.cam = { yaw: Math.PI, pitch: 0 };
    b.target = new T.Vector3();
    scene.add(b.group);
    C.cityPeds = [b];
    C.cityCops = [];
    const step = () => {
      C.animChar(C.playerChar, 0, 1 / hz);
      v.frame(1 / hz);
    };
    for (let j = 0; j < 12; j++) step();
    started = null;
    impacts = [];
    const s = V.grab(C.player, b, { struggle: 0 });
    for (let j = 0; j < 3 * hz && s?.phase !== "hold"; j++) step();
    assert.equal(s.phase, "hold");
    assert(V.release(s, "throw"));

    const up = new T.Vector3(),
      pos = new T.Vector3(),
      ch = b.char,
      q = ch.neck.quaternion;
    const out = [];
    for (let j = 0; j < 3 * hz; j++) {
      step();
      const pitch = (Math.asin(up.set(0, 1, 0).applyQuaternion(q).z) * 180) / Math.PI;
      const head = ch.head.getWorldPosition(pos);
      const rd = C.ragdollAudit();

      out.push([
        +(j / hz).toFixed(2),
        Math.round(pitch),
        Math.round(head.y * 100),
        Math.round(head.z * 100),
        rd.solving,
        b._bf?.on ? 1 : 0,
        b._phys?.down || 0,
      ]);
    }
    assert(impacts.length > 0);
    if (wall !== 1.1) {
      // A single nod is allowed. Count only the angular travel reversed
      // within 160 ms on either side of a turning point near the ground.
      const k = out.findIndex((p) => p[4] && p[2] < 22);
      assert(k >= 0, "no head contact");
      let worst = 0;
      for (let w = 1; w <= hz * 0.16; w++)
        for (let i = k; i + 2 * w < out.length && out[i + 2 * w][4]; i++) {
          const a = out[i][1],
            b = out[i + w][1],
            c = out[i + 2 * w][1];
          worst = Math.max(worst, (Math.abs(a - b) + Math.abs(b - c) - Math.abs(a - c)) / 2);
        }
      console.log({ hz, wall, started, worst });
      assert(worst <= (hz === 120 ? 17 : 10), "neck rang after landing");
    }
    assert.deepEqual(v.errors, []);
    scene.remove(b.group);
  }
