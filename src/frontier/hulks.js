/* The buildings in a drawn town that nobody trades from: a slum's emptied tenements, a dock's shut warehouses, the walk-up
   blocks between the places with names, and the shops nobody opened (towns.js [DEAD, front, depth, kind]).

   Eli, Dec 23: "find all these fake buildings. There's a lot of completely fake buildings still in the Frontier game."
   These were the worst of them: sixty boxes of painted brick with a drawn door and one solid collider the size of the whole
   building, and eight shut shops with a plank wall laid over a real door. None could be entered.

   Now each is what it looks like: an ordinary shell from the one builder (cityMakeBuilding) with its own door, raised by the
   streamer as a "town lot" (the far copy a house has, city/metro.js BUILT, stands for it until it is real), and a plain inside
   from the fit-out that is already there:
        warehouse        "storage": rows of racks and cartons, a washroom
        block, tenement  "empty": bare floors on every floor, a stair
        shop             "empty": one floor, a counter's worth of nothing
   They are lots like the crew houses (places.js): the lot is data from the start, the shell is made when one is near and
   freed behind him. Nothing is drawn twice, and nothing stands in a town that one cannot walk into.

     F.derelictPlan(lot, biome)    pure: what a dead lot is { kind, storeys, fh, color, prog, opts }
     F.derelicts(A, town, lay)     every dead lot of the layout as a lot and a streamed job; returns how many             */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  const BRICKS=[0x6a3f31,0x5a3a30,0x74503c,0x54423a,0x5e4a40],WARE=[0x5b3c31,0x6b5a4c,0x4f4642],BLOCK=[0x8a5c4a,0x9a7a62,0x7f6a5c,0x8d8577,0x754a3c,0xa08a70];
  const DESERT=[0x9a8258,0x8d7a5c,0xa08a66],COLD=[0x5a4238,0x64574c,0x4c4a48];
  F.derelictPlan=(l,biome)=>{
    const h=k=>H(l.cx+k*1.7,l.cz-k*2.3,0xc1),kind=l.hulk||"shop",flats={stairs:true,retail:false,storefront:false,dress:{style:"brick"}};
    if(kind==="warehouse")return{kind,storeys:2,fh:4.3,color:WARE[Math.floor(h(2)*3)],prog:"storage",opts:Object.assign({fh:4.3},flats)};
    if(kind==="block")return{kind,storeys:3+Math.floor(h(1)*3),fh:3.2,color:BLOCK[Math.floor(h(2)*6)],prog:"empty",opts:flats};
    if(kind==="tenement")return{kind,storeys:3+(h(1)<.45?1:0),fh:3.2,color:BRICKS[Math.floor(h(2)*5)],prog:"empty",opts:flats};
    const desert=biome==="desert",pal=desert?DESERT:COLD;
    return{kind:"shop",storeys:1,fh:3.2,color:pal[Math.floor(h(3)*3)],prog:"empty",opts:{retail:true,stairs:false,dress:desert?{style:"mainstreet",flavor:"desert"}:{style:"brick"}}};
  };
  F.derelicts=(A,town,lay)=>{
    let n=0;
    for(const l of lay.dead){
      const p=F.derelictPlan(l,lay.def.biome),w=l.w-1,d=l.d-1,dn=l.door.nx,dz=l.door.nz;
      // the lot as a record, like a crew house: what far systems and the far copy read before the shell stands
      const bd={name:{warehouse:"Warehouse",block:"Walk-up block",tenement:"Tenement",shop:"Empty shop"}[p.kind],sign:p.color,w,d,side:l.doorSide,storeys:p.storeys,shop:false,derelict:true,
        door:{x:l.door.x+dn*1.6,z:l.door.z+dz*1.6,nx:dn,nz:dz},
        far:{storeys:p.storeys,color:C.cityGradeHex?C.cityGradeHex(p.color):p.color,facade:"office",masonry:true,isHouse:false,roof:"flat",style:null,fh:p.fh}};
      const lot={cx:l.cx,cz:l.cz,w:l.w,d:l.d,kind:"vacant",district:"frontier"+town.id,town:town.name,grid:false,street:l.street,building:bd};
      l.lot=lot;A.lots.push(lot);n++;
      const raise=()=>{
        const keys=Object.keys(bd).filter(k=>!bd._own||bd._own.includes(k)),b=C.cityMakeBuilding(A.root,l.cx,l.cz,w,d,p.storeys,p.color,l.doorSide,p.opts);
        if(!b)return;
        if(!bd._own)Object.defineProperty(bd,"_own",{value:keys});
        const keep={};for(const k of bd._own)keep[k]=bd[k];
        Object.assign(bd,b,keep);
        C.fitoutDeclareBuilding?.(b,p.prog,{door:b.localDoor});
      };
      const rect={minX:l.cx-l.w/2-6,maxX:l.cx+l.w/2+6,minZ:l.cz-l.d/2-6,maxZ:l.cz+l.d/2+6},name="town lot "+town.name+" derelict "+n;
      if(C.sliceAt)C.sliceAt(rect,raise,{name});else raise();
    }
    return n;
  };
})(window.CBZ);
