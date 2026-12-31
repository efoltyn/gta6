// New, legacy and malformed messages on the same channel. No browser or network.
import assert from "node:assert/strict";
import rooms from "../src/net/rooms.js";
const { packDuel, unpackDuel } = rooms;
function check(m) {
  const raw = JSON.stringify(m), packet = packDuel(raw);
  assert(packet?.startsWith("@"));
  assert(!packet.includes("\n"));
  assert.equal(Buffer.byteLength(packet), packet.length);
  assert.deepEqual(JSON.parse(unpackDuel(packet)), JSON.parse(raw));
  assert(packet.length < raw.length);
}
const hit = { e:"pvp", to:2, dmg:27, head:0, nl:0, c:.79, k:"m4a1", t:"ev" };
const shot = { t:"ev", e:"shots", flash:1, l:[[0,"m4a1",23.47,1.31,-967.55,14.72,.85,-994.25,4,0,10,0,65535]], h:[] };
for (const zone of ["neck","chest","abdomen","armL","armR","legL","legR"]) check({...hit,zone});
assert.equal(packDuel(JSON.stringify({...hit,zone:"unknown"})), null);
for(let i=0;i<2048;i++){
  const m = { ...hit, dmg:i%130, head:i%2, nl:+!!(i&2), k:i%3===0?'a "\\b^|@~!':'rifle-'+i };
  if(i&1)m.id=1;
  if(i&2)m.race=21474836;
  if(i&4)m.p=[(i-300)/100,1.2,-.1];
  if(i&8)m.sh=1;
  if(i&16)m.o=[-12345.67,.02,9.43];
  if(i&32)m.r=65535-i;
  if(i&64)m.d=105556;
  check(m);
  const l = [...shot.l[0]];
  l[1]=m.k;l[8]=i%5;l[9]=-i;
  if(i&1)l.pop();else l[12]=i+1;
  check({ ...shot, l:[l], race:i+1, id:i%8+1 });
}
for(const m of [{...hit,k:"\n!"},{...hit,k:"👀"},{...hit,c:1.115},{...hit,p:[11,2.4]},
  {...hit,o:[-.1,3,1/3]},{...hit,dmg:null},{...hit,head:"0"},{...hit,extra:0},
  {...hit,to:2**31},{...shot,flash:0},{...shot,l:[[...shot.l[0].slice(0,12),[[2,3,4]]]]},
  {...shot,h:[1]},{...shot,l:[shot.l[0],shot.l[0]]}]) {
  assert.equal(packDuel(JSON.stringify(m)),null);
}
for(const raw of ["", "!", "@", "@\n", "@@@@@@@@", "@"+String.fromCharCode(32).repeat(201), "@not a packet"])
  assert.equal(unpackDuel(raw),null);
const make = metadata => {
  const firm=[],quick=[],out=[];
  const q={readyState:"open",bufferedAmount:0,send:s=>quick.push(s)};
  const p=rooms.twoLines({metadata,peerConnection:{createDataChannel:()=>q},send:s=>firm.push(s)},
    s=>out.push(JSON.parse(s)),false);
  p.quick("ok");quick.length=0;
  return {p,firm,quick,out};
};
for (const metadata of [{},{eventBytes:1},{eventBytes:1,duelBytes:1}]) {
  const {p,firm,quick,out}=make(metadata);
  p.send(JSON.stringify(hit));
  assert.equal(firm[0],quick[0]);
  const marker=metadata.duelBytes?"@":metadata.eventBytes?"~":"{";
  assert.ok(firm[0].startsWith("!p1|"+marker));
  // A malformed new-format quick copy must leave the reliable copy valid.
  p.quick("!p1|@");
  p.firm(firm[0]);p.quick(quick[0]);
  const other={...hit, future:"unknown field"};
  p.send(JSON.stringify(other));
  assert(!firm[1].startsWith("!p2|@"));
  p.quick(quick[1]);p.firm(firm[1]);
  assert.deepEqual(out,[hit,other]);p.stop();
}
console.log("4096 exact round trips, malformed and unsupported inputs, metadata negotiation and reliable recovery passed");
