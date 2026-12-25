#!/usr/bin/env node
/* OVER, UNDER AND BELOW. A border wall in Frontier can be climbed (a double ladder), passed underneath (a dug tunnel), and a country
   can keep its tanks, its missiles and its ruler under twelve metres of ground. In the real page, for Red Bluff:
     1  a ladder goes up against the wall, and whoever climbs it comes down on the other side
     2  a tunnel leads from one side to the other: his feet find its floor all the way, and the view is his own eyes in it
     3  its bunker is there: down the ramp to the hall, twelve metres; the lens stays under the roof with him
     4  in a war its ruler shelters; the war room of the enemy finds the bunker; the bomb spares whoever is in it
     5  what is on the pads is lost without a bunker and kept with one
     6  one penetrator is held, the second opens it: the ruler is dead, missiles are lost, one falls from the field into the hall
     7  drones: a scout sees what is there and comes home, a strike drone goes off on contact, eight sent by a country cost its enemy men
     node tools/frontier-under-check.mjs                                                                                    */
import { launch } from "./lib/cdp.mjs";
const rig = await launch({ window: "480,270", rafBudget: 1e9 });let bad = 0;
const ok = (v, what) => { console.log((v ? "  ok    " : "  FAIL  ") + what); if (!v) bad++; };
try {
  await rig.open("index.html", "mode=city&frontier=1&seed=90210");
  if (!(await rig.wait("window.CBZ&&CBZ.game&&CBZ.game.state==='title'", 240000, 500))) throw new Error("no title");
  if (!(await rig.wait("(CBZ.game.state==='title'&&CBZ.frontier&&CBZ.frontier.recon&&document.getElementById('playBtn').click(),CBZ.game.state==='playing'&&!!CBZ.frontier.under)", 240000, 2500))) throw new Error("never played");
  await rig.evl(`window.W=t=>new Promise(r=>setTimeout(r,t));window.till=async(f,s)=>{for(let i=0;i<s*4;i++){let v;try{v=f()}catch(e){}if(v)return v;await W(250)}return null};setInterval(()=>{CBZ.player.hp=CBZ.player.maxHp||100},100);1`);
  const A = JSON.parse(await rig.evl(`(async()=>{const C=CBZ,F=C.frontier,o={};C.player.pos.set(2460,C.groundBaseAt(2460,-1791)+.05,-1791);
    const q=await till(()=>F.walls.near(2466.9,-1797,8),90);if(!q)return JSON.stringify({none:1});o.top=q.top;const l=F.breach.ladder(q);o.lad=!!l;
    const b=F.breach.tunnel(F.walls.near(2450,-1797,8),true);o.tun=b&&b.len;o.low=0;let y=null;o.step=0;const p=C.player.pos;
    for(let s=-1;s<b.L+1.2;s+=.4){const a=b.at(s);if(y==null)y=C.floorAt(a[0],a[1],60);const f=C.floorAt(a[0],a[1],y+.6);o.step=Math.max(o.step,Math.abs(f-y));y=f;o.low=Math.min(o.low,f-C.groundBaseAt(a[0],a[1]));if(Math.abs(s-7)<.21){p.set(a[0],f+.02,a[1]);o.fp=!!(await till(()=>C.inBurrow()&&C.fps.active,20));}}
    const e=b.at(b.L+1.5);p.set(e[0],C.groundBaseAt(e[0],e[1])+.05,e[1]);o.tp=!!(await till(()=>!C.fps.active,20));return JSON.stringify(o)})()`,true));
  ok(!A.none, "Red Bluff's wall stands against Salt Flats, " + (A.top || 0).toFixed(1) + " m"); ok(A.lad, "a ladder goes up against it");
  ok(A.tun > 8, "a tunnel under it, " + (A.tun || 0).toFixed(1) + " m"); ok(A.low < -2.5 && A.step < .45, "its floor leads down " + (-A.low).toFixed(1) + " m and up again, no step over " + (A.step || 0).toFixed(2) + " m");
  ok(A.fp, "in it he sees with his own eyes"); ok(A.tp, "and out of it the lens is behind him again");
  const B = JSON.parse(await rig.evl(`(async()=>{const C=CBZ,F=C.frontier,U=F.under,Q=F.realm,o={},p=C.player.pos,b=F.bases[8],g=b.at(203,32);p.set(g.x,F.height(g.x,g.z)+.1,g.z);const L=await till(()=>U.live&&U.live.i===8&&U.live,120);if(!L)return JSON.stringify({none:1});
    o.open=!!(await till(()=>L.open>=1,40));let y=L.y0;o.step=0;for(let s=-4;s<84;s+=.5){const q=L.at(s,0),f=C.floorAt(q.x,q.z,y+.8);o.step=Math.max(o.step,Math.abs(f-y));y=f;}o.deep=L.y0-y;
    const q=L.at(60,0);p.set(q.x,y+.02,q.z);await W(2500);o.cam=C.camera.position.y-L.y0;o.y=p.y-L.y0;o.spare=!!C.strategicBunkerShelterAt(p.x,p.y,p.z);p.set(g.x,L.y0,g.z);
    F.moves.act("war",8,1,true);o.sh=U.sheltered(8);o.ruler=!!(await till(()=>L.ruler,60));const t0=C.warroom.bunkerTarget({nation:Q.id(1)});o.blind=!(t0&&t0.owner===Q.id(8));F.recon.mark(1,8,F.recon.things(8).find(q=>q.k==="bunker"));const t=C.warroom.bunkerTarget({nation:Q.id(1)});o.target=t&&t.owner===Q.id(8);
    const m=C.polwar.militaryOf(Q.id(8)),m5=C.polwar.militaryOf(Q.id(5));m.missiles=6;const has=U.ready(8);o.save=[U.save(8,"missiles",2),U.save(5,"missiles",2)];
    const r=C.strategicBunkers.find(r=>r.owner===Q.id(8));o.v1=C.strategicBunkerBreach(r,{penCE:9}).verdict;o.v2=C.strategicBunkerBreach(r,{penCE:9}).verdict;await till(()=>L.told,30);await W(1500);o.dead=!!(L.ruler&&L.ruler.dead);o.slain=!!Q.book().r[8].slain;o.mis=m.missiles;const h=L.cell.breaches[0];o.fall=h&&C.floorAt(h.x,h.z,L.y0+1)-L.y0;o.after=[U.ready(8),U.sheltered(8)];return JSON.stringify(o)})()`,true));
  ok(!B.none && B.open, "the gate of its bunker opens"); ok(Math.abs(B.deep - 12) < .2 && B.step < .3, "one walks down " + (B.deep || 0).toFixed(1) + " m without a step");
  ok(B.cam < -5.2 && B.cam > B.y, "the lens is down there with him (" + (B.cam || 0).toFixed(1) + " m)"); ok(B.spare, "a bomb outside spares him");
  ok(B.sh && B.ruler, "in a war its ruler is at the table"); ok(B.blind, "the enemy does not know where until he has looked"); ok(B.target, "a scout has seen it: his war room knows where"); ok(B.save && B.save[0] === 0 && B.save[1] === 2, "missiles are safe under it and not without it");
  ok(B.v1 === "held" && B.v2 === "breach", "one round is held, the second goes through"); ok(B.dead && B.slain, "the ruler is dead, and it is known"); ok(B.mis < 6, "missiles are lost (" + B.mis + " of 6 left)");
  ok(B.fall < -9, "the hole leads into the hall"); ok(B.after && !B.after[0] && !B.after[1], "it shelters nobody now");
  const D = JSON.parse(await rig.evl(`(async()=>{const C=CBZ,F=C.frontier,R=F.recon,Q=F.realm,o={},P=C.player,b=F.bases[8],g=b.at(-80,-90),E=C.cityEcon,n=k=>C.game.cityInv?C.game.cityInv[k]|0:-1;P.pos.set(g.x,C.floorAt(g.x,g.z,99)+.05,g.z);await W(4000);
    if(Q.book().eyes)delete Q.book().eyes["p>8"];E.add("Scout Drone",1);E.add("FPV Drone",2);o.bag=[n("Scout Drone"),n("FPV Drone")];o.up=C.quad.fly("Scout Drone");const at=(a,h,c)=>{const q=C.quad.on,u=b.at(a,h);if(!q)return;q.hp=999;q.pos.x=u.x;q.pos.z=u.z;q.pos.y=C.groundBaseAt(u.x,u.z)+c;};
    C.quad.step(.05);o.on=!!C.quad.on;await W(600);o.out=n("Scout Drone");const L=[[10,-20],[60,0],[200,-10]];for(const l of L){if(!C.quad.on)break;at(l[0],l[1],24);const q=b.at(l[0]>100?212:24,l[0]>100?32:24),p=C.quad.on.pos;C.cam.yaw=Math.atan2(p.x-q.x,p.z-q.z);C.cam.pitch=.5;for(let i=0;i<24&&C.quad.on;i++){C.quad.step(.1);await W(90);}}
    o.saw=[...new Set(R.seen(8).map(q=>q.k))];at(-80,-90,6);C.quad.recall();for(let i=0;i<400&&C.quad.all.length;i++)C.quad.step(.05);await W(600);o.home=n("Scout Drone");
    await W(1200);const s0=C.polwar.militaryOf(Q.id(8)).soldiers;o.f=C.quad.fly("FPV Drone");C.quad.step(.05);if(C.quad.on){at(24,-6,14);C.quad.on.vel&&(C.quad.on.vel.y=-20);C.keys.shift=true;for(let i=0;i<200&&C.quad.on;i++)C.quad.step(.04);C.keys.shift=false;}o.boom=!C.quad.on;await W(500);o.left=n("FPV Drone");
    const m=C.polwar.militaryOf(Q.id(8)),c0=m.soldiers;for(const q of R.things(8))R.mark(1,8,q);o.order=R.strike(1,8,"troops").ok;R.jobs.forEach(j=>j.t=.01);await till(()=>C.quad.all.length,120);o.eight=C.quad.all.length;for(let i=0;i<3000&&C.quad.all.length;i++)C.quad.step(.04);await till(()=>m.soldiers<c0,60);o.lost=[c0,m.soldiers];return JSON.stringify(o)})()`,true));
  ok(D.up && D.on && D.out === 0, "a scout goes up out of the bag"); ok(D.saw && D.saw.includes("bunker") && D.saw.includes("troops"), "over the base it sees: " + (D.saw || []).join(", ")); ok(D.home === 1, "and comes home into the bag");
  ok(D.f && D.boom && D.left === 1, "a strike drone goes off where it touches, and is spent"); ok(D.order && D.eight === 8, "a country sends eight of them"); ok(D.lost && D.lost[1] < D.lost[0], "the garrison counts its men after it: " + (D.lost || []).join(" -> ")); if (process.env.V) console.log(JSON.stringify(D));
  const E = rig.errors.filter((e) => /under|breach|burrow|solidground|recon|quadcopter/.test(String(e))); ok(!E.length, "no errors" + (E.length ? ": " + E[0] : ""));
} catch (e) { console.log("CRASH " + (e.stack || e)); bad++; }
await rig.close(); console.log(bad ? bad + " failed" : "frontier-under-check: all good"); process.exit(bad ? 1 : 0);
