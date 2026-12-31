// During a camera turn a request for another tier must leave the current face
// (including a blink, speech and clothing) intact across every preparation step.
import assert from "node:assert/strict";
import { loadRig } from "./lib/rig-vm.mjs";
const {CBZ: C} = loadRig(["footwear", "heritage", "headwear", "eyewear"].map(name => "src/entities/" + name + ".js"));
const H = C.human;
C.game = { state: "playing", mode: "city" };
let stages = 0, probes = 0;
function parts(rig) {
  const a = [rig._tierN, rig.faceRest.near, rig.faceRest.mid, rig.faceRest.look];
  rig.neck.traverse(m => {
    a.push(m.visible, m.geometry, m.material, m.renderOrder, m.morphTargetInfluences, ...(m.morphTargetInfluences || []));
  });
  return a;
}
function check(rig, near, mid) {
  const before = parts(rig);
  const untouched = () => {
    const after = parts(rig);
    assert.equal(before.length, after.length);
    for (let i=0; i<before.length; i++) assert.ok(before[i] === after[i], "face changed during probe at " + i);
    assert.ok(!C.cutAsked());
  };
  let work;
  const ready = H.faceSoon(rig, it => { work = it; }, near, mid);
  untouched();
  if (!ready) {
    assert.ok(work);
    assert.equal(H.faceSoon(rig, () => assert.fail("duplicate request"), near, mid), false);
    while (!work.next().done) {
      assert.ok(++stages < 6000);
      untouched();
    }
    untouched();
    assert.equal(H.faceSoon(rig, () => assert.fail("missing piece after preparation"), near, mid), true);
  }
  if (rig.faceRest.mid !== mid) H.faceMid(rig, mid);
  H.faceLod(rig, near);
  assert.equal(rig.faceNodes.near.visible, near && !mid);
  assert.equal(!!rig.face.brow.geometry._cbzFace, near && !mid);
  assert.equal(!!rig.face.lashes.geometry._cbzFace, near && !mid);
  probes++;
}
for (const outfit of [
  {build: "f", capKind: "peaked:police", longHair: true},
  {capKind: "ballistic", beard: "stubble"},
  {capKind: "trapper", beard: "short"},
  {capKind: "peaked:police", hairStyle: "afro"},
]) {
  const rig=H.build({cap:0x101328, skin:0xa46f56, hair:0x342115, torso:0x144575, legs:0x263144, ...outfit});
  assert.ok(rig._hw?.active);
  const glasses=C.eyewear.make(rig, "wayfarer");
  assert.ok(glasses);
  rig.neck.add(glasses);
  H.faceLod(rig, true);
  H.faceMid(rig, false);
  const original=rig.head.geometry;
  H.facePose(rig,{open:0.03, blink:0.6});
  for (let i=0; i<2; i++) {
    check(rig,true,true);
    check(rig,false,true);
    check(rig,true,true);
    check(rig,true,false);
    assert.ok(rig.head.geometry===original);
  }
}
console.log({probes,stages});
