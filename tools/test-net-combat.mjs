// Run with node tools/test-net-combat.mjs. No timers, sockets or browser.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const current = readFileSync(new URL("../src/net/rooms.js", import.meta.url), "utf8");
function rig(source = current) {
  const scheduled = [], firm = [], quick = [], received = [];
  const env = {module:{exports:{}}, CBZ:{net:{tune:{}}}, TextDecoder, TextEncoder,
    setInterval(){}, clearInterval(){}, setTimeout(fn, ms){scheduled.push([fn, ms]);}};
  vm.runInNewContext(source, env);
  const api = env.module.exports;
  const link = (accept = true) => {
    const p = api.pair(s => firm.push(s), s => { quick.push(s); return true; },
      s => received.push(s), () => accept);
    p.quick("ok"); quick.length = 0;
    return p;
  };
  return {api, env, link, firm, quick, received, scheduled};
}
const trace = JSON.stringify({t:"ev",e:"shots",flash:1,l:[[0,"pistol",22.44,3,-3.4,42.82,6,-11.38]],h:[],id:3});
const hit = i => JSON.stringify({t:"ev",e:"pvp",to:2,dmg:21,head:0,nl:1,k:"pistol",i,id:3});
const npc = JSON.stringify({t:"ev",e:"nhurt",to:2,dmg:19,fx:.022,fz:-.79,reason:"👀 ~ \n!p9| \"quoted\" \u0005",shot:1,id:1});
const {api} = rig();
for (const raw of [trace,hit(1),npc,JSON.stringify({e:"hit",to:2,dmg:65,melee:1,t:"ev",unknown:[null,true,"🛩",1e-10]})]) {
  const packed = api.packEvent(raw);
  assert(!packed.includes("\n"));
  assert.equal(api.unpackEvent(packed), raw);
  assert(Buffer.byteLength(packed) < Buffer.byteLength(raw));
  console.log(JSON.parse(raw).e, Buffer.byteLength(raw), "->", Buffer.byteLength(packed));
}
assert.equal(api.unpackEvent("~{"+String.fromCharCode(2).repeat(80)), null);
assert.equal(api.packEvent("x".repeat(900)), "x".repeat(900));
{
  const r=rig(), p=r.link(false);
  p.send(hit(2)); p.send(npc);
  assert.deepEqual(r.firm, ["!p1|"+hit(2),npc]);
  assert.deepEqual(r.quick, ["!p1|"+hit(2)]);
  // A packet can get ahead of welcome, or a damaged copy can arrive first.
  p.quick("!p1|~bad");
  p.quick("!p1|"+api.packEvent(hit(2))); p.firm("!p1|"+hit(2));
  assert.deepEqual(r.received, [hit(2)]);
  p.stop();
}
{
  const r=rig(), p=r.link();
  // An acknowledged guest can combine even the first unanswered shot.
  p.send(trace); p.send(hit(1)); p.send(npc);
  assert.equal(r.firm.length, 2);
  assert(r.firm[0].includes("\n!p1|~"));
  assert.deepEqual(r.firm, r.quick);
  for(const [fn,ms] of r.scheduled){assert.equal(ms,18);fn();}
  assert.deepEqual(r.quick, r.firm.concat(r.firm));
  r.env.CBZ.net.tune.eventBytes = false;
  p.send(hit(3)); assert.equal(r.firm.at(-1),"!p4|"+hit(3));
  p.send(trace); p.send(hit(4).replace("pvp","blast")); await Promise.resolve();
  assert.equal(r.firm.at(-2),"!p5|"+trace);
  p.stop();
}
// Each cannon round races quick and firm once. Ordinary hit retries must
// remain independent of an adjacent burst, even when delivery order flips.
{
  const r=rig(), sender=r.link(), receiver=r.link();
  const burst=Array.from({length:20},(_,i)=>JSON.stringify({t:"ev",e:"airgun",to:2,
    n:2000+i*50,s:i+1,b:[2312,2154,-1012,-8000,194,6503],id:3}));
  for(const round of burst)sender.send(round);
  await Promise.resolve();
  assert.equal(r.scheduled.length,0,"cannon bursts must not schedule a delayed third copy");
  assert.equal(r.firm.length,burst.length);
  assert.deepEqual(r.quick,r.firm);
  for(const [i,wire] of r.quick.entries()){
    assert.ok(wire.startsWith("!p"));
    if(i%2)receiver.quick(wire);else receiver.firm(wire);
  }
  for(const wire of [...r.firm].reverse()){receiver.quick(wire);receiver.firm(wire);}
  assert.deepEqual(r.received,burst,"each round is delivered exactly once, in first-arrival order");
  sender.send(hit(9));
  assert.equal(r.scheduled.length,1);
  assert.equal(r.scheduled[0][1],18);
  r.scheduled[0][0]();
  assert.equal(r.quick.length,burst.length+2);
  assert.equal(r.firm.length,burst.length+1);
  sender.stop();receiver.stop();
  const old=rig(), legacy=old.link(false);
  legacy.send(burst[0]);
  assert.deepEqual(old.firm,[burst[0]]);
  assert.deepEqual(old.quick,[]);
  assert.equal(old.scheduled.length,0);
  legacy.stop();
  console.log("20 cannon rounds raced both channels with exactly one delivery and no retry");
}
function stall(source, count) {
  const r=rig(source), a=r.link(), b=r.link();
  a.quick("!p1|"+hit(0)); r.received.length=0;
  for(let i=0;i<count;i++){a.send(trace);a.send(hit(i));}
  assert.equal(r.firm.length, count);
  // Quick is out of order, misses one pair, then firm drains the backlog.
  for(let i=count-1;i>0;i--) b.quick(r.quick[i]);
  for(const s of r.firm) b.firm(s);
  for(const s of r.quick) b.quick(s);
  a.stop(); b.stop();
  const hits=r.received.map(s=>JSON.parse(s)).filter(o=>o.e==="pvp");
  assert.equal(new Set(hits.map(o=>o.i)).size, count);
  return [hits.length,r.received.length-hits.length];
}
const i=process.argv.indexOf("--ref");
if(i>=0){
  const source=execFileSync("git",["show",process.argv[i+1]+":src/net/rooms.js"],{encoding:"utf8"});
  console.log("reference 800 pairs, delivered hits and tracers",stall(source,800));
}
for (const n of [800,5000]) {
  const counts=stall(current,n);
  assert.deepEqual(counts,[n,n]); console.log(n,"pairs, delivered hits and tracers",counts);
}
