// Local appointments exercise the normal call surface and the city errand
// navigator. No renderer, microphone, network peer or storage required.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source = file=>readFileSync(new URL("../src/city/"+file+".js",import.meta.url),"utf8");
for (const frontier of [false,true]) {
  const ticks=new Map(), hearings=[];
  let mark=null;
  const person=(name,x,z)=>({name,pos:{x,y:0,z},target:{set(x,y,z){Object.assign(this,{x,y,z});}},state:"walk"});
  const friend=person("Alex",50,12), boss=person("Dana",40,20), vp=person("Morgan",46,10);
  const record={id:"42",name:friend.name,friend:true};
  const C={FRONTIER:frontier,game:{mode:"city",state:"playing",cityWorld:{}},city:{arena:{}},player:{pos:{x:4,y:0,z:5}},
    cityDialogue:{contacts:()=>[record],contactPed:()=>friend},
    cityGangs:[{id:"grove",bossName:boss.name,boss,name:"Grove"}],cityGangStanding:()=>0,
    cityPersonWake(p,hold){ if (hold) p._recKeep=true;p._dormant=false; },
    citySay(p,s){hearings.push([p,s]);},cityByCorners:(x,z,goal)=>[{x:25,z:7},goal],
    onAlways:(id,fn)=>ticks.set(id,fn),onUpdate(){},
    fullMap:{waypoint:()=>mark,clearWaypoint(){mark=null;},setWaypoint(x,z,name,options){return mark={x,z,name,...options};}}
  };
  const sandbox=vm.createContext({CBZ:C,console,THREE:{Vector3:class{}},performance:{now:()=>0},addEventListener(){},setTimeout(){}});
  sandbox.window=sandbox;
  for (const file of ["errand","phone_meet","phone_apps"]) vm.runInContext(source(file),sandbox,{filename:file});
  const A=C.phoneApps, M=C.phoneMeet, tick=ticks.get(.48);
  const choices=id=>Array.from(A.call(id).choices,c=>c.label);
  const call=(id,choice)=>{A.call(id);return A.choose(choice);};
  for (const id of ["police-dispatch","dispatch","crew","facility:Central","jet"]) assert.equal(A.canInvite(id),false);
  assert.ok(A.canInvite("met:42"));
  friend.moveOrder={_street:true};
  assert.deepEqual(choices("met:42").slice(0,2),["Invite here","Ask to visit"]);
  assert.ok(A.choose("come").ok);
  tick(.1);
  assert.equal(friend.pos.x,50);
  assert.equal(friend.controlled,true);
  assert.equal(friend.target.x,25);
  assert.equal(friend._errandTo.x,4);
  assert.equal(friend._errandTo.z,5);
  assert.equal(mark,null);
  friend.pos={x:5,y:0,z:5};tick(.1);
  assert.equal(hearings[0][0],friend);
  assert.equal(friend._recKeep,false);
  assert.equal(friend.controlled,false);
  assert.equal(M.active("met:42"),false);
  friend.pos={x:20,y:0,z:10};
  assert.ok(call("met:42","visit").ok);
  assert.deepEqual(mark,{x:20,z:10,name:"Alex",exact:true});
  tick(.1);
  mark={x:-1,z:-1}; // Player changed destination. Don't clear it on expiry.
  tick(999);
  assert.equal(mark.x,-1);
  assert.equal(friend.controlled,false);
  for (const k of ["dead","ko","restraint","inCar"]) {
    friend[k]=1; assert.equal(call("met:42","come").ok,false,k); delete friend[k];
  }
  assert.ok(call("gang:grove","come").pending);
  assert.ok(A.choose("visit").ok);
  assert.equal(mark.name,boss.name);
  assert.equal(mark.x,boss.pos.x);
  tick(999);assert.equal(mark,null);
  C.cityGangStanding=()=>-70;
  assert.equal(call("gang:grove","come").ok,false);
  assert.ok(call("met:42","come").ok);
  friend._errandTo={x:-4,z:-4};tick(.1);
  assert.equal(M.active("met:42"),false);
  assert.equal(friend._errandTo.x,-4); // another job took over
  C.warroom={nation:()=>"us"};
  C.presidentStaff={person:id=>id==="vp"?vp:null};
  let asked;
  C.presidentMeet={who:id=>id==="vp"?vp:null,bodyOf:()=>vp,ask(id){asked=id;return {verdict:"now",line:"Yes."};}};
  const options=choices("vp");
  assert.ok(options.includes("Invite") && options.includes("Ask to visit"),JSON.stringify(options));
  assert.ok(A.choose("come").ok); assert.equal(asked,"vp");
  assert.ok(call("vp","visit").ok);assert.equal(mark.x,vp.pos.x);
  C.game.state="title";tick(.1);assert.equal(mark,null);C.game.state="playing";
  C.frontier={seats:[{x:640,nx:1,z:240,nz:0}],moves:{mine:()=>0}};
  assert.ok(M.visit("staff:0","Mika",false).ok);
  tick(999);assert.equal(mark,null);
  console.log(frontier?"Frontier":"Gang City","local contacts, routing, refusal, counteroffer, custody, cleanup and president passed");
}
