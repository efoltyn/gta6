// Real room relay, three independent city clients, deterministic reliable queues.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const script = name => readFileSync(new URL("../src/net/"+name+".js",import.meta.url),"utf8");
const rooms = {module:{exports:{}}};
vm.runInNewContext(script("rooms"),rooms);
const empty = {names:{},flags:{}};
const design = {layout:"tricolour-v", colors:["#ff0000","#ffffff","#0000ff"],emblem:{kind:"none"}};
for (const frontier of [false,true]) {
  const other = frontier ? "frontier1" : "veridia";
  const setup = name => ({names:{republic:name,[other]:"Riverbend"},flags:{republic:design,[other]:design}});
  const relay = rooms.module.exports.makeRelay(), queue = [];
  function flush() { while (queue.length) queue.shift()(); }
  function client(name,local) {
    const log=[], sent=[], ticks=new Map();
    let reads=0;
    class Socket {
      readyState=1;
      link=relay.join({send:s=>queue.push(()=>this.onmessage({data:s})),buffered:()=>0,close:()=>this.close()});
      send(s){ sent.push(JSON.parse(s)); this.link.message(s); }
      close(){ this.link.gone();this.readyState=3;this.onclose(); }
    }
    const C={FRONTIER:frontier,game:{mode:"city",state:"playing",cityWorld:{}},
      frontier:frontier?{places:[{},{}]}:null,netRemoteActor:()=>({way:{last:()=>({x:0,z:0})}}),
      player:{pos:{x:0,y:0,z:0}},onAlways:(o,f)=>ticks.set(o,f)};
    const env=vm.createContext({CBZ:C,location:{protocol:"http:",host:"example.invalid"},
      console,performance,WebSocket:Socket,addEventListener(){},setInterval(){},setTimeout(){}});
    env.window=env;
    for (const file of ["flags","country_setup"]) vm.runInContext(script("../city/"+file),env,{filename:file});
    const {snapshot,receive}=C.countrySetup;
    C.countrySetup.snapshot=()=>{reads++;return snapshot();};
    C.countrySetup.receive=data=>{receive(data); log.push(structuredClone(data));};
    function edit(data){
      C.game.cityWorld={countryNames:data?.names || {},flags:{custom:data?.flags || {}}};
      C.countrySetup.start("president");
    }
    edit(local);
    env.THREE={Vector3:class{},Matrix4:class{},Frustum:class{}};
    for (const file of ["net","networld"]) vm.runInContext(script(file),env,{filename:file});
    const net=C.net;
    net.connect({name});net.ws.onopen();flush();
    return {net,sent,log,edit,C,
      run(){const before=reads;for(let i=0;i<100;i++)ticks.get(61)(.1);assert.equal(reads,before);}};
  }
  const host=client("one",setup("Harbor")), guest=client("two",setup("Valley"));
  assert.deepEqual(guest.log,[setup("Harbor")]);
  assert.equal(guest.C.countrySetup.name("republic"),"Harbor");
  assert.deepEqual([...guest.C.flags.designFor("republic").colors],design.colors);
  assert.equal(guest.C.countrySetup.name(other),"Riverbend");
  assert.deepEqual([...guest.C.flags.designFor(other).colors],design.colors);
  assert.equal(guest.C.game.cityWorld.countryNames.republic,"Valley");
  const late=client("three",null);
  assert.deepEqual(late.log,guest.log);
  assert.equal(guest.log.length,1);
  assert.deepEqual(host.sent.filter(m=>m.countries).map(m=>[m.e,m.to]),[["town",2],["town",3]]);
  host.net.syncCountries();guest.net.syncCountries();
  for (const e of ["countries","town"]) {
    const forged={t:"ev",e,id:1,countries:setup("Forgery")};
    guest.net.send(forged);
    guest.net.sendTo(3,forged);
  }
  flush();
  assert.equal(host.log.length,0);assert.equal(late.log.length,1);
  host.net.ws.bufferedAmount=128*1024;
  host.edit(setup("Green Hills"));host.edit(setup("Green Hills"));flush();
  assert.deepEqual(guest.log,[setup("Harbor"),setup("Green Hills")]);
  assert.deepEqual(guest.log,late.log);
  const blue=["#001122","#aaccee","#004499"];
  host.C.flags.setCustom("republic",{...design,colors:blue});flush();
  assert.deepEqual([...guest.C.flags.designFor("republic").colors],blue);
  assert.deepEqual([...guest.C.flags.custom("republic").colors],design.colors);
  host.edit(null);flush();
  assert.deepEqual(guest.log.at(-1),empty);
  host.net.ws.bufferedAmount=0;
  const start=host.sent.length;
  host.run();flush();
  assert.equal(host.sent.slice(start).filter(m=>m.d?.t==="world").length,200);
  assert(!host.sent.slice(start).some(m=>JSON.stringify(m).includes("countries")));
  assert.equal(guest.log.length,4);
  assert.equal(guest.C.countrySetup.name("republic"),"");
  assert(!guest.C.flags.designFor("republic").custom);
  host.net.disconnect();flush();
  assert(guest.net.isHost());assert.equal(guest.log.at(-1),null);
  assert.equal(guest.C.countrySetup.name("republic"),"Valley");
  assert.deepEqual(late.log.at(-1),setup("Valley"));
  late.net.disconnect();flush();
  assert.equal(late.log.at(-1),null);
  console.log(frontier?"Frontier":"Gang City","PASS. Targeted join, reliable change, reset, forged updates, idle, migration, disconnect.");
}
