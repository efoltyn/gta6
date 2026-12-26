// node tools/test-fleet-decks.mjs [--desktop] [--frontier]
// Drive each playable vessel, walk its paths in both directions and
// leave the helm at three headings with a tilted deck.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const device=process.argv.includes("--desktop")?"desktop":"phone", frontier=process.argv.includes("--frontier");
const G=loadGame({device,frontier}),C=G.CBZ,T=G.THREE,R=C.marineHulls;
C.game.mode='city';
const failures=[],out=[];
let bufferBytes=0,probes=0,boots=0,passages=0; const contacts={};
function ok(x,what){if(!x)failures.push(what)}
C.cityWaterAt=()=>true; C.citySeaHeightAt=()=>0;
C.cityUpdatePlayerCarVisual=C.cityVehicleRunOver=C.cityVehicleTickDamage=C.waterWakeFor=C.cityPaxAboard=undefined;
C.cityExitVehicle=()=>{C.player.driving=false;C.player._vehicle=null};
C.CONFIG.BOAT_QUAY_COLLIDE=false;
for (const r of R.listAll()){
  const b=R.build(r.key),S=r.spec,H=S.helm;
  const isShip=/^yacht\d/.test(r.key);
  let meshes=0,tris=0;
  b.updateMatrixWorld(true);
  b.traverse(m=>{if(m.isMesh){meshes++;const g=m.geometry;tris+=(g.index?.count||g.attributes.position.count)/3;
    bufferBytes+=(g.index?.array.byteLength||0);
    for (const attr of Object.values(g.attributes)) bufferBytes+=attr.array.byteLength;
    ok(g.attributes.position.array.every(Number.isFinite),r.key+' nonfinite geometry');
  }});
  ok(tris>0,r.key+' triangles');
  const view=(p,d,far)=>new T.Raycaster(new T.Vector3(...p),new T.Vector3(...d),0.001,far).intersectObject(b,true).filter(o=>!o.object.material.transparent);
  if(H && r.deck) {
    const block=view([H.x,H.y,H.z],[0,0,1],1.8);
    ok(!block.length,r.key+' blocked at helm '+block[0]?.distance);
  }
  if(isShip){
    const labels=b.userData.marineRooms.map(q=>q.label);
    for(const l of ['Owner’s suite','Bridge','Dining room']) ok(labels.includes(l),r.key+' missing '+l);
    ok(meshes<=40, r.key+' >40 meshes');
  }
  const c={group:b,detailStyle:r.key,pos:new T.Vector3(),v:0,heading:0,_hullSpec:S,model:{body:'boat',detailStyle:r.key}};
  if(!r.scenery){
    C.keys={w:true};
    for(let i=0;i<160;i++) assert(C.marineHelm(c,1/40,{}),r.key+' marineHelm inactive');
    const speed=c.v;ok(c.v>0&&c.pos.z>0,r.key+' no acceleration');
    C.keys={w:true,a:true};
    for(let i=0;i<80;i++) C.marineHelm(c,1/40,{});
    ok(Number.isFinite(c.heading)&&Math.abs(c.heading)>0.0001,r.key+' no steering');
    C.keys={};const v=c.v;
    for(let i=0;i<100;i++) C.marineHelm(c,1/40,{});
    ok(Number.isFinite(c.v)&&Math.abs(c.v)<Math.abs(v)+.001,r.key+' failed coast');
    out.push({name:r.key,meshes,tris,msAfter4s:+speed.toFixed(3),rooms:b.userData.marineRooms?.length||0,deck:!!r.deck});
  }else out.push({name:r.key,meshes,tris,scenery:true});
  if(!r.deck)continue;
  b.rotation.set(0,0,0);b.position.set(0,0,0); b.updateMatrixWorld(true);
  const rig=C.movingPlatform(b,{...r.deck,marine:true}); c._deckRig=rig;
  const ground=(x,z,y)=>C.mpGroundAt(x,z,y,-Infinity);
  function walk(x,z0,z1,start,end,where) {
    run(x,z0,z1,start,end,where);
    run(x,z1,z0,end,start,where+' reverse');
  }
  function run(track,z0,z1,start,end,where) {
    let y=start;
    const n=Math.ceil(Math.abs(z1-z0)/.094);
    for(let j=0;j<=n;j++){
      const z=z0+(z1-z0)*j/n,prev=y;
      const x=typeof track==="function"?track(z):track;
      const p={x,z};
      y=ground(x,z,y);probes++;
      if(!Number.isFinite(y)||Math.abs(prev-y)>.451){failures.push([r.key,where,'gap',x,z,prev,y]);return}
      if(!where.includes('reverse') && j%3===0) {
        const e=view([x,y+1.77,z],[0,-1,0],1.66)[0];
        if(e) {const tag=r.key+' '+where; (contacts[tag]??=[]).push([+z.toFixed(2),+(1.77-e.distance).toFixed(2),e.object.material.color.getHexString()])}
      }
      C.mpCollide(p,.32,y,y+1.79);
      if(Math.hypot(x-p.x,z-p.z)>.002){failures.push([r.key,where,'wall',x,z,y,p]);return}
    }
    ok(Math.abs(y-end)<.16,[r.key,where,'wrong level',y,end]);passages++;
  }
  if(r.key==='patrol') walk(0,-6.56,.35,1.1,1.1,'interceptor aisle');
  if(r.key==='landing'){
    walk(0,-11.71,-6.11,.95,.95,'ready room');
    walk(0,-5.09,11.21,.95,.95,'vehicle well');
    for(const sign of [-1,1]) walk(2.94*sign,-4.27,-9.7,.95,3.7,'landing stair');
    walk(0,-10.63,-7.52,3.7,3.7,'landing helm');
  }
  if(r.key==='cutter'){
    walk(0,-23.21,6.72,1.1,2.0,'rescue platform to mess');
    for(const sign of [-1,1]) walk(2.57*sign,-11.92,-6.57,2.0,4.65,'cutter stair');
    walk(0,-6.47,4.67,4.65,4.65,'cutter helm');
  }
  if(r.key==='diveboat') walk(0,-6.77,3.11,.28,1.24,'dive gate');
  if(r.key==='sloop') walk(z=>0.18*Math.max(0, Math.min(1, -1.42-z)), -8.22,1.5,.37,.52,'companionway');
  if(r.key==='trawler') walk(0,-11.3,3.15,.47,2.59,'wheelhouse');
  if(r.key==='sportfish'){walk(1.15,-6.87,-4.0,.35,1.48,'swim platform');walk(0,-2.8,1.8,1.48,1.54,'saloon');walk(1.24,-3.91,-1.43,1.48,3.68,'flybridge')}
  if(r.key==='cruiser'){walk(1.2,-8.6,-4.84,.31,1.35,'swim platform');walk(0,-2.8,1.8,1.35,1.42,'saloon');walk(1.28,-4.7,-2.0,1.35,3.81,'flybridge')}
  if(r.key==='yacht'){walk(2.42,-17.6,-12,.44,2.37,'swim platform');walk(0,-9.5,-.80,2.37,2.42,'saloon');walk(-1.36,-7.15,-3.57,2.42,5.38,'upper');walk(0,-5,4.25,5.38,5.38,'bridge');walk(1.32,-5.5,-2.12,5.38,8.28,'sun')}
  if(isShip){
    const A=C.yachtSolve(S.loa),D=r.deck.decks;
    const aft=D.find(d=>d.tread&&d.z<-S.loa*.4&&d.x>0);
    if(aft)walk(aft.x,-S.loa*.51,-S.loa*.402,A.platY+.1,A.freeboard+.08,'transom');
    for(let k=0;k<=A.tiers;k++){
      const y=A.deckY[k]+.15;
      walk(0,A.supZ0[k]-.5,k===Math.max(1,A.tiers-1)?H.z:A.supZ1[k]-.57,y,y,'hall'+k);
      const t=D.find(d=>d.tread&&Math.abs(d.top-y-.27)<.07&&d.z<A.supZ0[k]+10&&d.z>A.supZ0[k]);
      if(k<A.tiers){
        if(!t){failures.push([r.key,'stair missing',k]);continue}
        const last=D.filter(d=>d.tread&&d.x===t.x&&d.z>=t.z&&d.z<t.z+4&&d.top<=A.deckY[k+1]+.2).at(-1);
        walk(t.x,t.z-.32,last.z+.35,y,A.deckY[k+1]+.15,'stairs'+k);
      }
    }
  }
  rig.release();
  for(const yaw of [0,.47,2.91]){
    b.position.set(13,0.23,-5);b.rotation.set(.037,yaw,.055,'YXZ');b.updateMatrixWorld(true);
    const R=C.movingPlatform(b,{...r.deck,marine:true});c._deckRig=R;
    const P=C.player={driving:true,_vehicle:c,pos:new T.Vector3(10000,0,0)};
    ok(C.boatStandUp(c),r.key+' stand refused');
    const a=R.localOf(P.pos.x,P.pos.y,P.pos.z,{});
    ok(R.contains(P.pos.x,P.pos.y,P.pos.z)&&Math.hypot(a.x-H.x,a.z-H.z)<2.4&&Math.abs(P.pos.y-R.worldOf(a.x,H.y-1.4,a.z,{}).y)<1.25,[r.key,'stood outside',a,H]);
    boots++;R.release();
  }
}
ok(out.length===22 && passages===96 && boots===66,"incomplete coverage");
ok(!Object.keys(contacts).length,"geometry across head/body during deck walk");
G.print(JSON.stringify({device,world:frontier?'Frontier':'Gang City',probes,boots,passages,bufferBytes,failures,contacts,out},null,2));process.exit(failures.length?1:0);
