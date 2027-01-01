// Regression for the White House turn. Compare the packed face decision
// with each *world-space* triangle, independent of the renderer's math.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync('src/core/drawpack.js', 'utf8');
let seed = 2309, seen = 0, skipped = 0;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const sub = (a,b) => a.map((x,i)=>x-b[i]);
const dot = (a,b) => a.reduce((d,x,i)=>d+x*b[i],0);
const cross = ([a,b,c],[d,e,f]) => [b*f-c*e,c*d-a*f,a*e-b*d];
for (const LET of [8,16]) {
const {facePackets, facingPackets} = Function('pad', 'LET',
  src.slice(src.indexOf('function facePackets('), src.indexOf('function shapeOf(')) +
  'return {facePackets,facingPackets}')((_,T,n)=>new T(n),LET);
for (const n of [16,17,32,33,47,64,193,493,3000]) {
  // (three corners a triangle, each corner a number; the packing puts the numbers in order, never the corners)
  const k = Math.ceil(n/LET), corner = new Uint32Array(n*3).map((_,i)=>i), f = new Float32Array(n*9);
  for(let i=0; i<n; i++) {
    const t = 2*Math.PI*i/n, r = i%23 === 1 ? 0 : 0.2;
    const point = (j, a, y) => {
      f.set([r*Math.cos(a), y, r*Math.sin(a)],i*9+j*3);
    };
    point(0,t,0); point(1,t,0.4); point(2,t+0.1,0);
  }
  const saved = f.slice();
  const s = {at:31,k,faces:facePackets(corner,f,n)};
  assert.deepEqual(f,saved);
  const original = new Set();
  for (let i=0; i<n; i++) {
    const id = corner[i*3]/3;
    assert.deepEqual([...corner.subarray(i*3,i*3+3)],[id*3,id*3+1,id*3+2]);
    original.add(id);
  }
  assert.equal(original.size,n);
  for(let test=0; test<170; test++){
    const c = Math.cos(test), b = Math.sin(test), x = 0.04+3*random(), y = 0.2+random(), z = 0.05+random();
    const matrix = new Float32Array(48);
    matrix.set([c*x, 0.2, -b*z, 779, 0, y, 0.1, 1, b*x, 0.2, c*z, -737],24);
    if (test<2) for (const j of [24,28,32]) matrix[j] *= -test;
    const eye = test===2 ? [779,1,-737] : [759+40*random(), 7*random(), -757+40*random()];
    const world = o => [24,28,32].map(i=>matrix[i]*f[o]+matrix[i+1]*f[o+1]+matrix[i+2]*f[o+2]+matrix[i+3]);
    const pairs = new Uint16Array(k*2+2);
    const end = facingPackets(s,matrix,24,pairs,2,55,{x:eye[0],y:eye[1],z:eye[2]});
    const kept = new Set();
    for(let j=2; j<end; j+=2) { kept.add(pairs[j]); assert.equal(pairs[j+1],55); }
    if(test<3) assert.equal(kept.size,k);
    for(let i=0; i<n; i++){
      seen++;
      if(kept.has(Math.floor(i/LET)))continue;
      const a=world(corner[i*3]*3), ab=sub(world(corner[i*3+1]*3),a), ac=sub(world(corner[i*3+2]*3),a);
      assert(dot(cross(ab,ac),sub(eye,a))<0, 'a visible triangle was rejected');
      skipped++;
    }
  }
}
}
assert(skipped>seen*0.18);
console.log({tested:seen, backFacing:skipped, visibleRejected:0});

// A sheared box inside the camera frustum must always pass the conservative
// sphere bound, even at the screen edges and when the camera is close.
const intersects = Function(src.slice(src.indexOf('function intersectsView('),src.indexOf('function gatherEach('))+
  'return intersectsView;')();
const eye = {x:779,y:2,z:-737, fx:0,fy:0,fz:-1, rx:1,ry:0,rz:0, ux:0,uy:1,uz:0,
  th:0.28, tv:0.65, sh:Math.hypot(1,0.28), sv:Math.hypot(1,0.65)};
for (let i = 0; i < 10000; i++) {
  const d = random()*200, r = random()*2;
  const corner = [eye.x+(i&1?1:-1)*d*eye.th, eye.y+(i&2?1:-1)*d*eye.tv, eye.z-d];
  const ball = [...corner.map(v=>v+(random()*2-1)*r),r];
  assert(intersects(ball,eye));
}
assert(!intersects([eye.x+15,eye.y,eye.z-20,0.5],eye));
assert(!intersects([eye.x,eye.y,eye.z+20,0.5],eye));
console.log('10,000 frustum boundary cases passed');

// While the worker decompresses a cold mesh the allocation check can run
// on every frame. A check must never reserve, split or leak a range.
const table = {holes:[[17,8]],n:100,rows:1,freeAt:10};
const placement = Function('LT','const LMAX=100, V={frame:11}, LCELL=6, LW=1536;'+
  src.slice(src.indexOf('function letsAt('),src.indexOf('// it lies packed (core/heldpack.js)'))+
  'return {letsAt,roomForShape}')(table);
for(let i=0;i<500;i++) assert(placement.roomForShape(7));
assert.deepEqual(table.holes,[[17,8]]);
assert.equal(placement.letsAt(7,true),17);
assert(!placement.roomForShape(2));
assert.equal(placement.letsAt(1,true),24);
assert(!placement.roomForShape(1));
assert.equal(table.n,100);
console.log('Table saturation and deferred uploads passed');
