import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"),device=process.argv.includes("--phone")?"phone":"desktop";
const G=loadGame({frontier,device}), C=G.CBZ,T=G.THREE, P=C.player,B=C.airline;
C.game.mode="city"; C.game.state="playing";
const A=C.city.arena={root:new T.Group(),minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,roads:[],lots:[],shopLots:[],groundHeightAt:()=>0};
C.scene.add(A.root);P.pos.set(0,0,0);
const by=(order,sub)=>C.updaters.find(t=>t.order===order&&String(t.fn).includes(sub)).fn;
const tick=by(42.9,"tickClock"), cabin=by(55.2,"cabinHold"), takeover=by(43,"wire()");
const jobs=[]; C.farStand={later:it=>jobs.push(it)};
if(frontier)C.frontier.airportRecords();
const fixtures={}, zones={};
for (const [key,lookup] of [["registerFixtures",fixtures],["registerZone",zones]]) {
  const fn=C.interactions[key];
  C.interactions[key]=spec=>{lookup[spec.id]=spec;return fn(spec);};
}
const start=performance.now(), samples=[];
while (!B.lines().length || B.now()==null) {
  const t=performance.now(); tick(1/60); samples.push(performance.now()-t);
  assert.ok(samples.length<5000);
}
const ms=performance.now()-start, cold=samples.shift();samples.sort((a,b)=>a-b);
G.print({frontier,device,bootMs:ms,coldStepMs:cold,otherPeakMs:samples.at(-1),p95:samples[Math.floor(samples.length*.95)],slices:samples.length+1,period:B.period()});
const ap=C.airports.filter(a=>a.desk)[Number(process.env.FIELD)||0];
const journey=process.argv.includes("--journey");
if(journey){
  const record=ap.spec.rec||C.airfieldRecord(ap.spec);
  ap.spec.rec=Object.assign({},record,{ap});
  const raised=C.buildAirfield(A,ap.spec);
  G.print("built",ap.id,ap.terminal?.plan?.sec?.lanes?.length,!!ap.group?.parent,raised===ap);
  assert.ok(ap.terminal&&ap.group.parent);
}
const deskTick=by(42.95,"airline_desk");
deskTick(.016);
const desk=zones.airline_desk;P.pos.set(ap.desk.x,0,ap.desk.z);
const d=desk.find(P.pos.x,P.pos.z).to[0], checks=[];
const law=frontier && journey, F=C.frontier, realCheck=C.travelCheck;
let allow=false,fee=50;
const price=30000;
C.cityWorldEnsure(); C.game.cash=price;
if(law) {
  const idx=F.places.findIndex(p=>p[0]===d.to.city), src=F.places.findIndex(p=>p[0]===ap.city);
  C.game.cityWorld.passport={citizen:F.lands.id(src),visas:{},stamps:{}};
  Object.assign(F.realm.row(idx),{entry:"fee",entryForm:F.state.form(idx)});
  F.realm.likes=()=>0;F.realm.allied=()=>false;
  F.atWar=()=>true;
  const blocked=realCheck({...d,ticket:d,stage:"desk"});
  assert.equal(blocked.ok,false);assert.ok(blocked.msg.includes("war"));
}
C.travelCheck=payload=>{
  const {stage,ticket,from,to}=payload;
  assert.equal(from,d.from);assert.equal(to,d.to);
  checks.push(stage);
  if(law)return realCheck(payload);
  if(!allow)return {ok:false,msg:"Travel restricted."};
  if(stage==="gate"){assert.equal(ticket,C.airlineTicket);ticket.paid=true;}
  if(stage==="arrival")assert.ok(ticket.paid);
  return {ok:true,fee};
};
desk.options[0].onSelect();
assert.equal(C.airlineTicket,null);
assert.equal(C.game.cash,price);
allow=true;
if(law) {
  F.atWar=()=>false;
  const quote=realCheck({...d,ticket:d,stage:"desk"});
  G.print("policy",quote);
  fee=quote.fee;assert.ok(fee>0);
}
assert.ok(desk.options[0].label().includes(fee+" entry"));
C.game.cash=d.price-1;
desk.options[0].onSelect();
assert.equal(C.airlineTicket,null);
C.game.cash=price;
desk.options[0].onSelect();
assert.equal(C.game.cash,price-d.price);
assert.ok(C.fullMap.waypoint().label.includes(d.flight));
assert.equal(C.airlineTicket.line,d.line);
C.dayCount=()=>Math.floor((d.board+4)/(C.dayCycleSeconds()||2880));C.citySunHour=()=>((d.board+4)*24/(C.dayCycleSeconds()||2880)+6)%24;
P.pos.set(d.gate.x,0,d.gate.z); C.camera.position.copy(P.pos);
let pc=0,pj=0,pt=0,t0=performance.now();
for(let n=0;n<360;n++){
let t=performance.now();tick(.016);pt=Math.max(pt,performance.now()-t);
t=performance.now();if(jobs.length&&jobs[0].next().done)jobs.shift();pj=Math.max(pj,performance.now()-t);
t=performance.now();cabin(.016); takeover(.016);pc=Math.max(pc,performance.now()-t);
}
G.print({runtime:performance.now()-t0,cabinPeak:pc,templatePeak:pj,tickPeak:pt});
const rec=d.line.rec;
G.print("schedule",JSON.stringify(B.lines().map(l=>[l.phase,...l.legs.map(g=>[g.at,g.stand,g.film.dur,g.film.plan.residual,g.film.plan.samples,g.film.a.reduce((x,y)=>x+y,0)])])));
assert.ok(rec && d.line.on);
const life=by(33.8,"populateAircraftCabins");for(let n=0;n<24;n++)life(.26);
const officer=rec.group.userData.cabin.seats.find(s=>s.occupant?._airMarshal)?.occupant;
assert.ok(officer?.name && C.cityHeadLabel(officer)===officer.name && !officer.armed);
const agent={name:"Jane Miller",job:"intelligence agent"};
C.citySetCover(agent,{role:"Clerk",org:"agency"});
assert.equal(C.cityPersonTitle(agent),agent.name);
assert.equal(C.cityTitle(agent),"");
C.cityBurnCover(agent);
assert.ok(C.cityTitle(agent));
C.airlinePin(d,true);assert.ok(C.fullMap.waypoint().label.includes("Board"));
assert.equal(C.cityBoardMilitaryVehicle(rec),false);
assert.equal(C.airDoorTry(false),false);
const foot=C.cityStairFoot(rec);
if (journey) {
  while(B.now()<d.board)tick(.2);
  const game=C.game, airport=by(34.2,"guards(ap)"), lane=ap.plan.sec.lanes[1]+.96, line=ap.plan.sec.zLine;
  const follow=(lx,lz)=>{const w=ap.toWorld(lx,lz);P.pos.set(w.x,ap.plan.sec.y,w.z);airport(.05);};
  C.cityWorldEnsure(); game.cityInv={}; C.cityEcon.add("Grenade",2); C.cityEcon.add("C4 Charge",1); C.cityEcon.add("Car Bomb",3);
  C.cityGiveWeapon("Pistol");game.cityHolstered=true;game.cityMeleeStowed="Knife";
  follow(lane,line+2);follow(lane,line+.1);
  assert.ok(C.airportLife.stats().alarm);
  assert.equal(ap._signals.colors[1],0xff493a);
  fixtures.airport_arch.verbs[0].onSelect();
  assert.equal(game.cityMeleeStowed,null);assert.equal(C.weaponInventory.length,0);
  assert.equal(C.cityEcon.count("Grenade"),0);assert.equal(C.cityEcon.count("C4 Charge"),0);assert.equal(C.cityEcon.count("Car Bomb"),0);
  for(let i=0;i<20;i++)follow(lane,line+.1);
  assert.ok(checks.includes("security"));
  const gx=ap._ways.gates[ap.gates.indexOf(d.gate)], zz=ap.plan.z0;
  follow(gx,zz+2);follow(gx,zz+.8);
  assert.equal(C.airlineTicket.gateStamp,d.gate.id);
  follow(gx,zz+2);follow(gx,zz+.8);
  assert.equal(checks.filter(s=>s==="gate").length,1);
}
P.pos.set(foot.x,0,foot.z);
if (B.now()<d.board) assert.equal(C.airDoorTry(false),false);
while(B.now()<d.board)tick(.2);

G.print("boarding", ap.id, "now", B.now(), "opens",d.board, "closes", d.shut, "at",d.line.stoodAt?.id,d.gate.id, d.line.pose.ph, d.line.pose.leg, d.leg);assert.equal(C.airDoorTry(false),true);
const step=dt=>{tick(dt);takeover(dt);cabin(dt);C.camera.position.copy(P.pos);};
for(let i=0;i<35;i++)step(.016);
assert.ok(P.pos.y>0 && P.pos.y<rec.group.userData.cabin.floorTop);
for(let i=0;i<130;i++)step(.016);
assert.ok(C.cityCabinAboard(rec));
assert.ok(!C.fullMap.waypoint());
const walk=(x,z)=>{
  const h=rec.heading;
  P.pos.x+=x*Math.cos(h)+z*Math.sin(h);
  P.pos.z+=z*Math.cos(h)-x*Math.sin(h);
  cabin(.016);
};
walk(-.4,.35);
const startSeat=C.cityCabinPlace(rec);
for(let i=0;i<35;i++)walk(-.15,0);
assert.ok(C.cityCabinPlace(rec).x < startSeat.x-4);
assert.equal(fixtures.seize_cockpit.list(),null);
for(let i=0; i<4800 && d.line.pose.y<50; i++)step(.2);
assert.ok(d.line.pose.y>=50);
assert.ok(C.cityCabinAboard(rec));
assert.equal(C.hijack.now(),null);
const here=C.cityCabinPlace(rec);
for(let i=0;i<18;i++)walk(-.15,0);
assert.ok(C.cityCabinPlace(rec).x < here.x-2);
if (journey) {
  for(let i=0;i<5500&&C.airlineTicket;i++)step(.2);
  assert.equal(C.airlineTicket,null);
  assert.equal(checks.filter(s=>s==="arrival").length,1);
  assert.equal(d.line.pose.ph,B.PH.stand);
  assert.equal(d.line.stoodAt,d.line.legs[d.leg].film.gt);
  for(let i=0;i<72;i++)walk(.12,0);
  const exit=zones.airliner_cabin.options[0];
  assert.ok(exit.canShow());
  const dock=rec.group.userData.bridgeDock, landing=dock||C.cityStairFoot(rec);
  exit.onSelect();
  for(let i=0;i<47;i++)step(.016);
  if(!dock)assert.ok(P.pos.y>0&&P.pos.y<rec.group.userData.cabin.floorTop);
  for(let i=0;i<180;i++)step(.016);
  assert.ok(!C.cityCabinAboard(rec));
  assert.ok(Math.hypot(P.pos.x-landing.x,P.pos.z-landing.z)<.01);
  assert.ok(C.airportLife.held());
  C.airportLife.giveBack(); C.airportLife.giveBack();
  assert.equal(C.game.cityMeleeStowed,"Knife");
  assert.equal(C.weaponInventory.length,1);
  assert.equal(C.cityEcon.count("Grenade"),2);
  assert.equal(C.cityEcon.count("C4 Charge"),1);
  assert.equal(C.cityEcon.count("Car Bomb"),3);
  if(law)assert.equal(C.game.cash,price-d.price-fee);
  G.print("journey passed",ap.id,d.to.id,checks);
} else {
for(let i=0;i<115;i++)walk(.12,0);
const takeoverSpot=fixtures.seize_cockpit.list();
assert.ok(takeoverSpot?.length);
fixtures.seize_cockpit.verbs[0].onSelect(takeoverSpot[0]);
assert.ok(C.hijack.now());
step(.016);
const pilot=fixtures.hijack_pilot;
assert.ok(pilot.list()?.length);
const pos=rec.group.position.clone();
pilot.verbs.find(v=>v.id==="hijack-take").onSelect();
assert.ok(P._aircraft);
assert.ok(rec.taken);
assert.ok(P._aircraft.group===rec.group);
assert.ok(pos.distanceTo(P._aircraft.pos)<.001);
step(.016);
assert.equal(C.hijack.now(),null);
assert.equal(d.line.rec,null);
assert.equal(rec._line,null);
G.print("boarding, aisle, flight and takeover passed");
}
