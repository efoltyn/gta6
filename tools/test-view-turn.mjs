// Orbit the eye around a visible target. No WebGL needed to check the actual visibility flags.
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {CBZ:C, ctx, THREE:T} = loadVerbsVM({mode:"city"});
const root = new T.Group(), camera = new T.PerspectiveCamera(60, 1.7, 0.04, 500);
C.city = {arena:{root}};
C.scene = new T.Scene();
C.scene.add(root);
C.camera = camera;
C.renderer = {};
vm.runInContext(readFileSync(new URL("../src/core/viewscope.js",import.meta.url),"utf8"),ctx);
function panel(x) {
  const m = new T.Mesh(new T.BoxGeometry(3,0.05,3));
  m.position.x = x;
  return m;
}
function check(type, o, change) {
  root.clear();
  root.add(o);
  C.scene.updateMatrixWorld(true);
  C.subtreeSphere(o);
  change(o);
  C.scene.updateMatrixWorld(true);
  let hidden = 0;
  for(let yaw=0; yaw<360; yaw+=5) {
    const a = yaw*Math.PI/180;
    camera.position.set(3*Math.sin(a),2,3*Math.cos(a));
    camera.lookAt(0,0,0);
    C.viewScopePass();
    if (!o.visible) hidden++;
    C.viewScopeRestore();
  }
  console.log(type,hidden,"of 72 camera angles hidden");
  assert.equal(hidden,0);
}
check("static control",new T.Group().add(panel(40),panel(0)),()=>{});
check("late interior",new T.Group().add(panel(40)),g=>g.add(panel(0)));
const turn = new T.Group().add(panel(40));
turn.position.x = 40;
check("rotation",turn,g=>g.rotation.y=Math.PI);
const grow = new T.Group().add(panel(40));
grow.position.x = -80;
check("scale",grow,g=>g.scale.x=2);
const pool = new T.InstancedMesh(new T.BoxGeometry(3,0.05,3).translate(-40,0,0),new T.MeshBasicMaterial(),1);
pool.setMatrixAt(0,new T.Matrix4().makeTranslation(40,0,0));
check("offset prototype",pool,()=>{});
const count = new T.InstancedMesh(new T.BoxGeometry(3,0.05,3),new T.MeshBasicMaterial(),2);
count.setMatrixAt(0,new T.Matrix4().makeTranslation(40,0,0));
count.setMatrixAt(1,new T.Matrix4());
count.count = 1;
check("pool size",count,g=>g.count=2);
const away = new T.Group().add(panel(80));
root.clear(); root.add(away);
camera.position.set(0,1,0);
camera.lookAt(-8,1,0);
C.viewScopePass();
assert.equal(away.visible,false,"an unchanged group behind the camera is still culled");
C.viewScopeRestore();
assert.equal(away.visible,true);
