// Test the actual three.js steelwork, placements and mounting surfaces in Node.
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const C={CONFIG:{},steps:f=>f,game:{},onUpdate(){},onThird(){},mat:hex=>new THREE.MeshLambertMaterial({color:hex}),lazyCanvasTexture:()=>new THREE.Texture()};
const ctx=vm.createContext({window:{CBZ:C,THREE},CBZ:C,THREE,console,Math});
const source=file=>readFileSync(new URL("../src/city/"+file+".js",import.meta.url),"utf8");
const run=file=>vm.runInContext(source(file),ctx,{filename:file});
const section=(file,start,end)=>{
  const s=source(file),i=s.indexOf(start),j=s.indexOf(end,i);
  assert(i>=0&&j>i,start);
  return s.slice(i,j);
};
run("props");run("streetprops_kit");run("wallads");
const mat=C.mat(0x555555);
const build=vm.runInContext(`(function(city, lots, road){
const BILLBOARDS_ON=true,rng=()=>.1,root=city.root,adBoards=[],nightAds=[],nightLamps=[],
      pickAd=()=>({}),adMatFor=()=>new THREE.MeshBasicMaterial(),regDynAd=()=>{},geo=(id,f)=>f(),
      smat=CBZ.mat,solidCollider=()=>{},farPropAt=()=>false;
${section("props","    const billLegM =", "    // ----- BILLBOARD ROAD-CLEARANCE TEST")}
if(road)billboard(0,0,road.yaw,road.big);
${section("props","    const NO_ROOF_AD_KINDS =", "    //  HOMELESS CAMPS")}
return adBoards;})`,ctx);
let checks=0;
for(const kit of [false,true]) {
  C.streetHW=kit?{hardwareMaterial:()=>mat}:null;
  for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const root=new THREE.Group();
    const b={roofCx:20,roofCz:-10,w:34,d:13,slabW:32,slabD:11,h:19.2,parapetH:1.04,
      door:{nx,nz},roofSlab:{pieces:[{plat:{top:19.2}}],holes:[]}};
    const lots=[{cx:15,cz:-9,building:b}];
    const boards=build({root},lots);
    assert.equal(boards.length,1);
    const assembly=boards[0].mesh.parent;
    if(kit)assert.equal(assembly.children[0].material,mat,"real billboard kit built");
    const bb=new THREE.Box3().setFromObject(assembly);
    assert(Math.abs(bb.min.y-b.h)<1e-5,"both legs sit on deck");
    assert(bb.min.x>=4&&bb.max.x<=36&&bb.min.z>=-15.5&&bb.max.z<=-4.5,"steel stays on roof");
    assert(Math.abs((assembly.position.x-20)*nz-(assembly.position.z+10)*nx)<1e-5);
    b.roofSlab.holes.push({minX:4,maxX:36,minZ:-15.5,maxZ:-4.5});
    assert.equal(build({root},lots).length,0,"cannot span shaft");
    checks++;
  }
  for(const yaw of [0,1.3,3.4])for(const big of [false,true]){
    const root=new THREE.Group(),heightAt=(x,z)=>.18*x-.12*z;
    const board=build({root,street:{heightAt},streetProps:[]},[],{yaw,big})[0];
    root.updateMatrixWorld();
    for(const side of [-1,1]){
      const x=side*(big?8.5:6)*.3*Math.cos(yaw),z=-side*(big?8.5:6)*.3*Math.sin(yaw),y=heightAt(x,z);
      const support=board.mesh.parent.children.some(m=>{
        const bb=new THREE.Box3().setFromObject(m);
        return x>=bb.min.x&&x<=bb.max.x&&z>=bb.min.z&&z<=bb.max.z&&bb.min.y<=y+1e-4&&bb.max.y>=y-1e-4;
      });
      assert(support,"sloped ground connects to post");checks++;
    }
  }
}
// Exercise a failed frame merge. A frame member links each floodlight to its wall.
const root=new THREE.Group(),adBoards=[];
const tall={party:[1],w:20,d:15,h:30,ox:0,oz:0},low={...tall,h:10,oz:15,party:[0]};
const prev=THREE.BufferGeometryUtils;THREE.BufferGeometryUtils={mergeBufferGeometries:()=>null};
C.cityWallAds({root,lots:[{building:tall},{building:low}]},{adBoards,pickAd:()=>({}),adMatFor:()=>mat});
THREE.BufferGeometryUtils=prev;
assert.equal(adBoards.length,1);
const parts=root.children.filter(m=>m.name==="wall-billboard").map(m=>new THREE.Box3().setFromObject(m));
const supported=parts.filter(bb=>bb.min.z<=7.501);
for(const b of supported)for(const other of parts)if(!supported.includes(other)&&b.clone().expandByScalar(.001).intersectsBox(other))supported.push(other);
assert(parts.length>20&&supported.length===parts.length,"wall supports the full frame and lights");
console.log("PASS",checks,"roof and roadside checks,",parts.length,"connected wall components");
// Keep the kit's individual timbers to test the mount through world transforms.
run("airport_kit");
C.airfieldParts={...C.airfieldParts,once:(id,f)=>f(),box:(w,h,d)=>new THREE.BoxGeometry(w,h,d),
  round:(a,b,h,n)=>new THREE.CylinderGeometry(a,b,h,n),
  woodMat:()=>mat,steelMat:()=>mat,corrugatedMat:()=>mat,concreteMat:()=>mat,glassMat:()=>mat,
  addMerged(group,parts,m,{name}){for(const g of parts){const mesh=new THREE.Mesh(g,m);mesh.name=name;group.add(mesh);}}
};
run("outskirts_kit");
const mine=C.outskirts.mineHead({root,x:27,y:3,z:19});
const label=C.makeLabelSprite("SALTLANDS No. 3 MINE");
label.position.copy(mine.sign);label.rotation.y=Math.PI;label.scale.set(4.6,1.1,1);
const plate=new THREE.Box3().setFromObject(label);
assert(mine.group.children.some(m=>m.name==="timber"&&new THREE.Box3().setFromObject(m).intersectsBox(plate)),"mine plate touches frame");
console.log("PASS Saltlands mine sign");
const motel=C.outskirts.motel({root,x:30,y:0,z:100,ry:0,rooms:2});
const signs=vm.runInContext(`(motelRec=>{
const mxr=30,mzr=100,root=new THREE.Group();
${section("biome_desert","      if (motelRec && CBZ.makeLabelSprite)", "      // -- ABANDONED MINING OUTPOST")}
return root.children;})`,ctx)(motel);
assert.equal(signs.length,4);
for(const sign of signs){
  const bounds=new THREE.Box3().setFromObject(sign);
  assert(motel.group.children.some(m=>new THREE.Box3().setFromObject(m).intersectsBox(bounds)), "motel label anchored at "+sign.position.toArray());
}
console.log("PASS Saltlands motel signs");
const town=vm.runInContext(`((kit,door)=>{
 const root=new THREE.Group(),cfg={name:"Harbor"},pal={},squareCell={lot:{door}},
 sx=1,sz=2,sw=20,sd=15,inW=18,inD=13,Y0=.06,ACCENT=0x336655,cmat=CBZ.mat,
 solid=()=>{},mergeAdd=(g,gs,m)=>gs.forEach(geo=>g.add(new THREE.Mesh(geo,m)));
 ${section("towngen","      // the town-name sign:","      square = { x: sx, z: sz, w: sw, d: sd };")}
 return root.children;})`,ctx);
for(const kit of [true,false])for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
 const [a,b,board,...labels]=town(kit,{nx,nz});
 assert.equal(labels.length,2);
 const panel=new THREE.Box3().setFromObject(board);
 for(const piece of [a,b,...labels])assert(panel.intersectsBox(new THREE.Box3().setFromObject(piece)));
}
console.log("PASS town signs, 8 orientations and layouts");
// Record individual baked boxes before the shared hardware batch is merged.
const bake=C.kerbBake;
for(const roof of [true,false]){
 const pieces=[],post=roof?2.4:6.5;
 C.kerbBake=()=>{
   const batch=bake(),box=batch.box;
   batch.box=function(w,h,d,color,x,y,z,...rest){
     if(!rest.some(Number))pieces.push({color,bb:new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x,y,z),new THREE.Vector3(w,h,d))});
     return box.call(this,w,h,d,color,x,y,z,...rest);
   };
   return batch;
 };
 C.streetPropKit.billboard({W:9.35,H:3.7,post,roof,gap:roof?.16:.19});
 const tied=pieces.filter(p=>p.color===0x3c4147 && p.bb.min.y>post && p.bb.max.y<post+.2);
 for(const p of tied)for(const other of pieces)if(!tied.includes(other)&&p.bb.clone().expandByScalar(.001).intersectsBox(other.bb))tied.push(other);
 assert.equal(tied.filter(p=>p.color===0x4a4e53).length,2,"both catwalks connected to lower stringers");
}
C.kerbBake=bake;
console.log("PASS roof and roadside catwalks");
