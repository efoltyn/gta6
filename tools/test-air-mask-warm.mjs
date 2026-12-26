// Use the game's real material classifier, walk and frame callbacks.
// A deliberately slow simulated linker holds one program across frames.
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import assert from "node:assert/strict";
const T=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const src=readFileSync(new URL("../src/core/fxwarm.js",import.meta.url),"utf8");
function test({khr=true,card=false,fly=true,enabled=true,mode="city"}={}){
  const ticks=new Map(),scene=new T.Scene(),queued=[],props=new Map(),saved=[];
  scene.fog=new T.Fog(0,10,500);
  for(let i=0;i<5;i++){
    const m=new T.MeshLambertMaterial({flatShading:i===1});
    const o=new T.Mesh(new T.PlaneGeometry(1,1),m);
    o.name="patch"+i;
    if(i!==4)o.userData.terrain=true;
    if(i===3)m.defines={CBZ_NOMASK:1};
    scene.add(o);
    const state={currentProgram:{name:o.name},_cbzFF:4,uniformsList:[],uniforms:{},fog:scene.fog};
    props.set(m,state);saved.push({...state});
  }
  let linked=false;
  const r={isWebGLRenderer:true,properties:props,extensions:{has:k=>khr&&k==="KHR_parallel_shader_compile"},
    getContext:()=>({flush(){}}),
    compile(s){
      s.traverse(o=>{
        queued.push([o.name,env.__cbzFragFlags]);
        const p=props.get(o.material);
        p._cbzFF=5;p.uniformsList=null;p.uniforms={};p.fog=null;
        p.currentProgram={program:{},isReady:()=>linked,getUniforms(){throw Error("blocking call")}};
      });
    }};
  const CBZ={CONFIG:{AIR_MASK_WARM:enabled},scene,camera:new T.PerspectiveCamera(),renderer:r,
    game:{mode,state:"playing"},player:{_aircraft:fly?{}:null},cardUp:card,net:{active:true,players:new Map([[2,{}]])},
    onAlways:(k,f)=>ticks.set(k,f)};
  const env=vm.createContext({window:{CBZ,THREE:T},console,performance,__cbzFragFlags:4,
    __cbzIsCutSurface:globalThis.__cbzIsCutSurface});
  vm.runInContext(src,env);
  const frames=n=>{for(let i=0;i<n;i++){ticks.get(1.19)();ticks.get(1.3)(1/25);}};
  frames(12);
  assert.equal(env.__cbzFragFlags,4);
  for(const [i,o]of scene.children.entries())for(const [k,v]of Object.entries(saved[i]))
    assert.equal(props.get(o.material)[k],v,k);
  if(khr&&fly&&!card&&enabled&&mode==="city"){
    assert.deepEqual(queued,[["patch0",5]]);
    linked=true;frames(30);
    assert.deepEqual(queued,[["patch0",5],["patch1",5]]);
  }else assert.deepEqual(queued,[]);
}
test();test({khr:false});test({card:true});test({fly:false});test({enabled:false});test({mode:"arena"});
console.log("Pilot crater variants, slow driver, deduplication, flags and material restoration passed");
