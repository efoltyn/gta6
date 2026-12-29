// Exercise the real floor plans, without starting a renderer or building a city.
// node tools/room-circulation-check.mjs [--frontier] [--desktop]
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--desktop") ? "desktop" : "phone";
const { CBZ: C, print } = loadGame({ frontier, device });
const counts = Object.create(null), defects = Object.create(null), first = {};
const inc = key => counts[key] = (counts[key] || 0) + 1;
const fail = (key, context) => { defects[key] = (defects[key] || 0) + 1; first[key] ??= context; };
const noop = () => {};
function builder(b, k) {
  const y0 = k * 3.2;
  return { b, k, y0, fy: y0 + .02, ceil: y0 + 3, FH: 3.2, ox: 0, oz: 0, site: { key: "check" },
    box: noop, wall: noop, plane: noop, lamp: noop, skin: noop, fixture: noop, light: noop, person: noop, loot: noop,
    bucket: () => ({ pos: [], nor: [], col: [], uv: [], idx: [] }), later: [], rooms: [], shadow: noop, lift: noop, flat: noop,
    solid: noop, tv: noop, furn: noop, clear: () => true, holes: () => [], windows: () => [], h: C.hash01 };
}
const bounds = (name, x, z, w, d, yaw = 0) => {
  const [dx,dz] = Math.abs(Math.sin(yaw)) > .5 ? [d/2,w/2] : [w/2,d/2];
  return { name, x0:x-dx, x1:x+dx, z0:z-dz, z1:z+dz };
};
const overlap = (a,b) => a.x1 > b.x0+.01 && a.x0 < b.x1-.01 && a.z1 > b.z0+.01 && a.z0 < b.z1-.01;
function checkRoom(b, u, hotel) {
  const U = {...u, floor:1, n:2, id:'test', hotel};
  const t = U.plan = C.fitoutUnitPlan(U, 43);
  if (!t) return;
  const B = builder(b, 1), items = [], context = [t.kind, t.D, t.W, hotel];
  inc(hotel ? "guest" : t.kind);
  if (!t.bed) fail("missing bed", context);
  else {
    const m = t.bed;
    items.push(bounds("bed",m.x,m.z,m.wide,m.len,m.yaw));
    // (its head: to the bedroom's partition, to the hall's wall in an alcove, else to the party wall)
    if ((t.bedroom ? m.d - t.bedroom.d - .06 : t.nook ? m.d : Math.abs(m.t - t.edgeB)) < m.len/2 + .125 - .001)
      fail("headboard in wall", context);
  }
  if (t.kitchen) {
    const q = t.kitchen, pt = t.F.P((q.d0+q.d1)/2, (q.tEdge+q.tFront)/2);
    items.push(bounds("kitchen",pt.x,pt.z,t.F.wx(q.d1-q.d0,.62),t.F.wz(q.d1-q.d0,.62)));
  }
  B.furn = (name,x,z,yaw,o={}) => {
    const dim = { sofa:[o.len,.85], coffee:[o.len,.55], armchair:[.94,.9], wardrobe:[o.len,.6],
      credenza:[o.len,.46], lamp:[.3,.3], planter:[.34,.34], table:[o.len,.8] }[name];
    if (dim && !(o.atY > B.fy + .1)) items.push(bounds(name,x,z,...dim,yaw));
    inc(name); return {};
  };
  B.box = (x,y,z,w,h,d,col) => {
    if (col===0x2e2a26 && h===.38) items.push(bounds("console",x,z,w,d));
    if (h===.42 && Math.abs(y-B.fy-.29)<.001) items.push(bounds("nightstand",x,z,w,d));
  };
  C.fitoutProps.drawUnit(B, U);
  for (const [i,a] of items.entries()) {
    if(a.x0<U.x0-.02||a.x1>U.x1+.02||a.z0<U.z0-.02||a.z1>U.z1+.02) fail(a.name+" outside",context);
    for (const c of items.slice(0,i)) if (overlap(a,c)) fail(c.name+" + "+a.name, context);
  }
}
for(const w of [10,11,12,13,15,16,18,20,22,24,26,29,34,38]) for(const d of [12,15,18,21,24,28]) {
  const b={w,d,wt:.4,storeys:5,resBlock:true,ox:7,oz:19};
  const p=C.resPlan(b,1,{cap:12});
  for(const u of p?.units||[]) for (const hotel of [false,true]) checkRoom(b,u,hotel);
}
// Rasterize the actual game colliders expanded by a player's radius. Doors
// are removed to simulate opening them. No diagonals through corners.
function walkable(b, cols, y, start) {
  const step=.08, rad=.385;
  const nx=Math.ceil(b.w / step)+2, nz=Math.ceil(b.d / step)+2;
  const field = new Uint8Array(nx*nz);
  const X=x=>Math.round((x+b.w/2)/step), Z=z=>Math.round((z+b.d/2)/step);
  const mark=(x0,z0,x1,z1) => {
    const xa=Math.max(0,X(x0-rad)-1), xb=Math.min(nx-1,X(x1+rad)+1);
    const za=Math.max(0,Z(z0-rad)-1), zb=Math.min(nz-1,Z(z1+rad)+1);
    for(let j=za;j<=zb;j++){
      const z=j*step-b.d/2;
      const dz=Math.max(0,z0-z,z-z1);
      for(let i=xa;i<=xb;i++){
        const x=i*step-b.w/2, dx=Math.max(0,x0-x,x-x1);
        if(dx*dx+dz*dz<rad*rad) field[j*nx+i]=1;
      }
    }
  };
  for(const c of cols) if(!c.door && c.y1>y+.21 && c.y0<y+1.8)
    mark(c.minX-b.ox,c.minZ-b.oz,c.maxX-b.ox,c.maxZ-b.oz);
  for(const c of b.shaftRects || []) mark(c.x0,c.z0,c.x1,c.z1);
  for(const e of [-1,1]) {
    const x=e*(b.w/2-b.wt),z=e*(b.d/2-b.wt);
    mark(x,-b.d/2,x,b.d/2);mark(-b.w/2,z,b.w/2,z);
  }
  const stack=[Z(start.z)*nx+X(start.x)];
  assert.equal(field[stack[0]],0);
  field[stack[0]]=2;
  while(stack.length) {
    const k=stack.pop();
    for(const j of [k+1,k-1,k+nx,k-nx]) if(field[j]===0){field[j]=2;stack.push(j);}
  }
  return (p,r=.15)=>{
    const m=Math.ceil(r/step);
    for(let j=Z(p.z)-m;j<=Z(p.z)+m;j++)
      for(let i=X(p.x)-m;i<=X(p.x)+m;i++)
        if(field[j*nx+i]===2 && (i*step-b.w/2-p.x)**2+(j*step-b.d/2-p.z)**2<r*r) return true;
    return false;
  };
}
const T=globalThis.THREE, root=new T.Group();
C.scene?.add(root);
let seed=0;
for (const [w,d,side] of [[24,18,0],[18,22,1],[14,14,2],[26,26,3],[10,12,0],[12,10,0],[29,27,3],[16,12,0],[29,12,1],[10,23,2],[11,24,3],[23,28,1],[32,32,0],[28,32,2],[18,21,3],[20,20,0],[34,18,2]]) {
  const b=C.cityMakeBuilding(root,120+(seed++)*60,102,w,d,7,0xf0f0f0,side,{});
  const k=4, y=b.floorTops[k];
  const f=C.fitoutDeclare(b,y,"flat",C.interiorFloorRoom(b,k),{floor:k,floors:7});
  const before=C.cityUnitDoors.count(), beds=C.propBeds.length;
  for(let pass=0;pass<2;pass++) {
    const l=C.fitoutBuildNow(b,k);
    assert.equal(C.fitoutAudit().stats.errors,0,C.fitoutAudit().stats.lastError);
    assert(l.beds.length>=f.info.units.length);
    assert.equal(l.unitDoors.length,f.info.units.length);
    assert.equal(C.cityUnitDoors.count(),before+l.unitDoors.length);
    const p=f.info.plan;
    const can=walkable(b,l.cols,y,p.F.pt(1.1,p.F.s0));
    for (const d of l.unitDoors) {
      const hinge=d.pivot.getWorldPosition(new T.Vector3());
      assert(Math.abs(hinge.y-y)<1e-4);
      assert(Math.abs(Math.hypot(hinge.x-d.x,hinge.z-d.z)-d.w/2)<1e-4);
      assert(l.cols.includes(d.col) && C.colliders.includes(d.col));
      inc("hinges");
    }
    for(const u of f.info.units) {
      const t=u.plan, F=t.F;
      const r2=(v)=>+v.toFixed(2), context=[w,d,side,u.n,t.kind,pass,"D"+r2(t.D),"t"+r2(t.tLo)+".."+r2(t.tHi),t.nook?"alcove "+r2(t.nook.w):"",t.kitchen?"kitchen to "+r2(t.kitchen.d1):""];
      if(!can(F.P(.5,0)))fail("entry",context);
      if(t.bath && !can(F.P(t.bath.doorD,t.bath.tWall)))fail("bath",context);
      if(t.bedroom && !can(F.P(t.bedroom.d,t.bedroom.gapT)))fail("bedroom",context);
      const bed=t.bed;
      if (bed && !can(bed,1.35)) fail("bed",context);
      inc("walks");
    }
    const door=l.unitDoors[0];
    C.cityUnitDoors.setOpen(door,true,"test");
    assert(!C.colliders.includes(door.col));
  }
  C.fitoutForget(b);
  assert.equal(C.cityUnitDoors.count(),before);
  assert.equal(C.propBeds.length,beds);
}
// Exercise the live builder, including the lazy desks and shop extras.
// All geometry must be finite and leave the stair mouth clear.
for (const side of [0, 1, 2, 3]) {
  const b=C.cityMakeBuilding(root,120+(seed++)*60,240,27,26,6,0xf0f0f0,side,{});
  for(const [k,kind] of ["lobby","meeting","deskfarm","breakroom","gym","food"].entries()) {
    const r=C.interiorFloorRoom(b,k), y=b.floorTops[k];
    const door=b.localDoor;
    if(k<4) {
      C.interiorProgram(kind,{...r,y},{b,opts:{door}});
    } else {
      const along=Math.abs(door.nx)>.5;
      const counter={x:door.nx*8,z:door.nz*8,w:along?.8:4,d:along?4:.8};
      C.fitoutDeclare(b,y,"shop",r,{kind,door,counter});
    }
    const rec=C.fitoutBuildNow(b,k);
    const stats=C.fitoutAudit().stats;
    assert.equal(stats.errors,0,stats.lastError);
    assert(rec.meshes.length>0);
    for(const mesh of rec.meshes) assert(Number.isFinite(mesh.geometry.boundingSphere.radius));
    for(const c of rec.cols) {
      if(!Number.isFinite(c.minX+c.maxX+c.minZ+c.maxZ+c.y0+c.y1)) fail("invalid collider",kind);
      if(c.y0<y+1.8 && c.y1>y+.25) {
        const a={x0:c.minX-b.ox,x1:c.maxX-b.ox,z0:c.minZ-b.oz,z1:c.maxZ-b.oz};
        if((b.keepRects||[]).some(q=>overlap(a,q))) fail("stair blocked",[kind,side]);
      }
    }
    if(kind==="gym")assert(rec.pieces>1);
    if(kind==="food")assert(rec.pieces>6);
    if(kind==="breakroom")assert(rec.pieces>3);
    inc("work floors");
  }
  C.fitoutForget(b);
}
print({frontier,device,counts,defects,first});
assert.deepEqual(Object.keys(defects),[]);
