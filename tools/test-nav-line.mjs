// The movement ray must agree with point-by-point standability, including
// changing door permissions and a rebuilt navigation window.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const src = fs.readFileSync(new URL('../src/systems/navgrid.js', import.meta.url), 'utf8')
const referenceSrc = src.replace('if (cellBlocked(ix(x), iz(z))) return true;', 'if (!standable(x, z)) return true;')
assert.notEqual(referenceSrc, src)
function build(s){
 const CBZ={colliders:[],game:{mode:'city',elapsed:1},bodyDoors:{passable:(p,c)=>c.free||p?.key===c.key,near(x,z,r,out){out.length=0;out.push(...CBZ.colliders.filter(c=>c._bd))}}}
 const walls=CBZ.colliders
 for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)if(j||k)walls.push({minX:j*20-5.5,maxX:j*20+5,minZ:k*20-7,maxZ:k*20+7})
 const door={_bd:1,key:3,minX:-2,maxX:2,minZ:-7,maxZ:-6.9}
 walls.push(door)
 new Function('window',s)({CBZ,performance})
 const nav=CBZ.navGrid
 nav.focus(0,0,60,{coarseOver:34})
 return {nav,CBZ,door,walls}
}
const worlds=[referenceSrc, src].map(build)
let seed=12282
const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
const points=Array.from({length:4096},()=>[rnd()*100-50,rnd()*100-50,3+(rnd()*12|0),rnd()<.5])
const rays=Array.from({length:8192},()=>[rnd()*16-8,rnd()*14-7,rnd()*20-10,rnd()*54-27,.75])
const check=({nav,CBZ,walls,door})=>{
 const out=[]
 for(let s=0;s<3;s++){
  door.free=s===1
  if(s){const w=walls[s];w.minX+=2;w.maxX+=2;CBZ.navVoidsVersion=s;CBZ.game.elapsed+=1;nav.focus(0,0,60,{coarseOver:34})}
  for(const [x,z,m,l] of points)out.push(nav.nearestFree(x,z,m,l))
  for(const [x,z,X,Z,t] of rays)out.push(nav.lineBlocked(x,z,X,Z,t))
  for(let i=0;i<60;i++)out.push(nav.plan({x:0,z:1},{x:points[i][0],z:points[i][1]},{actor:{key:i%4}}))
  out.push(nav.version())
 }
 return out
}
const reference=check(worlds[0]);for(const w of worlds.slice(1))assert.deepStrictEqual(check(w),reference)
console.log('exact',reference.length)
