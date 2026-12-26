// The detail and the civilian it replaced share one real rig. Check both
// the atlas skirt and the extra wornkit shell, including a legacy coat.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";
const ctx=vm.createContext({console,performance,document:fakeDocument(),addEventListener(){},setInterval(){}});
ctx.window=ctx.self=ctx;
const C=ctx.CBZ={CONFIG:{},game:{mode:"city"},cityPeds:[],onUpdate(){},onThird(){},onAlways(){},on(){}};
for(const f of ["vendor/three.r187","world/materials","systems/fphands","entities/footwear","entities/character","entities/eyewear","city/clothes","city/outfits","entities/wornkit","city/peds","city/occupy"]) {
  vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
}
C.city={arena:{root:new ctx.THREE.Group()}};
const cat=C.cityOutfitCatalog(), legacy={...cat.detail,worn:"longcoat",wornHex:0x17181c};
function trousers(ch){
  assert.equal(ch._wears.uniform,"detail");
  assert(!ch._skirtMesh?.visible);
  assert(!/coat|skirt|robe/.test(ch._wornKit?.userData.kind || ""));
  assert(ch._jacketMesh?.visible && ch._detailKit && ch._detailShades);
  for(const row of ["legs","legsLower"]) assert(ch.skinSlots[row].every(m=>m.visible && m.parent));
}
let casts=0, rigs=0;
for(const mode of ["city","frontier","president"]) for(const gender of ["f","m"]){
  C.game.mode=mode;
  for(const job of ["secret service","Secret Service Director","close protection"]) for(let seed=1;seed<=1024;seed++){
    const fit=C.cityOutfitFor({job,sex:gender,seed,archetype:job==="secret service"?"security":"professional"});
    assert.equal(fit,cat.detail);
    assert.equal(fit.worn,undefined);
    casts++;
  }
  const p=C.cityPostNpc(2,2,{job:"secret service",archetype:"security",gender,age:35,rigSeed:401,outfit:"dress",allowVisibleSpawn:true,rng:()=>.48});
  assert(p?.char);
  const ch=p.char;
  trousers(ch);
  C.cityRecolorRig(ch,cat.dress.colors,cat.dress);
  assert(ch._skirtMesh?.visible);
  C.wornKit.wear(ch,"longcoat",legacy.wornHex);
  assert(ch._wornKit?.userData.kind==="longcoat");
  p._wornOutfit=cat.dress; p._crowd=true;
  C.cityRedressPed(p);
  trousers(ch);
  C.cityRecolorRig(ch,legacy.colors,legacy);
  trousers(ch);
  p._wornOutfit=null;
  C.cityRecolorRig(ch,cat.dress.colors,cat.dress);
  C.cityRedressSoon(p);
  trousers(ch);
  for(const step of C.cityDressSteps(ch,cat.detail.colors,cat.detail)) trousers(ch);
  trousers(ch);
  p.job="civilian"; p._wornOutfit=cat.dress;
  C.cityRedressPed(p);
  assert(ch._skirtMesh.visible,"civilian clothing should still work");
  rigs++;
}
console.log("PASS",casts,"casts without a coat shell,",rigs,"spawn, civilian, pooled, legacy, deferred and off-duty cycles.");
