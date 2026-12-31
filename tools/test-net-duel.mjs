// Aim through the posed player using the live shooter sweep, network hit and damage routing.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const frontier=process.argv.includes('--frontier'),device=process.argv.includes('--desktop')?'desktop':'phone';
const G=loadGame({frontier,device}),{CBZ:C,THREE:T,print}=G,N=C.net;
const root=new T.Group();
C.scene.add(root);C.city.arena={root,lots:[],roads:[],shopLots:[],center:{x:0,z:0},groundHeightAt:()=>0};
C.registerGroundBase('city',()=>0);
Object.assign(C.game,{mode:'city',state:'playing',elapsed:35});
C.player.pos.set(0,0,-9); C.camera.position.set(0,1.4,-9);
const packets=[];
N.active=true;N.id=N.hostId=1;N.players.set(2,{name:'Cooper',id:2});
N.send=m=>packets.push(JSON.parse(JSON.stringify(m)));
C.bodyWound=null;
const cases=[];
function run(build,gender){
 const char=C.makeCharacter({build:gender,stature:build,physique:'average'});
 const R={char,group:char.group,netKind:'player',netId:2,hp:200,pos:char.group.position};
 root.add(R.group);C.netRemoteTargets=out=>{out.push(R);return out};
 function fire(label,x,y,expected,dt=1/60){
   packets.length=0;
   C.fpsTraceShot("carbine",x,y,-9,0,0,1,{reach:12,dt});
   const hits=packets.filter(m=>m.e==='pvp');
   assert(hits.length<=1);
   const actual=!hits.length?'miss':hits[0].head?'head':'body';
   if(label==='shin' && hits.length) assert.equal(hits[0].zone,'legL');
   if(label==='chest' && hits.length) assert(["chest","abdomen"].includes(hits[0].zone));
   cases.push({label,expected,actual,x,y,build,gender,dt});
 }
 for(const crouch of [false,true]){
   char.crouch=crouch;for(let i=0;i<25;i++)C.animChar(char,0,.05);
   R.group.updateMatrixWorld(true);
   const H=char.head.getWorldPosition(new T.Vector3()),A=char.parts.la.getWorldPosition(new T.Vector3()),L=char.parts.ll.getWorldPosition(new T.Vector3());
   for(const dt of [1/30,1/60,1/120]){
    fire('head',H.x,H.y,'head',dt);
    fire('clear above',H.x,H.y+.32,'miss',dt);
    fire('chest',0,(A.y+L.y)/2,'body',dt);
    fire('beside arm',.53,(A.y+L.y)/2,'miss',dt);
    fire('beside head',.27,H.y,'miss',dt);
    fire('leg',L.x,L.y-.13,'body',dt);
    const shin=char.low.ll.localToWorld(new T.Vector3(0,-char.profile.legLo*.52,0));
    fire('shin',shin.x,shin.y,'body',dt);
   }
 }
 root.remove(R.group);
}
for(const height of [.92,1,1.075]) for(const g of ['f','m'])run(height,g);
const missed=cases.filter(c=>c.expected!==c.actual);
print({frontier,device,count:cases.length,failures:missed.length,missed:missed.slice(0,2),unique:[...new Set(missed.map(m=>m.label))],errors:G.errors.slice(0,1)});
assert.equal(missed.length,0);
assert.equal(G.errors.length,0);
