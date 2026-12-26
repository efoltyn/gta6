// Look both ways through real panes, including applied siding. A dark box in
// front or an interior liner behind the pane breaks the view either way.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const G=loadGame({device:process.argv.includes('--phone')?'phone':'desktop'}), C=G.CBZ, T=G.THREE;
C.game.mode='city'; C.game.state='playing';
const ray=new T.Raycaster(), p=new T.Vector3(), n=new T.Vector3(), side=new T.Vector3();
const types=process.env.ONLY?.split(',')||['trailer','adobe','ranch','manor','metrohouse','plantation','techhouse','greekrev','machiya','desertmod','spanish','romanvilla','townhouse'];
let total=0, sealed=0;
for(const style of types) {
  if(!C.facadeDef(style))continue;
  let seen=0, blocked=0;
  for(let i=0;i<4;i++){
    const root=new T.Group();
    C.scene.add(root); C.city.arena={root,lots:[],roads:[],groundHeightAt:()=>0};
    const b=C.cityMakeBuilding(root,7+i*51,11+i*48,16,14,style==='trailer'?1:2,0x9a948a,i,{home:true,stairs:false,dress:{style,worn:i%2===1}});
    C.cityFlushPools();root.updateMatrixWorld(true);
    for(const w of b.windows){
      if(w.hh<.12 || Math.max(w.hw,w.hd)<.12)continue;
      const xf=w.hw<w.hd;
      n.set(xf?Math.sign(w.x-b.ox):0,0,xf?0:Math.sign(w.z-b.oz));
      side.set(n.z,0,-n.x);
      let ok=0, obstruction;
      // Thin timber lattice can legitimately shade individual samples.
      for(const [a,h] of [[-.38,.35],[.38,-.35],[-.22,-.25],[.65,.26],[-.68,-.1],[.14,.4],[.45,-.53],[-.52,.48]]){
        if(ok)break;
        p.set(w.x,w.y+h*w.hh,w.z).addScaledVector(side,a*Math.max(w.hw,w.hd));
        let clear=true;
        for(const dir of [-1,1]){
          ray.set(p.clone().addScaledVector(n,dir>0?-.46:.62),n.clone().multiplyScalar(dir));ray.far=1.08;
          obstruction=ray.intersectObject(b.group,true).find(q=>q.object.visible&&!q.object.material.transparent);
          if(obstruction){clear=false;break;}
        }
        if(clear)ok++;
      }
      seen++;
      if(!ok){
        if(process.env.V && blocked<3)G.print(style, i,[w.x-b.ox,w.y,w.z-b.oz],obstruction.object.name,obstruction.object.material.color?.getHexString(),obstruction.distance);
        blocked++;
      }
    }
    C.scene.remove(root);
  }
  G.print(JSON.stringify({style,seen,blocked}));
  total+=seen;sealed+=blocked;
}
assert(total>0);
assert.equal(sealed,0);
