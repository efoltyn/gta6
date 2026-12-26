// Cast through the finished rotunda, including both skins, from the square
// and the gallery. An opaque wall behind the window fails in either direction.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const G=loadGame({device:process.argv.includes('--phone')?'phone':'desktop'}), C=G.CBZ, T=G.THREE;
C.game.mode="city";
const group=new T.Group(), b={group,w:56,d:56,h:16};
const dom=C.civicMonument.dome(b,{R:12.9});
group.updateMatrixWorld(true);
const ray=new T.Raycaster();
let clear=0, walls=0, missing=0, blocked=0;
for(const [level,height] of [[b.h+6.3,5.8],[b.h+13.9,1.2]]) {
  for(let i=0;i<24;i++) for(const dir of [-1,1]) {
    const a=(i+.5)*Math.PI/12, n=new T.Vector3(Math.cos(a),0,Math.sin(a));
    for(const [x,k] of [[-.21,.24],[.19,-.26],[.96,.11]]) {
      const p=n.clone().multiplyScalar(dom.drumR-.3-2.2*dir);
      p.addScaledVector(new T.Vector3(n.z,0,-n.x),x);
      p.y=level+k*height;
      ray.set(p,n.clone().multiplyScalar(dir)); ray.far=4.4;
      const hits=ray.intersectObject(group,true).filter(h=>h.object.visible);
      const wall=hits.find(h=>!h.object.material.transparent || h.object.material.opacity>.45);
      if(x>.9){if(wall)walls++;continue;}
      if(wall)blocked++;
      else if(hits.length)clear++;
      else missing++;
    }
  }
}
G.print(JSON.stringify({clear,missing,blocked,walls}));
assert.equal(clear,192);
assert.equal(walls,96);
