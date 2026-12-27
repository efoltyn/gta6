// Node only. Build the actual player bodies and exercise the title and meter
// event paths without allocating a WebGL context.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const ctx=vm.createContext({console,performance,URL,requestAnimationFrame:()=>1,cancelAnimationFrame(){},
  setTimeout(fn){ctx.later=fn;return 1;},clearTimeout(){},Option:class{}});
ctx.window=ctx.self=ctx;
const run=f=>vm.runInContext(read("src/"+f+".js"),ctx,{filename:f});
const storage=()=>{const map=new Map(); return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
ctx.localStorage=storage();ctx.sessionStorage=storage();
const C=ctx.CBZ={TUNE:{playerRadius:.38},game:{state:"title",mode:"city"},CONFIG:{},onAlways(){},onUpdate(){},on(){}};
for(const f of ["vendor/three.r187","world/materials","systems/fphands","entities/footwear","entities/facedata","entities/faces","entities/character"])run(f);
C.scene=new ctx.THREE.Scene();
run("entities/player");
assert.equal(C.readPlayerLook(),null);
assert.equal(C.playerChar.skinTone,0xf0c39a);
const rows=C.playerLookChoices();
for(const bad of [null,"abc",{},[0,1],Array(9),[0,1,2,3,4,5,0,1,-1],[0,1,2,3,4,5,0,1,2.1],rows.map(a=>a.length)]) {
  assert.equal(C.playerLookOptions(bad),null);
  assert.equal(C.savePlayerLook(bad),false);
}
for(let k=0;k<12;k++){
  const chosen=rows.map(a=>k%a.length);
  assert.ok(C.savePlayerLook(chosen));
  run("entities/player");
  const rig=C.playerChar;
  assert.equal(rig.skinTone,rows[1][chosen[1]]);
  assert.equal(C.charHairStyle(rig),rows[2][chosen[2]]);
  const face=C.faces.partsOf(rig.faceRest.id),who=rows[6][chosen[6]];
  if(typeof who==="string") assert.equal(C.faces.HER[face.her],who);
  assert.equal(face.seed,chosen[7]*5);
  assert.equal(C.getPlayerBuild(),k%2?"f":"m");
  assert.deepEqual([...C.readPlayerLook()],[...chosen]);
  assert.ok(new ctx.THREE.Box3().setFromObject(rig.group).isEmpty()===false);
}
C.FRONTIER=true;
run("entities/player");
assert.equal(C.readPlayerLook(),null);
console.log("12 real player rigs, validation and separate city / Frontier saves passed");
class El{
  constructor(name){this.name=name;this.children=[];this.style={setProperty(){}};this.sel={};this.listeners={};}
  appendChild(child){child.parentNode=this;this.children.push(child);return child;}
  setAttribute(k,v){this[k]=v;}
  addEventListener(k,f){this.listeners[k]=f;}
  showModal(){this.open=true;}
  querySelectorAll(q){return this.sel[q]??=[new El(q),new El(q)];}
  add(){}
  querySelector(q){return this.children.find(c=>"."+c.className===q)|| (this.sel[q]??=new El(q));}
}
const doc=ctx.document=new El("document");
doc.body=new El("body");doc.head=new El("head");doc.createElement=n=>new El(n);
const btn=new El("player"),country=new El("country");
doc.getElementById=id=>id==="careerBuild"?doc.body.children.at(-1).querySelector("#careerBuild"):({customizePlayer:btn,customizeCountry:country})[id];
run("entities/career_build");
run("city/mugshot");
const order=C.cityMugshotOrder;
let ops=0,preview=null,refreshed=false;
C.countrySetup={open(){ops++;}};
C.cityMugshotOrder=(spec,opts)=>({ask(f){preview=order(spec,opts).O;f("data:image/png;base64,");}});
ctx.location={href:"https://local/game.html",replace(){refreshed=true;}};
run("systems/title_hub");
C.game.cityOrigin="pilot";country.listeners.click();assert.equal(ops,0);
C.game.cityOrigin="president";country.listeners.click();assert.equal(ops,1);
btn.listeners.click();
const dialog=doc.body.children.at(-1);
assert.ok(dialog.open);
const features=dialog.querySelector(".features");
assert.equal(features.children.length,8);
features.children[1].children[1].children[11].onclick();
ctx.later();
assert.equal(preview.L.skin,rows[1][11]);
assert.equal(preview.how,"bust");
const build=dialog.querySelector("#careerBuild");
const [height,weight]=build.querySelectorAll("input");
const sizes=[];
for (const [a,b] of [[0,20],[20,20],[20,0],[4,18]]) {
  height.value=a;weight.value=b;
  height.listeners.input();weight.listeners.input();build.listeners.input();
  ctx.later();
  assert.equal(preview.how,"body");
  const stats=C.careerBuild.stats([a,b]);
  assert.equal(preview.L.own.stature,stats.height);
  assert.equal(preview.L.own.physique,stats.physique);
  assert.equal(C.careerBuild.stats().height,1);
  const body=C.makeCharacter({...preview.L.own,legs:0x39414f,torso:0x8a939c,collar:0x8a939c,arms:0x8a939c,shoes:0x2b2b2b});
  sizes.push(new ctx.THREE.Box3().setFromObject(body.group).getSize(new ctx.THREE.Vector3()).y);
}
assert.ok(sizes[1]>sizes[0]*1.2 && sizes[1]<2.32);
console.log("Body preview heights in metres",sizes.map(v=>v.toFixed(3)));
dialog.querySelector("[data-save]").onclick();
assert.ok(refreshed);
run("entities/career_build");run("entities/player");assert.equal(C.playerChar.skinTone,rows[1][11]);
assert.equal(C.playerChar.stature,preview.L.own.stature);
assert.equal(C.playerChar.physique,preview.L.own.physique);
console.log("President gate, editor controls, portrait request and saved model passed");
// whose loading screen it is, and which steps it is told of (the screen itself: tools/boot-meter-check.mjs)
let shown=null; C.loadScreen={GAMES:{city:1,frontier:1,escape:1},load(id,o){shown={id,o};},active:()=>false}; doc.documentElement={classList:{contains:()=>false}};
run("systems/bootprogress");
for(const frontier of [true,false]){
  C.FRONTIER=frontier;
  C.bootMeter.show("city");
  assert.equal(shown.id,frontier?"frontier":"city");
  const keys=shown.o.steps.map(s=>s[0]);
  assert.ok(["city:core","city:pop","city:traffic","boot:frames"].every((k,i,a)=>keys.indexOf(k)>=0 && (!i||keys.indexOf(k)>keys.indexOf(a[i-1]))));
  assert.ok(shown.o.steps.every(s=>s[1]>0));
}
console.log("Both loading identities and their steps passed");
