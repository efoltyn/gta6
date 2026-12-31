#!/usr/bin/env node
// Run from the project root using Node >=22. No sockets, room codes, browser, network or save files.
// Uses two full script realms, the game's makeRelay JSON wire, handshakes, state, actors, view scope,
// impact, structure and collapse. Uses city-node's fake GL and a small two-house scene, no gameplay loop.
// CLI: node tools/test-net-hidden-house.mjs [--frontier|--gang] [--desktop] [--control] [--verbose] [--covered] [--absent-host]
// --control faces the target on both clients. --covered puts the charge outside an intact wall.
// --absent-host keeps the guest inside and withholds the host's entire lot through the blast,
// then inserts a fresh real house in the host arena. The test controls lot arrival manually.
// It runs the actual damage, late-application and networking code, bypassing map generation.
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const args=new Set(process.argv.slice(2)), ROOT=process.cwd();
const device=args.has("--desktop")?"desktop":"phone", control=args.has("--control"), covered=args.has("--covered"), absent=args.has("--absent-host");
const lotCenters=(isMainThread?absent:workerData.absent)?[0]:[168,252];
const file=p=>resolve(ROOT,p);
const codes=(raw)=>{const m=JSON.parse(raw);return m.t==="ev"?m.e:m.t;};
const hits=(arr,file)=>arr.filter(a=>a===file).length;

async function run(frontier, rounds=[1,2]) {
  const makeRelay=createRequire(import.meta.url)(file("src/net/rooms.js")).makeRelay;
  const relay=makeRelay({maxPlayers:2});
  const workers=[], failures=[], result={game:frontier?"Frontier":"Gang City",device,control,covered,absent,cases:[],failures};
  const check=(cond,msg)=>{if(!cond)failures.push(msg);};
  // Drain the transport only between named steps, so packets can be reproduced between two frames.
  const clients=[1,2].map(id=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{frontier,id,device,control,covered,absent}});
    workers.push(w);
    let bad=null,pending=null;
    w.on("error",e=>{bad=e;pending?.reject(e);});
    w.on("exit",n=>{bad??=new Error("Client "+id+" exited "+n);pending?.reject(bad);});
    w.on("message",r=>{const p=pending;pending=null;if(r.error)p.reject(new Error(r.error));else p.resolve(r);});
    const inbox=[], out=[], received=[];
    const wire=relay.join({buffered:()=>0,send:s=>{inbox.push(s);received.push(codes(s));},close(){bad=new Error("Unexpected disconnect");}});
    return {id,inbox,out,received,async call(op,data){
      if(bad)throw bad;
      assert(!pending);
      const r=await new Promise((resolve,reject)=>{pending={resolve,reject};w.postMessage({op,data,inbox:inbox.splice(0)});});
      for(const s of r.out){out.push(codes(s));wire.message(s);}
      return r.value;
    }};
  });
  const both=(op,data)=>Promise.all(clients.map(c=>c.call(op,data)));
  async function flush(){
    for(let n=0;n<30;n++){
      if(clients.every(c=>!c.inbox.length))return;
      await Promise.all(clients.filter(c=>c.inbox.length).map(c=>c.call("wire")));
    }
    throw Error("Loopback relay failed to quiesce");
  }
  try{
    for(const c of clients){await c.call("join");await flush();}
    const roles=await both("roles");
    result.roles=roles;
    assert.deepEqual(roles.map(r=>[r.id,r.host,r.peers,r.game]),[[1,1,1,result.game],[2,1,1,result.game]]);
    for(const from of rounds){
      const shooter=clients[from-1],target=clients[2-from], index=absent?0:from-1;
      for(const c of clients){c.out.length=0;c.received.length=0;}
      await both("place",{index,from});
      for(let j=0;j<4;j++){await both("publish");await flush();await both("animate");}
      const views=await both("aim");
      const scene={from,views};
      result.cases.push(scene);
      const farIndex=absent?0:from-1, nearIndex=1-farIndex;
      const a=views[farIndex],b=views[nearIndex];
      check(a.remoteIn&&b.localIn&&!a.localIn&&!b.remoteIn,"player positions, from "+from);
      check(views.every(v=>v.roster)&&b.wall&&b.alive&&b.inScene&&!b.hidden,"initial solids and player rigs, from "+from);
      if(absent){
        check(!a.inScene&&!a.wall&&!a.lots&&a.z>1000,"host starts far away with no lots, from "+from);
      }else{
        check(a.wall&&a.alive&&a.inScene&&(control?!a.hidden:a.away&&a.hidden),"view cull precondition, from "+from);
      }
      await shooter.call("fire");
      await flush();
      if(absent){
        const before=scene.before=await both("advance");
        await flush();
        check(!before[0].lots&&!before[0].blocked&&!before[0].applied,"host still absent 5s after boom, from "+from);
        check(before[1].blows===1&&!before[1].blocked&&before[1].swapped,"guest wall cut immediately, from "+from);
        check(before[1].hurt===(covered?0:1)&&before[0].hurt===0,"initial HP application before stream, from "+from);
        const built=scene.built=await clients[0].call("stream");
        check(built.lots===1&&built.blocked,"host streams original solid house, from "+from);
        await flush();
      }
      const after=await both("settle");
      await flush();
      await both("publish");await flush();
      const end=await both("end");
      const wire=clients.map(c=>({id:c.id,sent:[...c.out],received:[...c.received]}));
      Object.assign(scene,{after,end,wire});
      check(hits(shooter.out,"boom")===1&&hits(target.received,"boom")===1&&!hits(target.out,"boom"),"single boom, from "+from);
      check(views.every((v,i)=>hits(wire[i].sent,"state")>=2),"both clients publish, from "+from);
      const hurt=end[nearIndex],far=end[farIndex];
      {
        const impact=end[0].lastImpact;
        check(impact?.src===from&&impact?.x===lotCenters[index]&&impact?.z===0&&
          JSON.stringify(impact.inside)===JSON.stringify(farIndex===0?[2]:[]),"host identifies remote occupants and shooter, from "+from);
        if(absent)check(scene.before[0].blows===1,"host can share one queued hit with late joiners before stream, from "+from);
      }
      if(absent)check(end.every((v,i)=>v.hp===scene.before[i].hp&&v.hurt===scene.before[i].hurt),"stream must never replay health loss, from "+from);
      check((covered?hurt.hp===b.hp:hurt.hp<b.hp)&&far.hp===a.hp&&far.remoteHp===Math.round(hurt.hp),"damage and remote HP agree, from "+from);
      check(hurt.hurt===(covered?0:1)&&far.hurt===0,"single damage application, from "+from);
      check(after.every(v=>v.tris>0&&v.ready&&v.swapped&&!v.blocked&&v.controlWall&&!v.oldShellVisible),"real hole, retained adjacent wall and no resurrected original, from "+from);
      check(after.every(v=>v.applied===1&&v.blows===1),"one structural hit per client, from "+from);
      check(after[0].blasted===after[1].blasted&&after[0].mass===after[1].mass&&after[0].tris===after[1].tris,"same cut on both clients, from "+from);
      check(end.every(v=>!v.errors.length),"runtime errors, from "+from);
    }
  } finally {
    await Promise.all(workers.map(w=>w.terminate()));
    console.log(JSON.stringify(result,null,args.has("--verbose")?2:0));
  }
  if(failures.length)process.exitCode=1;
}

async function client(){
  const {loadGame}=await import(pathToFileURL(file("tools/lib/city-node.mjs")));
  const {frontier,id,device,control,covered,absent}=workerData;
  // Resolve the desktop model loader's relative URL before the city-node
  // fetch stub. No network request or browser-global mutation outside this worker.
  const NativeRequest = globalThis.Request;
  globalThis.Request = class extends NativeRequest {
    constructor(url,opts) { super(typeof url==="string" ? new URL(url, "http://localhost/") : url,opts); }
  };
  const G=loadGame({frontier,device}),C=G.CBZ,T=G.THREE,N=C.net;
  const P=C.player,cam=C.camera,root=new T.Group();
  const A=C.city.arena={root,lots:[],roads:[],shopLots:[],center:{x:0,z:0},groundHeightAt:()=>0};
  C.scene.add(root);
  Object.assign(C.game,{mode:"city",state:"playing",elapsed:10,invuln:0});
  // Same miniature scene on both peers. The target is a real solid panel at the middle
  // of the back wall, opposite the doorway, and not one of the glass panes.
  function build(){
    // The desktop harness has a shadow camera fixed on the origin.
    // Geometry in that frustum stays drawn even behind the player.
    // Put both lots outside it to actually exercise offscreen damage.
    for (const cx of lotCenters){
      const building=C.cityMakeBuilding(root,cx,0,16,12,2,0x8a8680,0,{house:true,stairs:false,party:[1]});
      A.lots.push({kind:"house",cx,cz:0,building});
    }
    C.cityFlushPools(); C.batchStaticUnder(root); C.instanceStaticUnder(root); C.freezeStaticUnder(root);
    C.scene.updateMatrixWorld(true);
  }
  if(!absent||id!==1)build();
  const out=[];
  // loadGame has replaced the platform's network classes. This one only buffers JSON in memory.
  globalThis.WebSocket=class {
    constructor(url){assert.equal(url,"ws://localhost/ws");this.readyState=1;this.bufferedAmount=0;}
    send(s){out.push(s);}
    close(){this.readyState=3;this.onclose?.();}
  };
  let index,from,b,lot,hurt=0,applied=0;
  // Count successful physical cuts separately from the network journal, which could
  // include a deferred cut even before the corresponding lot has a shell.
  const originalDamage=C.collapse.damage;
  C.collapse.damage=Object.assign(function(...argv){
    const result=originalDamage.apply(this,argv);
    if(result&&argv[0]===b)applied++;
    return result;
  },originalDamage);
  const originalHurt=C.cityHurtPlayer;
  C.cityHurtPlayer=function(...argv){hurt++;return originalHurt.apply(this,argv);};
  function clock(ms=50){G.clock.skew+=ms;C.now=performance.now();C.wallDt=ms/1000;C.game.elapsed+=C.wallDt;}
  function always(order){
    const list=C.always.filter(u=>u.order===order);
    assert.ok(list.length,"missing order "+order);
    for(const u of list)u.fn(.05);
  }
  function blocked(x,z=5.8){
    return C.queryCollidersNear(x,z,.9,[]).some(c=>!c._cbzGone&&c.minX<=x&&c.maxX>=x&&c.minZ<=z&&c.maxZ>=z&&c.y0<1.6&&c.y1>1.6);
  }
  function remote(){return C.netRemoteActor(3-id);}
  function inside(q){return !!q&&Math.abs(q.pos.x-lot.cx)<7.5&&Math.abs(q.pos.z)<5.5&&q.pos.y<3&&(!b||C.structure.lotAt(q.pos.x,q.pos.z,.01)===lot);}
  function view(away){
    C.viewScopeRestore();
    cam.position.copy(P.pos);cam.position.y+=1.72;
    cam.lookAt(lot.cx,1.6,away?P.pos.z+80:0);
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true);C.scene.updateMatrixWorld(true);
    for(let i=0;i<3;i++){C.viewScopeRestore();C.viewScopePass();}
  }
  function act(op,data){
    switch(op){
      case "wire":return;
      case "join":{
        const unexpected=G.loadErrors.filter(([file])=>!["inline","src/systems/title_library.js","src/net/netui.js"].includes(file));
        assert.deepEqual(unexpected,[]);
        N.connect({name:id===1?"Anna":"Ben",role:"civ",first:id===1});
        N.ws.onopen();return;
      }
      case "roles":{
        assert(N.active&&C.detonate._seen);
        always(.4);
        return {id:N.id,host:N.hostId,peers:N.players.size,game:N.where(),expectedStubErrors:G.loadErrors.map(e=>e[0])};
      }
      case "place":{
        C.viewScopeRestore();
        ({index,from}=data);lot=A.lots[index]??{cx:0};b=lot.building;
        P.pos.set(lot.cx,0,(absent?id===1:id===from)?(absent?1250:58):4.15);
        C.playerChar.group.position.copy(P.pos);
        Object.assign(P,{hp:200,maxHp:200,dead:false,grounded:true});
        C.game.invuln=0;hurt=applied=0;
        clock(400);return;
      }
      case "publish":clock(100);always(52.1);return;
      case "animate":clock(100);always(46.2);return;
      case "aim":{
        const away=(absent?id===1:id===from)&&!control;
        view(away);
        const r=remote();
        return {away,z:P.pos.z,lots:C.structure.allLots().length,hidden:!!b?.group._cbzScopeHidden&&!b.group.visible,alive:!!b&&!C.isBuildingDown(lot,b),
          inScene:!!b?.group.parent,wall:blocked(lot.cx),localIn:inside(P),remoteIn:inside(r),
          roster:!!r?.group&&C.netRemoteTargets([]).includes(r),hp:P.hp,remote:r?.pos?.toArray?.()};
      }
      case "fire":{
        assert(id===from);C.detonate(lot.cx,1.6,covered?6.06:5.48,"shell",{byPlayer:true});
        return;
      }
      case "stream":{
        assert(absent&&id===1&&!A.lots.length&&!C.structure.allLots().length);
        C.viewScopeRestore();
        P.pos.set(0,0,58);C.playerChar.group.position.copy(P.pos);
        build();lot=A.lots[0];b=lot.building;view(!control);
        return {lots:C.structure.allLots().length,blocked:blocked(lot.cx),hidden:!!b.group._cbzScopeHidden};
      }
      case "advance":
      case "settle":{
        // At the start of subsequent frames the default -99 callbacks restore scope.
        const update=C.updaters.filter(u=>[-99,8.55,8.6,33.2,34.45,34.46,34.47,34.5].includes(u.order));
        for(let i=0;i<100;i++){
          clock(); for(const u of update)u.fn(.05);
          for(const u of C.always)if(u.order>46.3&&u.order<=46.31)u.fn(.05);
        }
        view(false);
        const s=b&&C.collapse.stats(b);
        return {hp:P.hp,hurt,applied,lots:C.structure.allLots().length,blocked:blocked(lot.cx),controlWall:blocked(lot.cx+6.9),oldShellVisible:b?.group.visible,
          blows:N.houseBlows().filter(row=>row[0]===lot.cx&&row[1]===0).length,
          ready:s?.ready,swapped:s?.swapped,blasted:s?.blasted,tris:s?.tris,mass:s?.standingMass};
      }
      case "end":return {hp:P.hp,hurt,remoteHp:remote()?.hp,
        lastImpact:N.lastHouseImpact,
        errors:G.errors.slice(0,4),warnings:G.warns.filter(x=>x.startsWith("[collapse]")).slice(0,2)};
      default:throw Error(op);
    }
  }
  parentPort.on("message",({op,data,inbox})=>{
    try{
      for(const raw of inbox)N.ws.onmessage({data:raw});
      const value=act(op,data);
      parentPort.postMessage({value,out:out.splice(0)});
    }catch(e){parentPort.postMessage({error:e.stack||String(e)});}
  });
}
if(isMainThread){
  for(const frontier of args.has("--frontier")?[true]:args.has("--gang")?[false]:[false,true]){
    if(absent){await run(frontier,[1]);await run(frontier,[2]);}else await run(frontier);
  }
}else await client();
