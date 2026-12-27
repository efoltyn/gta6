import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
import {windowShot} from "./lib/window-shot.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({device,frontier}), C = G.CBZ, T = G.THREE;
Object.assign(C.game,{mode:"city",state:"playing"});
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root,lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
const glass = (x,z,laminated=false) => C.cityRegisterGlass(root,x,1.35,z,2,2.5,.02,0,0,{solid:true,laminated});
const shot = (x,start,end,pane,dt=1/60) =>
  windowShot(C,{x,y:1.16,z:start},{x,y:1.16,z:end},{pane,dt});
function target(x,z) {
  const p = C.cityMakePed(x,z,()=>.45,{allowVisibleSpawn:true,armed:false,archetype:"resident"});
  if (!C.cityPeds.includes(p)) C.cityPeds.push(p);
  p.hp = 250;
  p.group.visible = true;
  p.group.position.copy(p.pos);
  p.group.updateMatrixWorld(true);
  return p;
}
// Real targets behind both faces of bank glazing. Each of the first
// two shots should stop in the same pane, leaving the next one untouched.
for (const sign of [1,-1]) {
  const x = sign*12, pane = glass(x,sign,true), rear = glass(x,2*sign);
  const person = target(x,3*sign);
  for (const dt of [1/30,1/240]) {
    const r = shot(x,-sign,5*sign,pane,dt);
    assert.equal(r.reason,"glass");
    assert.ok(Math.abs(r.blockedAt-1.99)<.002);
    assert.ok(!pane.shattered && !rear.shattered && person.hp === 250);
  }
  const r = shot(x,-sign,5*sign,pane);
  assert.equal(r.reason,"person");
  assert.ok(r.broke && rear.shattered && person.hp < 250);
}
// Multiple ordinary panes in one simulation frame should match a
// higher-rate run, never skipping a fourth pane because of a batch cap.
for (const x of [23,27]) {
  const group = [1,3,5,7,9].map(z=>glass(x,z));
  const beyond = glass(x,11);
  const r = shot(x,0,10,group[0],x===23 ? 1/30 : 1/480);
  assert.ok(r.clear && group.every(w=>w.shattered) && !beyond.shattered);
}
// A concrete wall immediately behind a broken pane remains cover even
// on a cold surface index. No overshoot into the hidden glass either.
const wall = new T.Mesh(new T.BoxGeometry(3,3,.32),new T.MeshBasicMaterial());
wall.position.set(40,1.5,1.38); root.add(wall); root.updateMatrixWorld(true);
C.losAdd(wall);
const pane = glass(40,1), protectedPane = glass(40,1.57);
for(let i=0;i<2;i++) {
  const r=shot(40,-1,4,pane);
  assert.equal(r.reason,"surface");
  assert.equal(r.broke,i===0);
  assert.ok(!protectedPane.shattered);
  assert.equal(C.clearLineOfFire(40,1.16,-1,40,1.16,4),false);
  assert.equal(C.clearLineOfFire(40,1.16,4,40,1.16,-1),false);
}
const behindMuzzle = glass(40,-1.02);
shot(40,-1,4,pane);
assert.ok(!behindMuzzle.shattered);

// Muzzle drawn through the pane at arm's length. The shot starts on
// the shooter's side and cannot damage glass behind their shoulder.
for (const sign of [1,-1]) {
  const x=sign*67, close=glass(x,0,true), behind=glass(x,-sign*.45);
  const rear = new T.Vector3(x,1.35,-sign*.35);
  const fire=()=>C.fpsTraceShot("carbine",x,1.35,.22*sign,0,0,sign,{reach:3,rear});
  assert.equal(fire().kind,"glass");
  assert.equal(close.hp,2);
  assert.equal(fire().kind,"glass");
  assert.equal(fire().kind,"");
  assert.ok(close.shattered && !behind.shattered);
}

// Force a perfect aim roll. The NPC's own attack function consumes the
// ammunition, runs the glass trace, hurts the target and draws the tracer.
const attacker=target(55,-4), victim=target(55,4), screen=glass(55,0,true);
Object.assign(attacker,{rage:victim,kind:"security",weapon:"Carbine",armed:true,ammo:5,attackCD:0});
C.actorOnMark=()=>true;
C.actorMuzzle=()=>({x:55,y:1.35,z:-4});
C.combatIQ.shot=()=>({fire:true,hit:1,dmg:25,cd:.12});
C.CONFIG.NPC_COMBAT_IQ=true;
let end;
C.tracer=(_from,to)=>{end=to.z;};
for(let i=0;i<3;i++) {
  attacker.attackCD=0;
  C.cityNpcAttack(attacker,victim,.1);
  assert.equal(attacker.ammo,4-i);
  if(i<2) assert.ok(Math.abs(end)<.02 && victim.hp===250);
  else assert.ok(screen.shattered && end>3 && victim.hp<250);
}
G.print(JSON.stringify({frontier,device,playerHits:2,blockedSecurityShots:4,closeShots:6,ordinaryPanes:10,npcShots:3}));
