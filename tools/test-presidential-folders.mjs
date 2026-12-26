import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

function desk(touch, blocked = false) {
  const stamps = [], actions = [], ticks = {};
  const noop = ()=>{};
  const draw = new Proxy({measureText:s=>({width:s.length*10}),fillText:s=>stamps.push(s),
    createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop});
  const element = ()=>({appendChild:noop,setAttribute:noop,style:{setProperty:noop},classList:{toggle(k,v){this[k]=v},add(k){this[k]=true},contains(k){return !!this[k]}},addEventListener:noop,getContext:()=>draw});
  const document = {createElement:element,head:element(),body:element(),documentElement:element(),addEventListener:noop};
  const ctx = vm.createContext({console,performance,document,addEventListener:noop,setInterval:noop});
  ctx.window = ctx;
  const load = f=>vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
  load("vendor/three.r187");
  const T = ctx.THREE;
  const C = ctx.CBZ = {game:{state:"playing",mode:"city"},player:{pos:{x:0,y:0,z:0}},touchMode:touch,
    onUpdate:(k,f)=>ticks[k]=f, onAlways:noop, cmat:c=>new T.MeshLambertMaterial({color:c}), boxGeom:(...v)=>new T.BoxGeometry(...v),
    presidency:{status:()=>({seat:true}),buttons:()=>[{key:"curfew",ok:!blocked}],press:k=>{actions.push(k);return {ok:true}}}};
  load("city/president_office");
  load("city/president_dock");
  const O=C.presidentOffice;
  O._room.desk = new T.Group();
  O._room.L={pile:{x:-.78,z:.26},open:{x:0,z:.24}};
  O._room.rec={floorY:0,approach:{x:0,z:0,nx:0,nz:1,tx:1,tz:0,depth:9,span:9}};
  const refresh=()=>{ticks[39.4](.1);ticks[39.4](.1);return C.presDock.audit()};
  return {O,C,actions,refresh,stamps};
}
for(const touch of [true,false]) for(const decision of ["Sign","Veto","Put down"]) {
  const {O,C,actions,refresh,stamps}=desk(touch);
  O._M.counts.protests=1;
  O._issue();
  assert.match(O._openFolder(0),/^f:curfew/);
  const view = refresh();
  assert(view.on && view.reading);
  assert.equal(view.buttons.join("|"),"Sign|Veto|Put down");
  assert(stamps.join(" ").includes("one street protest."));
  assert(C.presDock._press(decision));
  assert.equal(O._M.decisions,decision==="Put down"?0:1);
  assert.equal(actions.length,decision==="Sign"?1:0);
  if(decision==="Veto") assert(stamps.includes("VETOED"));
  if(decision==="Put down") assert(!C.presFolderOpen);
  C.presDock._press("Put down");
  assert.equal(O._M.folders[0].state,decision==="Put down"?"closed":decision==="Sign"?"signed":"returned");
}
for (const [info,yes,no,want,blocked] of [
  [true,"File it","File it","File|Put down"],
  [false,"Expand raids","Halt sweeps","Expand raids|Halt sweeps|Put down"],
  [false,"Sign","Send back","Put down",true],
  [false,"Sign","Veto","Sign|Veto|Put down"],
]) {
  const {O,refresh}=desk(false,blocked);
  O.offer({via:"folder",who:{name:"Aide"},memo:{body:["Test"],subject:"Bill"},info,yes:{label:yes,order:blocked?"curfew":null},no:{label:no}});
  O._open();
  assert.equal(refresh().buttons.join("|"),want);
}
console.log("Folder decisions passed for keyboard/mouse and touch. File, crisis choices, blocked orders and bill veto preserved.");
