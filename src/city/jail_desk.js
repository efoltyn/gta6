// Precinct 13's long-stay holding wing. The adjoining two short-stay
// cells in games/police.js are occupied by the booking and witness scenes.
(function(C,T){
  "use strict";
  if(!C||!T||C.FRONTIER)return;
  let site=null,hooked=false;
  C.jailDesk=()=>site&&site.arena===C.city?.arena?site:null;

  // Repair between visits. Never rebuild a wall on top of the player or
  // cut off a rescue while someone is still near the precinct.
  C.onUpdate(41.91,dt=>{
    site?.swing(dt);
    if(!site?.breached||C.game.mode!=="city"||C.game.state!=="playing")return;
    const D=C.jailDesk(),p=C.player?.pos;
    if(!D||!p)return;
    if(Math.hypot(p.x-D.wall.x,p.z-D.wall.z)<180)D.away=0;
    else if((D.away+=dt)>=120)D.repair();
  });

  function hook(){
    if(hooked||!C.cityExplosion)return;
    const was=C.cityExplosion;
    function detonation(x,z,o){
      const result=was.apply(this,arguments);
      if(C.game.mode!=="city"||o?.noDamage||o?.airburst)return result;
      const D=C.jailDesk();
      if(!D||D.breached)return result;
      const w=D.wall,y=o?.y??1;
      const reach=Math.min(4,(o?.power||1)*(o?.radius||6)*.34);
      if(Math.abs(x-w.x)>reach+2.2||Math.abs(z-w.z)>reach+.25||y>4.6||y<-1)return result;
      if(Math.hypot(Math.max(0,Math.abs(x-w.x)-2.2),Math.max(0,Math.abs(z-w.z)-.25))<=reach)
        D.open(!!o?.byPlayer);
      return result;
    }
    C.cityExplosion=Object.assign(detonation,was);
    hooked=true;
  }

  C.jailBuildDesk=(A,S)=>{
    if(!A?.root||!S||site?.arena===A)return;
    hook();
    const X=S.x+20,Z=S.z,at=(u,v)=>({x:X+u,z:Z+v});
    const D=site={...at(0,-1),arena:A,cell:at(0,-4.6),out:at(0,-21),breached:false,breach:null,
      wall:{...at(0,-17),nx:0,nz:-1}};
    D.cells=[D.cell,at(-1.65,-4.6),at(1.65,-4.6),at(-1.3,-6.2),at(1.3,-6.2)];
    // (before and after a visit they are back by the bunks; in the corners beside the window nobody at the counter sees them come)
    D.bunks=[at(-1.55,-9.4),at(1.55,-9.4),at(-1.55,-12.4),at(1.55,-12.4),at(0,-14.4)];
    D.nooks=[at(2.72,-4.1),at(-2.85,-3.85)];
    // the steel door beside the window, for who is let go: D.gate.want opens it, into the cell
    D.gate={...at(2.71,-3),nx:0,nz:1,k:0,want:0,in:at(2.55,-4.6),out:at(2.5,-1.3)};
    const root=new T.Group();
    root.name="Precinct 13 holding and visits";
    root.userData.dynamic=true;
    root.position.set(X,0,Z);
    A.root.add(root);
    const stone=0x979b94,light=0xd3d4ca,dark=0x333e4a,blue=0x24466b,steel=0x69737d,brass=0xeabb56;
    const cols=[],mat=new T.MeshLambertMaterial({vertexColors:true}),color=new T.Color();
    const cube=new T.BoxGeometry(1,1,1).toNonIndexed().attributes.position;
    let P=[],K=[],R=[];      // (R: where each box begins, and its tint)
    function block(x,y,z,w,h,d){
      const c={minX:X+x-w/2,maxX:X+x+w/2,minZ:Z+z-d/2,maxZ:Z+z+d/2,y0:y-h/2,y1:y+h/2,
        noStep:true,noBreach:true,_city:true,_precinct:true,ref:null};
      cols.push(c);return c;
    }
    function box(x,y,z,w,h,d,tint,solid=false,turn=0){
      color.setHex(tint);
      const a=Math.cos(turn),b=Math.sin(turn);R.push(P.length/3,tint);
      for(let i=0;i<cube.count;i++){
        const dx=cube.getX(i)*w,dz=cube.getZ(i)*d;
        P.push(x+dx*a+dz*b,y+cube.getY(i)*h,z+dz*a-dx*b);
        K.push(color.r,color.g,color.b);
      }
      if(solid)return block(x,y,z,w,h,d);
    }
    function finish(name){
      const geo=new T.BufferGeometry();
      geo.setAttribute("position",new T.Float32BufferAttribute(P,3));
      geo.setAttribute("color",new T.Float32BufferAttribute(K,3));
      geo.computeVertexNormals();
      // (no box's face in the plane of another's: city/facade_openings.js)
      const L=[];for(let i=0;i<R.length;i+=2)L.push(geo.attributes.position.array,geo.attributes.normal.array,R[i],i+2<R.length?R[i+2]:P.length/3,R[i+1]);
      C.facadeOpenings?.apart(L,true);P=[];K=[];R=[];
      const m=new T.Mesh(geo,mat);m.name=name;m.receiveShadow=true;m.userData.dynamic=true;root.add(m);
      return m;
    }
    // East of the booking corridor, north of the bondsman's kiosk. The
    // opening is 4.4 m wide. Its lintel and both piers remain after a hit.
    for(const s of [-1,1]){
      box(s*3.32,2,-10,.38,4,14.5,stone,true);
      box(s*2.76,2,-17,1.12,4,.5,stone,true);
      if(s<0){
        box(s*2.85,2,-3,1.32,4,.48,stone,true);
        box(s*2.85,1.08,-2.74,1.32,.24,.06,blue);
      }else{
        box(2.245,2,-3,.11,4,.48,stone,true);
        box(2.715,3.08,-3,.83,1.84,.48,stone,true);
      }
      box(s*2.94,1.08,-17.28,1.1,.24,.06,blue);
      box(s*3.53,1.08,-10,.06,.24,14.4,blue);
      // Steel bunks, bedding and ceiling strips along the side walls.
      for(const v of [-9.4,-12.4]){
        block(s*2.62,.38,v,1,.74,2.26);
        for(const j of [-1,1])for(const h of [-1,1])box(s*2.62+.44*j,.37,v+h*1.04,.08,.72,.08,dark);
        box(s*2.62,.63,v,1,.13,2.22,steel);
        box(s*2.62,.76,v,.94,.13,2.12,light);
        box(s*2.62,.85,v+.84,.74,.11,.32,0xe2e3d8);
        box(s*2.62,.86,v-.34,.96,.06,1.44,blue);
        box(s*1.46,3.87,v,.28,.05,1.5,0xfff3ba);
      }
    }
    box(0,3.55,-17,4.4,.9,.5,stone,true);
    box(0,4.12,-10,7.32,.24,14.98,dark);
    C.platforms.push({minX:X-3.66,maxX:X+3.66,minZ:Z-17.49,maxZ:Z-2.51,top:4.24,_city:true,ref:root});
    C.markPlatformsDirty?.();
    // Two telephones on the visitor's side, a matching set on the inside.
    box(0,.51,-3,4.4,1.02,.48,blue);
    box(0,1.05,-3,4.6,.1,1.14,light);
    box(0,3.44,-3,4.4,1.12,.48,stone);
    block(0,2,-3,4.42,4,.94);
    for(let i=-10;i<=10;i++)box(i*.21,1.98,-3,.042,1.8,.042,dark);
    for(const h of [1.13,2.82])box(0,h,-3,4.4,.07,.12,steel);
    for(const u of [-1.8,1.8])for(const s of [-1,1]){
      box(u,1.4,-3+s*.16,.24,.58,.21,steel);
      box(u,1.4,-3+s*.29,.075,.38,.1,dark);
      for(const h of [1.22,1.58])box(u,h,-3+s*.31,.13,.1,.13,dark);
    }
    box(0,3.36,-2.72,6.26,.84,.12,blue);
    box(0,3.84,-2.46,6.46,.08,.84,brass);
    box(0,.052,-1.8,4.3,.012,.1,brass);
    finish("Visiting counter and cells");
    const card=document.createElement("canvas");card.width=512;card.height=64;
    const cc=card.getContext("2d");
    if(cc){
      cc.fillStyle="#24466b";cc.fillRect(0,0,512,64);cc.fillStyle="#fff8df";
      cc.font="bold 38px sans-serif";cc.textAlign="center";cc.fillText("13   /   INMATE VISITS",256,46,490);
      const tex=new T.CanvasTexture(card);
      const label=new T.Mesh(new T.PlaneGeometry(6,.75),new T.MeshBasicMaterial({map:tex}));
      label.position.set(0,3.36,-2.65);root.add(label);
    }
    box(-.4,1.06,0,.8,2.1,.07,steel);
    box(-.4,1.08,0,.8,.24,.085,blue);
    box(-.4,1.62,0,.34,.3,.08,dark);
    for(const v of [-1,1])box(-.69,1.04,v*.06,.05,.2,.05,dark);
    const leaf=finish("Cell door"),shut=block(2.715,1.06,-3,.83,2.12,.2);
    leaf.position.set(3.115,0,-3);leaf.castShadow=true;
    D.swing=dt=>{
      const G=D.gate,p=C.player?.pos;
      // (not on him, nor behind him)
      const u=p?p.x-X:99,v=p?p.z-Z:99,held=Math.abs(u)<3.3&&v<-2&&v>-17.2;
      const to=G.want||G.k>0&&held?1:0;
      if(to===G.k)return;
      G.k=to?Math.min(1,G.k+dt/.9):Math.max(0,G.k-dt/1.1);
      leaf.rotation.y=-1.5*G.k*G.k*(3-2*G.k);
      shut.y0=G.k>.1?1e9:0;shut.y1=G.k>.1?1e9+1:2.12;
    };
    // Separate the breakable panel before batching. One collider covers
    // the exact same span as the removable masonry.
    const col=box(0,1.55,-17,4.4,3.1,.5,stone,true);
    for(let i=-1;i<=1;i++){
      box(i*1.42,1.86,-17.264,1.02,.76,.05,dark);
      for(let j=-2;j<=2;j++)box(i*1.42+j*.18,1.86,-17.31,.048,.78,.06,steel);
    }
    box(0,1.08,-17.28,4.4,.24,.06,blue);
    const panel=finish("Holding wing rear panel");
    C.colliderAddMany(cols);
    root.updateMatrixWorld(true);
    let rubble;
    D.open=by=>{
      if(D.breached)return;
      D.breached=true;D.breach=D.wall;D.away=0;
      panel.visible=false;C.colliderRemove(col);
      if(!rubble){
        for(const s of [-1,1])for(let i=0;i<12;i++){
          const u=s*(1.58+(i*7%11)*.073),v=-17+(i*3%13-6)*.21,h=.08+(i%4)*.065;
          box(u,h/2+.04,v,.31+(i%3)*.1,h,.4,i%2?stone:steel,false,i*1.7);
        }
        rubble=finish("Broken concrete");rubble.updateMatrixWorld(true);
      }
      rubble.visible=true;
      if(by)C.cityCrime?.(900,{x:D.wall.x,z:D.wall.z,type:"bombing",instant:true});
      C.cityAlarm?.(D.wall.x,D.wall.z,140,1);
      C.onJailBreach?.(D,by);
    };
    D.repair=()=>{
      if(!D.breached)return;
      D.breached=false;D.breach=null;panel.visible=true;rubble.visible=false;C.colliderAdd(col);
    };
  };
})(window.CBZ,window.THREE);
