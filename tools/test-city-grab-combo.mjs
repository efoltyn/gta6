// Node-only. Exercise the same named contact options and attack methods as
// touch/desktop, then measure the rendered joints of the two real rigs.
import assert from "node:assert/strict";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { loadGame } from "./lib/city-node.mjs";

function combat() {
  const sim = loadVerbsVM({ mode:"city" }), V = sim.CBZ.verbs;
  for (const hz of [24, 30, 60, 120]) {
    for (const mode of ["clinch", "miss", "hit"]) {
      sim.clearActors(); sim.world();
      const a = sim.actor({x:0,z:0}), b = sim.actor({x:0,z:0.75,yaw:Math.PI});
      const tick = () => sim.frame(1 / hz);
      const grip = mode === "clinch";
      if (grip) assert(V.strike(a, null, {kind:"jab"}));
      const s = grip && V.grab(a, b, {struggle:0});
      for (let i=0; i<3*hz && (s ? s.phase!=="hold" : i<20); i++) tick();
      for (let i=0; i<8; i++) tick();
      if (grip) {
        assert.equal(V.strikeOf(a), null);
        assert.equal(s.phase, "hold");
        assert.equal(V.strike(a, b, {kind:"hook"}), null);
        assert.equal(V.strike(b, a, {kind:"hook"}), null);
      }
      const hands = [[a,"r"],[a,"l"],[b,"r"],[b,"l"]];
      const previous = [], rotations = [];
      let started=0, landed=0, jump=0, change=0, elbow=0, guard=0;
      for (let frame=0; frame<2*hz; frame++) {
        // Press every simulation frame, including during contact + recovery.
        const next = grip ? V.punchHold(a, () => landed++) :
          V.strike(a, mode==="miss"?null:b, {kind:["jab","cross","hook"][started%3],
            onLand(r) { r.reaction="none"; landed++; }});
        if (next) started++;
        tick();
        if (grip) {
          assert.equal(V.holding(a), b);
          assert(s.resA[0]<0.09);
          assert(!V.strikeOf(a));
        }
        for (let i=0; i<(grip?4:2); i++) {
          const [who, side] = hands[i];
          const p = V.handPoint(who.char, side, new sim.THREE.Vector3());
          const q = (side==="l"?who.char.parts.la:who.char.parts.ra).quaternion.clone();
          if (previous[i]) {
            const d = previous[i].distanceTo(p);
            jump = Math.max(jump,d);
            if (next) change = Math.max(change,d);
            if (i===3) guard = Math.max(guard,d);
            elbow = Math.max(elbow,rotations[i].angleTo(q));
          }
          previous[i]=p; rotations[i]=q;
        }
      }
      const stats = {hz,mode,started,landed,peakCm:Math.round(100*jump),transitionCm:Math.round(100*change),guardCm:Math.round(100*guard),armDegrees:Math.round(elbow*180/Math.PI)};
      console.log(JSON.stringify(stats));
      assert(started >= (grip?3:4) && landed<=started);
      if (mode!=="miss") assert(landed>=2);
      if (grip) assert(landed>=started-1 && guard*hz<6);
      assert(jump*hz < 13 && change*hz < 8 && elbow*hz < 72);
      V.cancelStrike(a);
      if (s) s.cancel();
    }
  }
  assert.deepEqual(sim.errors, []);
}

function menu(frontier) {
  const { CBZ:C, errors, print } = loadGame({device:frontier?"phone":"desktop", frontier});
  C.game.mode="city"; C.game.state="playing";
  C.player.pos.set(0,0,0);
  C.playerChar.group.position.copy(C.player.pos);
  const p=C.cityMakePed(0,0.85,C.seedStream("close"), {rigSeed:2222});
  p._spawnHidden=false; p.group.visible=true;
  C.scene.add(p.group); C.cityPeds.push(p);
  const V=C.verbs, actor=V.playerActor(), I=C.interactions;
  const cand={t:p,kind:"ped",layers:["ped","ped:civ"],d:0.85};
  const row=() => I.wordsOf(cand);
  // With exactly one other word, the old fold put Grab outside Get rough.
  const api={alive:()=>true, label:o=>o.id, fire:o=>o.id};
  const actions=["one-off","ped-mug","ped-pickpocket","threaten","rs-hand-grab"].map(id=>({id}));
  const folded=C.peopleWords.fold(cand,actions,api);
  const menu=folded.find(o=>o.label==="Get rough");
  assert.deepEqual(menu.next().map(o=>o.id), ["to-rob","threaten","rs-hand-grab"]);
  assert(folded.find(o=>o.id==="rs-hand-grab" && o.silent));
  // Now drive the real candidate and registered actions on the city actor.
  p._iopts=[{id:"one-off",label:"Ask",onSelect(){}}];
  const rough=row().find(o=>o.label==="Get rough");
  assert(rough);
  rough.fn();
  const options=row();
  assert.deepEqual(options.map(o=>o.label),["Rob","Threaten","Grab"]);
  options[2].fn();
  const s=V.sessionOf(actor);
  assert.equal(s?.verb,"grab"); assert.equal(s.t,p);
  const tick=()=>{
    C.now+=1000/60;
    C.animChar(C.playerChar,0,1/60); C.animChar(p.char,0,1/60);
    V.update(1/60);
  };
  for(let i=0;i<180 && s.phase!=="hold";i++) tick();
  assert.equal(s.phase,"hold");
  const hp=p.hp;
  for(let i=0;i<30;i++) {
    C.grapple.punch();
    assert(!C.melee.trigger(true));
    C.melee.trigger(false);
    tick();
    assert.equal(V.holding(actor),p);
    assert(!V.strikeOf(actor));
    if (i<12) assert.equal(p.hp,hp);
  }
  assert(p.hp<hp && p.hp>0);
  print({frontier, options:options.map(o=>o.label),hp:p.hp});
  assert.deepEqual(errors,[]);
}
if (process.argv.includes("--menu")) menu(process.argv.includes("--frontier"));
else combat();
