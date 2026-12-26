// Simulate the title controls, canvas painting, role changes and room overlay.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
function trial(frontier) {
  const storage=new Map(), records={}, painted=[];
  const CBZ={FRONTIER:frontier,game:{state:"title",mode:"city",cityOrigin:"pilot",cityWorld:{}},
    polity:{get:id=>records[id],list:()=>[]},onUpdate(){},net:{guest:()=>false},presidency:{status:()=>({seat:true})}};
  if(frontier) CBZ.frontier={places:Array.from({length:17},(_,i)=>["Town "+i,0,0])};
  let dialog, commits=0;
  const ctx={console,CBZ,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    Option:class{constructor(text,value){this.text=text;this.value=value;}},
    document:{createElement:()=>new Element(),getElementById:()=>dialog,querySelector:()=>null,body:{appendChild:d=>{dialog=d;}}}};
  class Element {
    constructor(){this.controls={};this.children=[];this.events={};this.width=600;}
    setAttribute(){} addEventListener(k,fn){this.events[k]=fn;}
    add(o){this.children.push(o);this.value??=o.value;}
    get selectedOptions(){return this.children.filter(c=>c.value===this.value);}
    replaceChildren(){this.children=[];}
    appendChild(child){this.children.push(child);}
    showModal(){this.open=true;} close(){this.events.close();} remove(){dialog=null;}
    querySelector(k){return this.controls[k]??=new Element();}
    getContext(){return new Proxy({fillRect(){painted.push(true);}},{get:(t,k)=>t[k]??(()=>{})});}
  }
  ctx.window=ctx.self=ctx;
  vm.createContext(ctx);
  const run=k=>vm.runInContext(readFileSync(new URL("../src/"+k+".js",import.meta.url),"utf8"),ctx,{filename:k});
  run("city/flags");run("city/country_setup");
  if(frontier) run("frontier/realm");
  const F=CBZ.flags, g=CBZ.game;
  let S=CBZ.countrySetup;
  const keys=S.ids(), foreign=keys[1];
  assert.equal(keys.length,frontier?18:5);
  for(const id of keys)records[id]={id,name:frontier&&id.startsWith("frontier")?"Town":F.NATIONS[id].name};
  CBZ.cityWorldCommit=()=>commits++;
  S.open();assert(!dialog);
  g.cityOrigin="president";
  S.open();assert(dialog.open);
  const el=k=>dialog.querySelector(k);
  const select=(k,value)=>{el(k).value=value;el(k).onchange();};
  const enter=n=>{el("input").value=n;el("input").oninput();};
  enter("Not saved");el("[data-close]").onclick();assert(!dialog);
  S.start("president");assert(!S.name("republic"));
  S.open();
  for (const id of keys) select("[data-which]",id);
  select("[data-which]","republic"); enter("  République    Côte-d'Or  ");
  select("[data-layout]","diagonal");select("[data-emblem]","laurel-star");
  const swatch=el("[data-colors]").children[0].children[0];swatch.value="#00aa44";swatch.oninput();
  select("[data-which]",foreign);enter("東京");select("[data-layout]","nordic");
  assert.equal(F.custom(foreign),null);
  el("[data-save]").onclick();
  run("city/country_setup"); S=CBZ.countrySetup;
  assert.equal(F.custom("republic"),null);S.start("president");
  assert.equal(S.name("republic"),"République Côte-d'Or");
  assert.equal(records.republic.name,S.name("republic"));
  if(frontier){assert.equal(CBZ.frontier.realm.name(1),"東京");assert.equal(records[foreign].name,"Town");}
  else assert.equal(records[foreign].name,"東京");
  assert.equal(F.custom("republic").colors[0],"#00aa44");
  assert.equal(F.custom(foreign).layout,"nordic");
  const saved=JSON.parse(JSON.stringify(g.cityWorld)), snap=S.snapshot();
  assert.equal(Object.keys(snap.names).length,2);
  g.cityWorld={}; S.start("pilot");assert(!S.name("republic"));assert(!F.custom(foreign));
  S.stage({[foreign]:{name:"wrong career"}});S.start("pilot");assert(!S.name(foreign));
  S.receive(snap);assert(!S.name(foreign));
  CBZ.net.guest=()=>true;
  S.receive(snap);assert.equal(S.name(foreign),"東京");assert.equal(F.designFor("republic").layout,"diagonal");
  assert(!g.cityWorld.flags && !g.cityWorld.countryNames);
  S.receive({names:{republic:"<a>"},flags:{republic:{layout:"stripes-canton",stripes:1e9,colors:["red"]}}});
  assert.equal(S.name("republic"),"a");assert(!F.designFor("republic").custom);
  S.receive(null);CBZ.net.guest=()=>false;
  g.cityWorld=saved;S.start("president");
  assert.equal(F.custom("republic").layout,"diagonal");
  ctx.prompt=()=>"New Republic";S.rename("republic");assert.equal(commits,1);
  assert.equal(records.republic.name,"New Republic");
  S.open();el("[data-reset]").onclick();el("[data-save]").onclick();S.start("president");
  assert(!S.name("republic"));assert(!F.custom("republic"));assert.equal(S.name(foreign),"東京");
  assert(painted.length>keys.length);
  run("entities/career_build");
  const get=(i,j)=>CBZ.careerBuild.stats([i,j]);
  for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
    const s=get(i,j);
    assert.equal(s.height,get(i,0).height);
    assert.equal(s.weight,get(0,j).weight);
    if(i)assert(s.speed<get(i-1,j).speed && s.strength>get(i-1,j).strength);
    if(j)assert(s.speed<get(i,j-1).speed && s.strength>get(i,j-1).strength);
  }
  console.log("PASS",frontier?"Frontier":"Gang City",keys.length,"countries, save, restore, guest & 441 physical builds");
}
trial(false);trial(true);
