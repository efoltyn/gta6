// Run the real scan and ROE clocks without streaming a whole capital.
// Expose only the watch rotation and its roster in the node fixture.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadGame} from './lib/city-node.mjs';
const frontier=process.argv.includes('--frontier');
const {CBZ:C,THREE:T}=loadGame({frontier,device:frontier?'phone':'desktop',skip:/\/city\/protection\.js$/});
const code=readFileSync(new URL('../src/city/protection.js',import.meta.url),'utf8');
vm.runInThisContext(code.replace('CBZ.protection = {','CBZ.protection = { MS,tickSnipers,PRES,gateThreatFor,canPursue,'),{filename:'protection.js'});
const {MS,tickSnipers,PRES}=C.protection,L=C.cityLaw,P=C.player,V=(...a)=>new T.Vector3(...a);
const log=x=>process.stdout.write(JSON.stringify(x)+'\n');
const pa=C.city.playerActor||{isPlayer:true,pos:P.pos};
C.city.playerActor=pa;
P.dead=false;P.pos.set(10,7,25);
C.game.state='playing';C.game.mode='city';C.game.cityStowedWeapon=null;
const q={pos:V(10,19,-50),_protUnit:true,job:'counter-sniper',group:new T.Group()};
const cop={pos:V(10,7,29)}, next={pos:V(10.2,7,29)};
const unit={ped:q,role:'counter-sniper',fireT:0,aimT:0};
MS.units.push(unit);
let pres=false,ads=false,aim=cop,armed=true,blocked=false;
C.presidency.current=()=>pres?{kind:'player',ped:P}:{kind:'npc',ped:cop};
C.isSittingPresident=()=>pres; C.cityHasGun=()=>armed;
C.isAimingWeapon=()=>armed; C.isADS=()=>ads&&armed;
C.currentGun=()=>({slot:'rifle'});C.aimedActor=()=>aim&&{actor:aim};
C.actorAimAt=()=>{}; const muzzle=V(10,20.4,-49.3);
C.actorMuzzle=()=>muzzle;
const shots=[],hits=[],sight=[];
C.clearLineOfFire=(...args)=>{sight.push(args);return !blocked};
C.tracer=(from,to,info)=>shots.push({from:{...from},to:{...to},hit:info.hit});
C.cityHurtPlayer=(...args)=>hits.push(args[7]);
C.gunVoice=()=>{};C.citySay=()=>{};
function advance(ticks){for(let k=0;k<ticks;k++){L.frame(.25);tickSnipers(.25)}}
function rule(c){return L.roe(c,pa,true,1,false,true)}
const rnd=Math.random; Math.random=()=>.2;
try{
  advance(24);
  const carry={aiming:L.playerState(cop,false).aiming,roe:rule(cop),shots:shots.length};
  log({carry});
  assert.deepEqual(carry,{aiming:false,roe:'nonlethal',shots:0});
  MS.gateHostile=pa;
  assert.equal(C.protection.gateThreatFor(cop),null);
  assert.ok(C.protection.canPursue(pa));
  ads=true;aim={_protUnit:'hired',_det:true};advance(14);
  assert.equal(shots.length,0,'private detail');
  aim=null;advance(18);assert.equal(shots.length,0,'aiming away');
  aim=cop;advance(2);
  assert.equal(C.protection.gateThreatFor(cop),pa);
  assert.equal(rule(cop),'lethal');assert.equal(rule(next),'nonlethal','neighbor is not in sights');
  assert.equal(shots.length,0,'time spent watching a rifle cannot count as target lock');
  ads=false;PRES.hostile=true;PRES.threat=pa;advance(8);assert.equal(shots.length,0,'lowered before settling');
  ads=true;blocked=true;advance(12);assert.equal(shots.length,0,'wall');
  blocked=false;advance(12);assert.ok(hits.length>0,'held sights on principal');
  const hit=hits[0], s=shots[0];
  assert.deepEqual({...hit.origin},s.from);assert.deepEqual({...hit.point},s.to);
  assert.deepEqual(s.from,{...muzzle});assert.ok(s.to.y>7.7&&s.to.y<8.6);
  assert.deepEqual(sight.at(-1).slice(-3),[s.to.x,s.to.y,s.to.z]);
  const count=shots.length;pres=true;MS.playerIsPres=true;advance(20);
  assert.equal(C.protection.gateThreatFor(cop),null);
  assert.equal(shots.length,count,'sitting president');
  pres=false;MS.playerIsPres=false;ads=false;aim=null;armed=false;advance(20);
  assert.equal(shots.length,count,'unarmed');
  armed=true;C.cityGunshot(10,25,pa,55);advance(16);assert.ok(shots.length>count,'actual hostile gunfire');
  assert.equal(L.roe(cop,pa,true,1,true,true),'shoot');
  log({frontier,shot:s,shots:shots.length,checks:'PASS'});
}finally{Math.random=rnd}
