// An idle crowd draw batch must release references to the last view.
// Keep the batch itself warm and never retire a shape still in use.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/core/drawpack.js',import.meta.url),'utf8');
function read(name) {
  const start = src.indexOf('  function '+name+'(');
  assert(start > 0);
  return src.slice(start,src.indexOf('\n  }',start)+4);
}
const V = {frame:34}, LT = {sets:new Map(), by:new WeakMap()};
const {lists,shapeOf} = Function('LT','V','S',read('lists')+'\n'+read('shapeOf')+'\nreturn {lists, shapeOf}')(LT,V,{});
const batch = {list:[{},{}],at:33,used:33,g:{instanceCount:1},sig:0,live:{}};
LT.sets.set(1,batch);
lists();
assert.equal(batch.list.length,0);
assert.equal(batch.g.instanceCount,0);
assert.equal(batch.live,undefined);
assert.equal(batch.sig,-1);
assert.equal(LT.sets.get(1),batch);
const position = {version:1}, g = {attributes:{position},index:null};
const shape = {X:null,C:null,U:null,F:null,pv:1,seen:23};
LT.by.set(position,[shape]);
assert.equal(shapeOf(g,{}),shape);
assert.equal(shape.seen,34);
position.version++;
for(let i=0; i<4000; i++) {
  V.frame++;
  assert.equal(shapeOf(g,{}),null);
}
assert.equal(shape.seen,34);
console.log('Idle batch released its meshes in one frame. Changed geometry did not refresh a stale shape across 4000 frames.');
