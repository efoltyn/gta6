// Three isolated clients, both real relay implementations and the phone's call
// queue. The ordered delivery queue also lets us stop between accept and ack.
import assert from "node:assert/strict";
import vm from "node:vm";
import path from "node:path";
import {readFileSync} from "node:fs";
const source = file => readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8");
const rooms = {module:{exports:{}}};
vm.runInNewContext(source("net/rooms"),rooms);

// Keep the actual server protocol. Substitute the filesystem and sockets so
// no process is listening and the test cannot read or update a saved world.
function serverRelay() {
  let connect;
  const modules = {
    path, http:{createServer:()=>({listen(){}})},
    fs:{readFileSync:()=>"{}",existsSync:()=>false,mkdirSync(){}},
    "./db":{open:()=>null}, "./ticks":{}, "./wsmini":{attach:(s,k,fn)=>{connect=fn;}}
  };
  vm.runInNewContext(source("../server/server"),{
    require:id=>modules[id], __dirname:"/sim/server", process:{env:{},on(){}}, setInterval(){}
  });
  return {join(socket){connect(socket,{});return {message:socket.onmessage,gone:socket.onclose};}};
}
for (const frontier of [false,true]) for (const server of [false,true]) {
  const relay = server ? serverRelay() : rooms.module.exports.makeRelay();
  const queue = [], errors = [], clients = [];
  let time = 1;
  const flush = () => {while (queue.length) queue.shift()();};
  const advance = (seconds=.25) => {
    for (let i=0; i<seconds*4; i++) {
      time += 250;
      for (const c of clients) {
        c.ticks.get(50.4)(.25);
        c.ticks.get(61.13)();
      }
      flush();
    }
  };
  function client(name,x,z) {
    const ticks = new Map(), packets = [], pins = [], notes = [];
    let waypoint;
    class Socket {
      readyState = 1;
      link = relay.join({send:s=>queue.push(()=>this.onmessage({data:s})),buffered:()=>0,close:()=>this.close()});
      send(s) { packets.push(JSON.parse(s)); this.link.message(s); }
      close() { this.link.gone(); this.readyState=3; this.onclose(); }
    }
    const C = {FRONTIER:frontier, game:{mode:"city", state:"playing"}, player:{pos:{x,y:0,z}},
      city:{note:s=>notes.push(s)}, onAlways:(o,f)=>ticks.set(o,f), onUpdate(){},
      fullMap:{setWaypoint(x,z,label,options){ waypoint={x,z,label,...options};pins.push(waypoint);return waypoint; },
        waypoint:()=>waypoint, clearWaypoint:()=>{waypoint=null;},
        boundsFor:()=>({minX:-5000,maxX:5000,minZ:-5000,maxZ:5000})}};
    const env=vm.createContext({CBZ:C,location:{protocol:"http:",host:"example.invalid"},
      console:{error:(...a)=>errors.push(a),log(){},warn(){}},performance:{now:()=>time},
      WebSocket:Socket,addEventListener(){},setInterval(){},setTimeout(){},THREE:{Vector3:class{}}});
    env.window=env;
    for (const f of ["city/phone_apps","net/net","net/netmeet"]) vm.runInContext(source(f),env,{filename:f});
    const {net,netMeet:meet,phoneApps:phone}=C;
    const join = () => {net.connect({name});net.ws.onopen();flush();};
    join();
    const c={C,net,meet,phone,pins,packets,notes,ticks,name,join,
      number:peer=>phone.contacts().find(r=>r.kind==="player" && r.name===peer.name)?.id};
    clients.push(c);
    return c;
  }
  const a=client("Alex",41,-120), b=client("Bao",22,13), c=client("Cam",-71,310);
  function ask(from,to,choice="invite") {
    const id=from.number(to), s=from.phone.call(id);
    assert.deepEqual(Array.from(s.choices,ch=>ch.label),["Invite here","Ask to visit"]);
    assert.ok(from.phone.choose(choice).ok);
    const packet=from.packets.at(-1);
    assert.equal(packet.e,"to");
    assert.equal(packet.id,to.net.id);
    assert.equal(packet.d.spot,undefined);
    flush();
    advance();
  }
  function respond(client,choice) {
    assert(client.phone.ringing());
    const talk=client.phone.answer();
    assert(talk.choices.some(ch=>ch.id===choice));
    assert(!talk.choices.some(ch=>ch.id==="threaten"));
    assert(client.phone.choose(choice).ok);
  }
  function checkPin(client,peer,x,z) {
    assert.deepEqual(client.pins.at(-1),{x,z,label:"Meet "+peer.name,exact:true});
  }
  assert.equal(a.meet.contacts().length,2);
  assert.equal(a.meet.contacts()[0].kind,"player");
  assert.equal(a.number(a),undefined);
  ask(a,b);
  assert.equal(c.phone.ringing(),null);
  a.C.player.pos.x=55;
  respond(b,"accept");
  assert(!a.pins.length&&!b.pins.length);
  flush();
  checkPin(a,b,41,-120);checkPin(b,a,41,-120);
  assert(!c.pins.length);
  advance(9);
  ask(b,c,"visit");
  c.C.player.pos.x=199;
  respond(c,"accept");flush();
  checkPin(b,c,199,310);checkPin(c,b,199,310);
  advance(9);
  ask(a,b);respond(b,"counter");flush();advance();
  assert.equal(a.pins.length,1);
  assert.equal(b.pins.length,2);
  respond(a,"accept");flush();
  checkPin(a,b,22,13);checkPin(b,a,22,13);
  // An unrelated peer, old message or repeated consent cannot redirect the GPS.
  const ack=b.packets.at(-1).d;
  b.net.sendTo(a.net.id,ack);flush();
  advance(9);
  ask(a,b,"visit");
  const request=a.packets.at(-1);
  c.net.sendTo(a.net.id,{t:"ev",e:"meet",id:b.net.id,to:a.net.id,n:request.d.n,op:"yes",spot:{x:1,z:9}});
  b.net.sendTo(a.net.id,{t:"ev",e:"meet",to:a.net.id,n:request.d.n,op:"yes",spot:{x:90000,z:9}});
  flush();
  respond(b,"decline");flush();
  advance(9);
  a.net.send(request);flush();advance();
  assert.equal(b.phone.ringing(),null);
  assert.equal(a.pins.length,2);
  ask(a,b);ask(c,b);
  assert.match(c.notes.at(-1),/busy/);
  b.phone.decline();flush();
  const missed=b.phone.log().find(entry=>entry.dir==="missed");
  assert(missed?.callable);
  assert(!b.phone.pending(missed.id));
  const retry=b.phone.callBack(missed.n);
  assert.equal(retry.line,"Where should we meet?");
  assert.deepEqual(Array.from(retry.choices,ch=>ch.id),["invite","visit"]);
  b.phone.hangup();
  assert.equal(a.pins.length,2);
  advance(9);
  ask(a,b);
  b.phone.answer();
  time+=46000;
  assert.equal(b.phone.choose("accept").ok,false);
  advance(9);
  assert.equal(a.pins.length,2);

  // A previous phone number or menu cannot reach a replacement connection.
  const old=a.number(b), previous=a.meet.script(old).choices[0];
  ask(a,b);
  b.net.disconnect();flush();advance();
  assert.equal(a.number(b),undefined);
  assert(a.phone.log().filter(entry=>entry.id===old).every(entry=>!entry.callable));
  assert.equal(a.C.fullMap.waypoint(),null);
  b.join();advance(9);
  assert.notEqual(a.number(b),old);
  assert.equal(previous.run().ok,false);
  assert.equal(a.meet.script(old).choices.length,0);
  assert.equal(b.phone.ringing(),null);
  // Incoming coordinates should never be applied as a launcher target.
  a.C.fullMap.launcherContext=()=>"mlrs";
  ask(b,a);respond(a,"accept");flush();
  assert.equal(a.pins.length,2);
  checkPin(b,a,22,13);
  advance(9);
  ask(a,b);
  assert.equal(a.phone.call(a.number(b)).choices[0].id,"cancel");
  assert(a.phone.choose("cancel").ok);
  flush();advance();
  assert.equal(b.phone.ringing(),null);
  assert.equal(a.pins.length,2);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({frontier,server,players:clients.length,confirmed:4,refusal:true,busy:true,expiry:true,reconnect:true}));
}

// President uses a different transport, the real world model and separate
// estates. Exercise the dynamic scripts, the existing Calls app and lockstep
// commands. No map coordinates or accepted trade deals on first agreement.
for (const server of [false,true]) {
  const relay = server ? serverRelay() : rooms.module.exports.makeRelay();
  const queue = [], errors = [], clients = [];
  let time = 1;
  const flush = () => {while (queue.length) queue.shift()();};
  const advance = (seconds=.25) => {
    for (let i=0; i<seconds*4; i++) {
      time += 250;
      for (const c of clients) {
        c.ticks.get(50.4)(.25);
        c.ticks.get(61.13)();
      }
      flush();
    }
  };
  async function president(name,key,host=false) {
    const ticks = new Map(), packets = [], notes = [];
    let loop, socket;
    class Socket {
      readyState = 1;
      link = relay.join({send:s=>queue.push(()=>this.onmessage({data:s})),buffered:()=>0,close:()=>this.close()});
      constructor(){ socket=this; queue.push(()=>this.onopen()); }
      send(s) { packets.push(JSON.parse(s)); this.link.message(s); }
      close() { this.link.gone(); this.readyState=3; this.onclose(); }
    }
    const C = {game:{mode:"city", state:"playing"}, player:{pos:{x:113,y:0,z:44}},
      city:{note:s=>notes.push(s)}, onAlways:(o,f)=>ticks.set(o,f), onUpdate(){},
      presidency:{status:()=>({seat:true}),seat:()=>({rec:{}})}, fullMap:{setWaypoint(){errors.push("False waypoint");}}};
    const document = {documentElement:{classList:{add(){}}}, querySelector(){return null;}, createElement(){return {};},
      head:{appendChild(s) { if (s.src) { run(s.src.split("?")[0].slice(4,-3)); s.onload(); } }}};
    const search = `?president=${key}&scen=${server?"europe":"world"}&room=ABCD&host=${+host}&pseed=92&pname=${name}` + (server?"&relay=ws:test":"");
    const env=vm.createContext({CBZ:C,document,URLSearchParams,location:{protocol:"http:",host:"example.invalid",search},
      console:{error:(...a)=>errors.push(a),log(){},warn(){}},performance:{now:()=>time},
      WebSocket:Socket,addEventListener(){},setInterval(f,n){if(n===100) loop=f;},setTimeout(){},THREE:{Vector3:class{}}});
    env.window=env;
    const run=file=>vm.runInContext(source(file),env,{filename:file});
    for (const f of ["city/phone_apps","city/president_meet","net/net","net/netmeet","city/president_game"]) run(f);
    await C.presGame._ready;
    C.rooms = {...C.rooms,open:()=>new Socket()};
    loop(); flush();
    const {netMeet:meet,phoneApps:phone,presGame:game}=C;
    assert.deepEqual(errors,[]);
    assert(game.audit().started, name+" failed to seat");
    const c={C,game,meet,phone,packets,notes,ticks,name,socket,
      me:()=>game.state().c[game.me()],
      number:peer=>phone.contacts().find(r=>r.kind==="player" && r.name===peer.name)?.id};
    clients.push(c);
    return c;
  }
  const a=await president("Alex","deu",true), b=await president("Bao","fra"), c=await president("Cam","srb");
  assert.equal(a.meet.contacts().length,2);
  assert(a.packets.filter(p=>["chunk","snap"].includes(p.d?.k)).every(p=>p.to===2 || p.to===3));
  assert.equal(b.meet.contacts().length,2);
  assert.equal(c.meet.contacts().length,2);
  assert(!a.phone.contacts().some(r=>r.id==="pw:fra"));
  assert.equal(b.game.state().c[a.game.me()].leader.name,a.name);
  const tick=()=>{a.game._step(1); flush();assert.deepEqual(errors,[]);};
  function ask(from,to) {
    const s=from.phone.call(from.number(to));
    assert.deepEqual(Array.from(s.choices,ch=>ch.label),["Host talks","Ask them to host"]);
    assert(from.phone.choose("invite").ok);
    flush(); advance();
  }
  function reply(client,choice) {
    assert(client.phone.ringing());
    const talk=client.phone.answer();
    assert(talk.choices.some(ch=>ch.id===choice));
    assert(client.phone.choose(choice).ok);
    flush(); advance();
  }
  ask(a,b); reply(b,"decline"); tick();
  assert(!a.me().bilateral && !b.me().bilateral);
  // A single guest cannot submit a second signature under the host's ID.
  b.socket.send(JSON.stringify({t:"ev",e:"pres",to:1,d:{k:"act",a:{
    type:"bilateral",c:a.game.me(),t:b.game.me(),host:a.game.me(),other:"2",n:1,by:"1"}}}));
  flush(); tick();
  assert(!a.me().bilateral && !b.me().bilateral);
  assert(!a.me().talkRequest && !b.me().talkRequest);
  advance(9);
  ask(b,c); reply(c,"counter"); reply(b,"accept");
  assert(!b.me().bilateral && !c.me().bilateral);
  tick();
  for (const client of clients) {
    const world=client.game.state();
    assert.equal(world.c[b.game.me()].bilateral.host,c.game.me());
    assert.equal(world.c[c.game.me()].bilateral.host,c.game.me());
    assert.equal(world.log.filter(e=>e.k==="bilateral").length,1);
    assert(!client.packets.some(p=>p.d?.spot));
    if (!server) assert(client.packets.every(p=>JSON.stringify(p).length<60000));
  }
  const actions=b.phone.call(b.number(c));
  assert(actions.choices.some(ch=>ch.id==="deal"));
  assert(b.phone.choose("deal").ok);
  flush(); tick();
  const pending=c.me().matters.find(m=>m.kind==="offer" && m.data.t===b.game.me());
  assert(pending && !b.me().deals.includes(c.game.me()));
  c.game.submit({type:"answer",m:pending.id,o:0});
  flush(); tick();
  assert(b.me().deals.includes(c.game.me()));
  assert(c.me().deals.includes(b.game.me()));
  advance(9);
  ask(a,b); reply(b,"accept"); tick();
  const allies = a.phone.call(a.number(b));
  const terms = allies.choices.find(ch=>ch.id.startsWith("package"));
  assert(terms?.label, "Allies should have a real package to consider");
  assert(a.phone.choose(terms.id).ok); flush(); tick();
  assert(b.me().matters.some(m=>m.kind==="package" && m.data.t===a.game.me()));
  // No standalone action can coerce a second human into an NPC meeting.
  const world=a.game.state(), sim=a.C.presWorld;
  assert.equal(sim.apply(world,{type:"audience",c:a.game.me(),t:c.game.me(),host:a.game.me()}).ok,false);
  const target=a.phone.contacts().find(x=>x.id.startsWith("pw:") && x.kind==="leader");
  const partner=world.c.find(x=>"pw:"+x.key===target.id);
  const prepare=(r,crisis)=>{
    for (const client of clients) {
      const w=client.game.state(), me=w.c[a.game.me()], npc=w.c[partner.id];
      w.rel[me.id][npc.id]=w.rel[npc.id][me.id]=r;
      me.sanctions=me.sanctions.filter(x=>x!==npc.id);
      npc.sanctions=npc.sanctions.filter(x=>x!==me.id);
      npc.crisis=crisis;
    }
  };
  prepare(-80,false);
  assert(a.phone.call(target.id).choices.some(x=>x.id==="come"));
  assert(!a.phone.choose("come").ok);
  prepare(32,true);
  const npcCall=a.phone.call(target.id);
  assert(npcCall.choices.some(x=>x.id==="visit"));
  const counter=a.phone.choose("come");
  assert(counter.pending && counter.line.includes("host"));
  assert(a.phone.choose("decline").ok);
  assert(!a.me().audienceUntil);
  a.phone.call(target.id);
  assert(a.phone.choose("come").pending);
  assert(a.phone.choose("accept").ok);
  prepare(32,false);
  tick();
  for (const client of clients) {
    const w=client.game.state(), me=w.c[a.game.me()];
    assert(me.audienceUntil>w.day);
    assert(w.log.some(ev=>ev.k==="bilateral" && ev.c===partner.id && ev.t===me.id));
  }
  for (const role of ["bank","trade"]) {
    const id="pw:"+role, mt=a.C.presidentMeet;
    const call=a.phone.call(id);
    assert.equal(call.choices.filter(x=>x.label.startsWith("Invite")).length,1);
    assert(a.phone.choose("come").ok);
    const visit=mt.visits().find(v=>v.id.startsWith(id+":"));
    assert.equal(mt.faceOf(visit).name,a.me().cab[role].name);
    const menu=mt.menu(visit);
    assert(mt.hello(visit));
    assert(menu.some(ch=>ch.id==="bye") && menu.some(ch=>ch.id!=="bye"));
    if (role==="bank") {
      const cut=menu.find(ch=>ch.label==="Cut rates");
      assert(mt.act(visit,cut.id).end);
    }
  }
  const old=b.number(c);
  c.socket.close(); flush();
  assert(!b.meet.has(old));
  assert.equal(a.game.state().c[c.game.me()].human,null);
  if (server) {
    a.socket.close(); flush();
    assert.equal(b.game.audit().net,"host");
    assert.equal(b.meet.contacts().length,0);
    assert.equal(b.me().leader.name,b.name);
    const day=b.game.state().day;
    b.game._step(1); flush();
    assert.equal(b.game.state().day, day+1);
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({presidents:3,server,declined:true,bilateral:true,trade:true,left:true,npcTalks:true,advisers:2}));
}
