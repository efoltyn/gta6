/* THE GROUND OF THE HOUSES WITH NO NAME (goldhouse.js), one in every country: kept level and bare from the first, and a track to it.
   It has no name here either: whatever lists what is on the land finds a plot and nothing to write on it.

     F.goldhouse.sites[i]  { i, x, z, ux, uz, at(s, d), gate, rx, rz }   s into the house from its door, d across; rx, rz: where the
                           track leaves the road         F.goldhouse.lane(site) the track, point by point
   LOAD: after places.js, before the ground is made                                                                              */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved||!F.places)return;
  // where, and the way into the house (one step), and where its track meets the road. Found on the whole plan: clear of every lot, road and field
  const PLOT=[[536,-478,0,1,538,-700],[2260,-1222,-1,0,2400,-1224],[-556,-3326,0,-1,-545,-2900],[-2850,-960,0,-1,-2849,-700],[-230,1502,-1,0,0,1490],[4732,1746,0,-1,4777,1801],[-2844,-3020,-1,0,-2400,-3099],[2868,2170,0,1,2951,1950],[2728,-2472,1,0,2400,-2478],[1200,-3640,0,-1,1150,-3440],[2240,1198,-1,0,2400,1194],[854,2100,0,1,848,1900],[-2790,1392,-1,0,-2400,1387],[-1966,350,0,-1,-1977,600],[676,418,0,-1,682,654],[-1430,-3298,0,-1,-1437,-2900],[5574,-836,-1,0,5604,-814]];
  const FRONT=5,HALF=34,G=F.goldhouse={live:null,sites:F.places.map((p,i)=>{const q=PLOT[i];if(!q)return null;const [x,z,ux,uz,rx,rz]=q,vx=-uz,vz=ux,at=(s,d)=>({x:x+ux*(s-FRONT)+vx*d,z:z+uz*(s-FRONT)+vz*d});return{i,x,z,ux,uz,vx,vz,rx,rz,at,gate:at(-24,0),far:hypot(rx-x,rz-z)};})};
  function hypot(a,b,c){return Math.hypot(a,b,c||0);}
  for(const s of G.sites)if(s)F.reserved.push({id:"plot-"+s.i,kind:"plot",name:"",x:s.x,z:s.z,r:HALF*1.42,hx:HALF,hz:HALF,flat:1});
  // no tree on the track, nor under its bends: a cut that changes nothing about the ground (world.js elevation: k 0)
  const LANES=new Map(),CELL=16;for(const s of G.sites)if(s){const g=s.gate,L=hypot(s.rx-g.x,s.rz-g.z),n=Math.ceil(L/8);for(let k=0;k<=n;k++){const t=k/n,q=bend(s,t),c=Math.floor(q.x/CELL),r=Math.floor(q.z/CELL);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const K=(c+a)*4096+r+b,l=LANES.get(K);if(l)l.push(q);else LANES.set(K,[q]);}}}
  function bend(s,t){const g=s.gate,L=hypot(s.rx-g.x,s.rz-g.z)||1,nx=-(s.rz-g.z)/L,nz=(s.rx-g.x)/L,o=Math.sin(t*Math.PI)*Math.sin(t*Math.PI*1.6+s.i)*Math.min(16,L*.07);return{x:g.x+(s.rx-g.x)*t+nx*o,z:g.z+(s.rz-g.z)*t+nz*o};}
  (F.cuts||(F.cuts=[])).push((x,z)=>{const l=LANES.get(Math.floor(x/CELL)*4096+Math.floor(z/CELL));if(l)for(const q of l)if(hypot(q.x-x,q.z-z)<7)return{y:0,k:0};return null;});
  G.lane=s=>{const n=Math.max(2,Math.ceil(s.far/45)),o=[s.at(0,0),s.at(-14,0),s.gate];for(let k=1;k<=n;k++)o.push(bend(s,k/n));return o;};
})(window.CBZ);
