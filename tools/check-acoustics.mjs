// node tools/check-acoustics.mjs [output.wav] with node-web-audio-api and ffmpeg.
// Offline only. Render the game mixer with a fixed listener and repeatable takes.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const {OfflineAudioContext} = createRequire(import.meta.url)('node-web-audio-api');
const rate=44100, cache=new Map(), clips=[];
async function render(label,fire,inside=false,blocked=false,seconds=.65) {
  const ctx=new OfflineAudioContext(2,Math.round(rate*seconds),rate);
  Object.defineProperty(ctx,'state',{value:'running'});
  const C={isMobileDevice:true,game:{mode:'city',state:'playing'},player:{pos:{x:0,y:0,z:0}},
    ceilingOver:()=>inside?3:Infinity,wallBetween:()=>blocked,camera:{matrixWorld:{elements:[1,0,0]}}};
  let seed=137;
  const math=Object.create(Math);
  math.random=()=> (seed=seed*16807%2147483647)/2147483647;
  const pending=[];
  async function fetch(file){
    if (!cache.has(file)) cache.set(file,execFileSync('ffmpeg',['-loglevel','error','-i',file,'-t','3','-f','wav','-'],{maxBuffer:3000000}));
    return {ok:true,arrayBuffer:()=>Uint8Array.from(cache.get(file)).buffer};
  }
  const decode=ctx.decodeAudioData.bind(ctx);
  ctx.decodeAudioData=data=>{const p=decode(data); pending.push(p);return p};
  vm.runInNewContext(readFileSync('src/systems/audio.js','utf8'),{Float32Array,Math:math,console,performance,navigator:{},setTimeout,fetch,
    window:{CBZ:C,AudioContext:function(){return ctx}}});
  C.initAudio();
  fire(C);
  await new Promise(resolve=>setImmediate(resolve));
  await Promise.all(pending);
  await new Promise(resolve=>setImmediate(resolve));
  const b=await ctx.startRendering(), wave=new Float32Array(b.length*2);
  let peak=0,first=Infinity;
  const power=[0,1].map(channel=>{
    let sum=0;
    b.getChannelData(channel).forEach((v,i)=>{
      wave[2*i+channel]=v;sum+=v*v;peak=Math.max(peak,Math.abs(v));
      if(Math.abs(v)>.00005)first=Math.min(first,i/rate);
    });
    return Math.sqrt(sum/b.length);
  });
  assert(peak>0 && peak<1,label+' peak '+peak);
  console.log(label,...[...power,peak,first].map(x=>x.toFixed(5)));
  clips.push(Buffer.from(wave.buffer));
  return {power,first};
}
for(const sole of ['asphalt','setts','dirt','grass','sand','packed','snow','wet']){
  await render(sole,C=>{for(let i=0;i<3;i++) C.sfx('step',{force:true,sole:sole==='wet'?'asphalt':sole,
    pitch:1,pan:i%2?.105:-.105,wet:+(sole==='wet'),delay:i*.36})},false,false,1.25);
}
const at=x=>C=>C.sfxAt('door_close',x,0);
const left=await render('left',at(-8));
const right=await render('right',at(8));
const wall=await render('blocked',at(8),false,true);
const far=await render('far',at(45));
assert(left.power[0]>left.power[1]*2 && right.power[1]>right.power[0]*2);
assert(wall.power[1]<right.power[1]*.4 && far.first>right.first+.09);
await render('room',at(8),true);
await render('bark',C=>C.dogVoice('bark',-6,2,1));
await render('rifle',C=>C.gunVoice('carbine',25,25,0),false,false,1.5);
await render('crowd',C=>C.crowdVoiceAt(-15,3,{cheer:1}),false,false,3.6);
// Run the city emitters without starting their menus or race simulation.
function cityCue(file,name,x=0,go=false){
  const source=readFileSync('src/city/'+file+'.js','utf8');
  const start=source.indexOf('  function '+name+'(');
  assert(start>=0);
  const fn=source.slice(start,source.indexOf('\n  }',start)+4);
  return C=>vm.runInNewContext('('+fn+')(go)',{
    CBZ:C,go,player:()=>C.player,phoneWorld:()=>({x,y:0,z:0})
  });
}
await render('handset',cityCue('phone','ringTone'),true,false,.85);
await render('countdown',cityCue('speedway_race','beep'));
await render('green',cityCue('speedway_race','beep',0,true));
const desk=await render('desk',cityCue('president_office','ringBurst',-7),true,false,1.3);
const muffled=await render('desk-wall',cityCue('president_office','ringBurst',-7),true,true,1.3);
assert(desk.power[0]>desk.power[1]*2 && muffled.power[0]<desk.power[0]*.4);
if(process.argv[2])execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar',String(rate),'-ac','2','-i','-',process.argv[2]],{input:Buffer.concat(clips)});

// Exercise each cue separately so an inaudible layer cannot hide behind another effect.
if(process.env.ALL_CUES){
  let names;
  await render('manifest',C=>{
    names=[...Object.keys(C.audioManifest.effects),...Object.keys(C.audioManifest.guns),'horn'];
    C.sfx('click');
  });
  for(const name of names) await render(name,C=>C.sfxAt(name,5,2),false,false,2);
}

let tick;
const steps=[],player={pos:{x:0,z:0},grounded:true,speed:4};
const game={player,playerChar:{},game:{mode:'city'},weather:{wetness:.7},
  ground:{at:()=>'dirt',hold:(kind,speed,wet)=>({kind,wet})},
  onUpdate:(_,fn)=>tick=fn,sfx:(name,o)=>steps.push(o)};
vm.runInNewContext(readFileSync('src/systems/ambient.js','utf8'),{window:{CBZ:game}});
function walk(dx){for(let i=0;i<60;i++){player.pos.x+=dx;tick(1/60)}}
walk(0);
for(const state of ['dead','driving','_mountedAnimal','prone']){
  player[state]=true;walk(4/60);player[state]=false;
}
game.playerChar.swimming=true;walk(4/60);game.playerChar.swimming=false;
walk(50);
assert.equal(steps.length,0);
walk(4/60);
assert.equal(steps.length,2);
assert.equal(steps[0].sole,'dirt');
assert.equal(steps[0].wet,.7);
assert.equal(steps[0].pan,-steps[1].pan);
