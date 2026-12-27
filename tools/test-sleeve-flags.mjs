// The army's flag rides on the right sleeve, including the commander,
// using the existing cloth program and the same texture as the flagpole.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier");
const G=loadGame({device:frontier?"phone":"desktop",frontier}),C=G.CBZ,T=G.THREE;
Object.assign(C.game,{mode:"city",state:"playing"});
C.cityWorldEnsure();
const catalog=C.cityOutfitCatalog();
const nation=frontier && C.frontier?.realm?.id ? C.frontier.realm.id(2) : "solara";
const make=(build="m",physique="average")=>C.human.build({build,physique,skin:0xc68642,torso:0x555555,legs:0x444444,shoes:0x222222,hair:0x2a1d16});
const wear=(h,rec,iso=false)=>C.cityRecolorRig(h,rec.colors,rec,{iso});
const arm=h=>h.skinSlots.arms[1];
function check(h,id){
  const m=arm(h).material;
  assert.equal(m.userData.sleeveFlag,id);
  assert.equal(h.parts.ra.userData.main,arm(h));
  for(const other of [...h.skinSlots.armsLower,h.skinSlots.arms[0]]) assert(!other.material.userData.sleeveFlag);
  if(!id)return;
  const sh={...T.ShaderLib.lambert,uniforms:{}};
  m.onBeforeCompile(sh);
  assert(sh.fragmentShader.includes("texture2D(uSleeveFlag") && sh.vertexShader.includes("vSleeve ="));
  assert.equal(sh.uniforms.uSleeveFlag.value,C.flags.texture(id));
  if(m.userData.camo)assert(sh.uniforms.uCamo,"patch cannot replace the camo shader");
  const fit=sh.uniforms.uSleeveFit.value;
  const limb=arm(h).geometry.userData.limb,scale=h.group.userData.humanScale;
  const shoulder=(limb.y0-fit.x)*scale;
  assert(Math.abs(shoulder-.13)<.001);
  assert(shoulder-.5/fit.z*scale>.078,"overlapping unit tape");
  assert(1/fit.y*scale<=.083 && 1/fit.y*scale>.045,"patch outside its size range");
  for(const y of [fit.x-.5/fit.z,fit.x,fit.x+.5/fit.z]){
    const half=C.humanLimbHalfAt(arm(h).geometry,y);
    assert(half.hz-Math.abs(half.cz)>.5/fit.y,"flag wraps off the sleeve");
  }
}
let uniforms=0;
for(const build of ["m","f"])for(const body of ["slim","average","muscular","heavy"]){
  const h=make(build,body);
  for(const loadout of ["rifleman","officer","medic"]){
    C.combatKit.wear(h,{loadout,nation,mark:0x888888});
    check(h,nation);
    const first=arm(h).material, children=h.parts.ra.children.length;
    C.combatKit.sleeveFlag(h,"republic");
    check(h,"republic");
    C.combatKit.sleeveFlag(h,nation);
    assert.equal(first,arm(h).material,"material reused");
    assert.equal(children,h.parts.ra.children.length,"no extra mesh");
    C.combatKit.strip(h);check(h,undefined);
    uniforms++;
  }
  const issue=C.cityOutfitFor({archetype:"military",job:"general",nation,band:"adult"});
  assert.equal(issue.uniform,"general");
  wear(h,issue,true);check(h,nation);
  wear(h,catalog.president_suit,true);check(h,undefined);
  wear(h,catalog.soldier);check(h,"republic");
  wear(h,catalog.swat);check(h,undefined);
  uniforms+=2;
}
const a=make(),b=make(),spec={loadout:"rifleman",nation};
C.combatKit.wear(a,spec);C.combatKit.wear(b,spec);
assert.equal(arm(a).material,arm(b).material,"identical uniforms share the patch material");
const texture=C.flags.texture(nation),v=texture.version;
C.flags.setCustom(nation,{layout:"tricolour-h",colors:["#112233","#ffffff","#00cc44"]},true);
assert(texture.version>v,"redesign repaints the worn flag in place");check(a,nation);
const taken=C.cityOutfitOf({char:a,armyUnit:true,milRank:"private",job:"soldier",archetype:"military"});
assert.equal(taken.nation,nation);
wear(C.playerChar,taken);check(C.playerChar,nation);
wear(C.playerChar,catalog.street);check(C.playerChar,undefined);
assert.equal(catalog.soldier.nation,"republic");
assert.equal(catalog.service_dress.nation,undefined);
G.print(JSON.stringify({frontier,nation,uniforms,reused:true,redesign:true,swapped:true}));
