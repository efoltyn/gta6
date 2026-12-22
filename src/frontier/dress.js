/* What a drawn Frontier town (towns.js) has besides its lots.

     F.townExtras(A, town, lay)   called by places.js with the town: the shops
                                  nobody opened, the one thing only this town has,
                                  power poles and their wires, boardwalks, gravel
                                  in front of the shops, and what is parked there

   All of it is laid from the layout: a pole never stands in a lot, in a doorway
   or in a side street. One streamed parcel, merged by finish.                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,PARKED=F.parked=[],H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  const box=l=>({x0:l.cx-l.w/2,x1:l.cx+l.w/2,z0:l.cz-l.d/2,z1:l.cz+l.d/2});
  // walk a line: a place every `step` metres, with the way it runs there
  function along(line,step,from){
    const out=[];let left=from==null?step/2:from;
    for(let i=0;i+1<line.length;i++){
      const dx=line[i+1][0]-line[i][0],dz=line[i+1][1]-line[i][1],n=Math.hypot(dx,dz)||1;let t=0;
      while(n-t>=left){t+=left;out.push({x:line[i][0]+dx*t/n,z:line[i][1]+dz*t/n,ux:dx/n,uz:dz/n});left=step;}
      left-=n-t;
    }
    return out;
  }
  F.along=along;
  F.townExtras=(A,town,lay)=>{
    const D=lay.def,x0=town.x,z0=town.z,all=lay.lots.concat(lay.dead),R=lay.rect;
    const keep=all.map(box);
    for(const m of F.motels||[])if(m.town===town.id)keep.push({x0:m.x-15,x1:m.x+15,z0:m.z-15,z1:m.z+15});
    for(const m of F.crewLots||[])if(m.town===town.id)keep.push({x0:m.x-12,x1:m.x+12,z0:m.z-(m.nz<0?17:12),z1:m.z+(m.nz>0?17:12)});
    // clear of every lot, the way from every door to its street, and every street
    const clear=(x,z,r,own)=>keep.every(k=>x<k.x0-r||x>k.x1+r||z<k.z0-r||z>k.z1+r)
      &&all.every(l=>{const ax=l.door.x,az=l.door.z,dx=l.laneTarget.x-ax,dz=l.laneTarget.z-az,q=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-ax-dx*q,z-az-dz*q)>1.3+r;})
      &&lay.lanes.every(s=>s.pts.every(p=>Math.hypot(p[0]-x,p[1]-z)>s.half+(s===own?.4:1.6)));

    // ---- the shops nobody opened: the shell, planks across the glass and the door
    lay.dead.forEach((l,k)=>{
      const deep=!!l.door.nz,w=l.w-1,d=l.d-1,side=l.door.nz<0?0:l.door.nz>0?1:l.door.nx<0?2:3;
      const raise=()=>{
        const b=C.cityMakeBuilding(A.root,l.cx,l.cz,w,d,1,[0x9a8258,0x8d7a5c,0xa08a66][k%3],side,{retail:true,stairs:false,dress:{style:"mainstreet",flavor:"desert"}});
        if(!b||!C.outskirts?.Frame)return;
        const L=C.outskirts.mats(),half=(deep?w:d)/2,out=(deep?d:w)/2+.07,K=new C.outskirts.Frame(A.root,l.cx+l.door.nx*out,0,l.cz+l.door.nz*out,Math.atan2(l.door.nx,l.door.nz));
        for(let r=0;r<6;r++)for(const s of [-1,1])K.box((r+k+(s>0?1:0))%3?"plank":"plankB",s*half*.48,.42+r*.44,.02+.02*(r%2),half*.98,.26,.035,0,0,.035*((r*7+k*3+(s>0?2:0))%5-2));
        K.solid(-half,half,-.05,.1,0,3);
        K.finish({plank:L.paint(0x6d6047),plankB:L.paint(0x594d3a)},{});
      };
      if(C.sliceAt)C.sliceAt({minX:l.cx-12,maxX:l.cx+12,minZ:l.cz-12,maxZ:l.cz+12},raise,{name:"dead shop "+town.name+" "+k});else raise();
    });

    // ---- what is only here
    if(D.mine)C.outskirts?.mineHead?.({root:A.root,x:x0+D.mine.x,y:0,z:z0+D.mine.z,ry:D.mine.ry||0});
    if(D.tower)C.townKit?.waterTower?.({root:A.root,x:x0+D.tower.x,z:z0+D.tower.z,nx:0,nz:-1,w:16,d:16,name:town.name});

    // ---- the street's own things, one parcel
    const lines=lay.lanes.map(s=>({pts:s.pts,half:s.half,s,main:s.main}));
    if(D.road)lines.push({pts:[[R.minX-30,z0],[R.maxX+30,z0]],half:14.4,main:true,road:true});
    for(const q of D.park||[])PARKED.push({x:x0+q[0],z:z0+q[1],face:q[2],model:q[3],A,car:null});
    const raise=()=>{
      const O=C.outskirts;if(!O?.Frame||!C.airfieldParts)return;
      const L=O.mats(),K=new O.Frame(A.root,x0,0,z0,0),X=x=>x-x0,Z=z=>z-z0;
      // poles down one side of the main road, three wires, a transformer now and then
      for(const ln of lines){
        if(!ln.main)continue;
        const sg=D.poles||1;let last=null;
        along(ln.pts,38,6).forEach((p,i)=>{
          let at=null;
          for(const [slide,o] of [[0,1.5],[3,1.5],[-3,1.5],[6,1.5],[-6,1.5],[0,2.6]]){const x=p.x+p.ux*slide+p.uz*sg*(ln.half+o),z=p.z+p.uz*slide-p.ux*sg*(ln.half+o);if(clear(x,z,.35,ln.s)){at={x,z};break;}}
          if(!at)return;                                      // (the wire just spans it)
          const lean=(H(at.x,at.z,0xa11)-.5)*(D.dying?.09:.03),TOP=8.6,tx=X(at.x)+lean*TOP,tz=Z(at.z);
          K.rod("pole",X(at.x),0,tz,tx,TOP,tz,.13,8);K.solid(X(at.x)-.16,X(at.x)+.16,tz-.16,tz+.16,0,TOP);
          const a={x:-p.uz,z:p.ux};                            // the cross arm: across the road's run
          K.rod("pole",tx-a.x*1.05,TOP-.5,tz-a.z*1.05,tx+a.x*1.05,TOP-.5,tz+a.z*1.05,.055,6);
          const pins=[-.95,0,.95].map(q=>[tx+a.x*q,TOP-.28,tz+a.z*q]);for(const q of pins)K.cyl("pin",q[0],q[1]-.06,q[2],.045,.05,.16,8);
          if(i%4===1){K.cyl("can",tx+a.x*.42,TOP-1.6,tz+a.z*.42,.27,.27,.85,12);K.cyl("pin",tx+a.x*.42,TOP-1.1,tz+a.z*.42,.05,.05,.16,8);}
          if(last)for(let q=0;q<3;q++){if(D.dying&&q===2&&i%3===1)continue;const s=last[q],e=pins[q],n=5;for(let k=0;k<n;k++){const f=t=>[s[0]+(e[0]-s[0])*t,s[1]+(e[1]-s[1])*t-2.8*t*(1-t),s[2]+(e[2]-s[2])*t],u=f(k/n),v=f((k+1)/n);K.rod("wire",u[0],u[1],u[2],v[0],v[1],v[2],.013,3);}}
          last=pins;
        });
      }
      // a boardwalk in front of every shop on the main street, or gravel in front of a road's
      for(const l of all){
        const shop=!l.pick||l.pick.lotKind!=="home";if(!shop||(l.pick&&l.pick.shopKind==="gas"))continue;
        const nx=l.door.nx,nz=l.door.nz,run=nx?l.d:l.w,ex=X(l.door.x),ez=Z(l.door.z),put=(k,o,y,w,h,d)=>K.box(k,ex+nx*o,y,ez+nz*o,nx?d:w,h,nx?w:d);
        if(D.boards){
          const deep=Math.min(2.3,l.laneGap+.5),o=deep/2-.7,hr=run/2-.65;put("joist",o,.07,run-1.3,.13,deep);
          for(let q=0;q<Math.round((run-1.2)/.32);q++){const c=-run/2+.76+q*.32;K.box(q%3?"plank":"plankB",ex+nx*o+(nx?0:c),.148,ez+nz*o+(nx?c:0),nx?deep+.06:.29,.026,nx?.29:deep+.06);}
          const cx=ex+nx*o,cz=ez+nz*o;K.plat(cx-(nx?deep/2:hr),cx+(nx?deep/2:hr),cz-(nx?hr:deep/2),cz+(nx?hr:deep/2),.16);
        }else if(D.road&&l.laneGap<14)put("gravel",(l.laneGap-.6)/2,.012,run+1.5,.02,l.laneGap+.6);
      }
      if(D.stack)smelter(K,D.stack);
      if(D.mine){
        const m=D.mine;
        for(const [x,z,n] of [[-16,-20,4],[17,-24,3]]){for(let j=0;j<n;j++)for(let i=0;i<5-j;i++)K.rod("pole",m.x+x+(i-(4-j)/2)*.42,.2+j*.36,m.z+z-2.6,m.x+x+(i-(4-j)/2)*.42,.2+j*.36,m.z+z+2.6,.2,7);K.solid(m.x+x-1.1,m.x+x+1.1,m.z+z-2.7,m.z+z+2.7,0,1.4);}
      }
      K.finish({pole:L.paint(0x4a3d30),pin:L.paint(0x8f979a),can:L.paint(0x747b7e),wire:L.paint(0x16171a),joist:L.paint(0x3f372d),plank:L.paint(0x71624c),plankB:L.paint(0x5e513f),gravel:L.decal(0x5d5141,-1,-2),
        brick:L.paint(0x7a4030),brickDk:L.paint(0x4d2d24),rust:L.paint(0x6e4430),steel:L.paint(0x4c4744),slag:L.paint(0x2b2927),conc:L.conc(0x7d766b)},{wire:false,gravel:false});
    };
    // the smelter: 42 m of chimney seen from ten kilometres off, the hall it
    // stood beside down to its ribs, and the black heaps it left
    function smelter(K,s){
      K.cyl("brick",s.x,21,s.z,1.9,3.1,42,20);K.cyl("brickDk",s.x,41.6,s.z,2.15,2.05,1.3,20);K.cyl("brickDk",s.x,33,s.z,2.36,2.42,.5,20);K.cyl("brickDk",s.x,1.2,s.z,3.6,3.8,2.4,20);K.solid(s.x-3.2,s.x+3.2,s.z-3.2,s.z+3.2,0,42);
      for(let j=0;j<20;j++)K.box("steel",s.x,2.5+j*1.9,s.z-3.12+j*.055,.5,.05,.12);                 // the ladder up it
      const hx=s.x-1,hz=s.z+27,W=8;K.box("conc",hx,.07,hz,W*2+2,.14,34);
      for(let j=0;j<6;j++){const z=hz-15+j*6,gone=j===2?1:j===4?-1:0;for(const q of [-1,1]){const h=gone===q?2.6+j*.3:7;K.box("steel",hx+q*W,h/2+.1,z,.32,h,.32);K.solid(hx+q*W-.2,hx+q*W+.2,z-.2,z+.2,0,h);if(gone!==q)K.bar("steel",hx+q*W,7,z,hx+q*(gone?W*.35:0),gone?8.9:9.9,z,.26,.26);}}
      for(let j=0;j<5;j++)for(const [x,y] of [[-W,7],[W,7],[-W*.5,8.45],[W*.5,8.45],[0,9.85]])if((j*5+Math.round(x)+20)%4)K.box(j%2?"rust":"steel",hx+x,y,hz-12+j*6,.16,.2,6);
      for(let j=0;j<11;j++){const h=[3.4,3.1,1.2,.8,2.4,3.6,1.6,.6,1.1,2.8,3.2][j];K.box(j%3?"brick":"brickDk",hx-W-.35,h/2,hz-15+j*3,.4,h,3.02);K.solid(hx-W-.6,hx-W-.1,hz-16.5+j*3,hz-13.5+j*3,0,h);}
      K.bar("rust",hx-3,.3,hz-8,hx+5.5,2.2,hz-3,.3,.3);K.bar("steel",hx+1,.25,hz+3,hx-5,.4,hz+9,.26,.26);
      for(const [x,z] of [[4,9],[5.2,9.6],[-5,-11],[2,12.5]]){K.cyl("rust",hx+x,.5,hz+z,.32,.32,.9,12);K.solid(hx+x-.3,hx+x+.3,hz+z-.3,hz+z+.3,0,.95);}
      for(const [x,z,r,h] of [[-34,10,15,6.5],[-26,24,11,4.6],[-42,-2,9,3.4]]){const g=new THREE.SphereGeometry(1,16,6,0,Math.PI*2,0,Math.PI/2);g.scale(r,h,r*.8);g.translate(s.x+x,-.1,s.z+z);K.put("slag",g);K.solid(s.x+x-r*.62,s.x+x+r*.62,s.z+z-r*.5,s.z+z+r*.5,0,h*.62);}
    }
    if(C.sliceAt)C.sliceAt({minX:R.minX-30,maxX:R.maxX+30,minZ:R.minZ-12,maxZ:R.maxZ+12},raise,{name:"street "+town.name});else raise();
  };
  // the trucks and cars standing about: once the city's own kerbs are parked
  let t=0;
  C.onUpdate&&C.onUpdate(41.8,dt=>{
    if(!PARKED.length||C.game.mode!=="city"||(t-=dt)>0)return;t=1.5;
    const p=C.player&&C.player.pos,A=C.city&&C.city.arena;if(!p||!A||A.kerbParked==null||!C.cityAddParkedCar)return;
    for(const q of PARKED)if(!q.car&&q.A===A&&Math.abs(p.x-q.x)+Math.abs(p.z-q.z)<240)q.car=C.cityAddParkedCar(q.x,q.z,q.face,{modelName:q.model})||{};
  });
})(window.CBZ);
