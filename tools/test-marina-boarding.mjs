// Exercise the actual interaction cards, ship headings and landing after the exit animation.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const out=(...v)=>process.stdout.write(v.join(' ')+'\n');
const G=loadGame({device:'phone',search:'seed=90210'}),C=G.CBZ,T=G.THREE;
C.game.mode='city';C.game.cityOrigin="exec";C.game.cityOriginPicked=true;C.city.build();C.game.state='playing';
C.spawnCityTraffic(0);
const bs=C.cityBerth.list();
out('cars',C.cityCars.length,'marine',C.cityCars.filter(C.isMarineHull).length,'bs',bs.length,'player',!!C.player,!!C.playerChar);
const yard=C.cityBoatyard;
C.game.cash=1e12;C.game.cityBank=2e11;
for(const r of yard.catalog())yard.buy(r.key);
const site=C.cityMarina.site(),P=C.player;

P.pos.set(site.QX+5,0,site.BZ);
const upd=C.updaters.filter(f=>f.order===9.4||f.order===37.36||f.order===39);
for (const f of upd)if(f.order!==39)f.fn(.55);
const q=C.interactions;
out('stream',C.streamEnsurePoint(site.QX+10,site.med.z,100));
const step=()=>{for(let i=0;i<55;i++)for(const f of C.updaters)if(f.order===33.45||f.order===41.5)f.fn(.05)};

const spaces=[];
for(const b of bs) {
 if(!['dealer','finger','med'].includes(b.kind))continue;
 assert(C.cityWaterAt(b.x,b.z),b.id+' centre dry');
 assert(Math.abs(Math.sin(b.heading))<1e-6,b.id+' broadside');
 const s=C.marineHulls.list().find(r=>r.spec.loa===b.loa&&r.spec.beam===b.beam);
 let aft=b.loa/2;
 if(s?.deck)for(const d of s.deck.decks)aft=Math.max(aft,d.d/2-d.z);
 const k=Math.cos(b.heading);
 spaces.push({id:b.id,x:b.x,xw:b.beam/2,z0:b.z-(k>0?aft:b.loa/2),z1:b.z+(k>0?b.loa/2:aft)});
}
function checkOverlap(list){
 for(const [i,p] of list.entries())for(const q of list.slice(i+1)){
   assert(!(Math.abs(p.x-q.x)<p.xw+q.xw&&p.z0<q.z1&&p.z1>q.z0),'OVERLAP '+p.id+' '+q.id)
 }
 out(list.length,'envelopes clear');
}
assert(spaces.length>=102);
checkOverlap(spaces);
let passed=0,exits=0,steered=0;
const hulls=[];
for(const b of bs){
 const c=b.occupant;
 if(!c||!c.model||b.kind==='anchorage')continue;
 const S=C.marineHulls.specFor(c);if(!S)continue;
 C.cityMaterializeCar(c); c.group.visible=true; const r=c._deckRig;
 c.group.updateMatrixWorld(true);
 const mat=c.group.matrixWorld.elements;
 assert(Math.abs(mat[10]-Math.cos(c.heading))<.01 && Math.abs(mat[8]-Math.sin(c.heading))<.01, b.id+' wrong heading');
 let a=S.loa/2;
 if (r) for(const d of r.decks())if(!d.off&&Math.abs(d.x)<=d.hw&&d.top<1.8)a=Math.max(a,d.hd-d.z);
 const w=S.beam/2,s=Math.sin(c.heading||0),k=Math.cos(c.heading||0),x=c.pos.x-s*(a+.85),z=c.pos.z-k*(a+.85),y=C.builtTopAt(x,z,1.15);
 hulls.push({id:b.id,x:c.pos.x,xw:w,z0:c.pos.z-(k>0?a:S.loa/2),z1:c.pos.z+(k>0?S.loa/2:a)});
 P.pos.set(x,y,z);P.dead=false;P.driving=false;P.grounded=true;
 if(C.cam)C.cam.yaw=c.heading+Math.PI;
 for(const f of upd)if(f.order===39)f.fn(.2);
 const now=q.current(),t=now?.target;
 out(b.id,c.model.name,r?.active,'stern',x.toFixed(1),y.toFixed(2),z.toFixed(1),'pos',c.group.position.y.toFixed(2),now?.kind,t?.transfer,t?.car===c||t===c);
 if(t?.car===c&&t?.transfer==='Board') {
   const card=q.cardOf(q.currentCand());
   if(!card){out('no card');continue}
   try {
    card.set.find(v=>v.id==='helm-take')?.fn();
    step();if(r){
      if(!r.contains(P.pos.x,P.pos.y,P.pos.z)){out('no on-deck',b.id);continue}
      passed++;
      for(const f of upd)if(f.order===39)f.fn(.2);
      const back=q.currentCand();
      if(back?.t?.transfer==='Step ashore'){
        q.cardOf(back)?.set.find(v=>v.id==='helm-take')?.fn();
        if(Math.hypot(P.pos.x-x,P.pos.z-z)<.15)exits++;else out('wrong exit',b.id);
      }else out('lost exit',b.id,back?.kind);
    }else{
      if(P.driving && P._vehicle===c) {steered++;C.boatStandUp(c);step();if(Math.hypot(P.pos.x-x,P.pos.z-z)<.15)exits++;else out('wrong boat exit',b.id)}
      else out('not driving',b.id,C.moves.carBeat(P),P._doorArc,!!P._vehicle);
    }
   }catch(e){out('fail',String(e.stack).slice(0,240))}
 }
}
checkOverlap(hulls);
out('passed',passed,'steered',steered,'exits',exits);
assert.equal(passed+steered,hulls.length);
assert.equal(exits,hulls.length);
assert(passed>=6&&steered>=16);
process.exit(0);
