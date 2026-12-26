/* The terrace houses and towers use the shell's own openings. Everything here
   is measured in face coordinates. The same plans work on all four frontages,
   including the house lot's narrow side yard alongside a garage. */
(function(C){
  "use strict";
  if(!C)return;

  function plan(kind,x,z,side){
    const tower=kind==="tower",front=tower?26:23,depth=tower?23:17;
    const opts={facade:"office",dress:{style:tower?"terracetower":"terracevilla"},
      house:!tower,stairs:tower,glassKind:tower?"reflective":"clear"};
    const w=side<2?front:depth,d=side<2?depth:front;
    if(!tower)opts.backDoor=C.cityHouse?.backDoor?.(w,d,2,side,x,z,null,{cx:x,cz:z,wealth:1});
    return {w,d,color:tower?0x648394:0xeee9df,opts};
  }

  // Free-standing planters on the owner's approach. Keep the walk and the
  // whole swing of the front door clear. The solid plinth goes with the shell.
  function dress(b,kind){
    if(!b?.lbox||!b.localDoor)return;
    const D=b.localDoor,tower=kind==="tower",stone=tower?0x434c52:0xaca69d;
    for(const s of [-1,1]){
      const plant=(t,y,o,w,h,d,c,solid)=>b.lbox(D.x+s*t*D.nz-o*D.nx,y,D.z-s*t*D.nx-o*D.nz,
        D.nx?d:w,h,D.nx?w:d,c,{solid,cast:!!solid});
      const t=tower?5:4.6;
      plant(t,.34,1.55,2.5,.78,.83,stone,true);
      plant(t,.75,1.55,2.35,.06,.7,0x42352d);
      for(let k=-1;k<=1;k++){
        const h=k===0?.85:.55;
        plant(t+.75*k,.78+h/2,1.55,.72,h,.66,k===0?0x3b5844:0x526d49);
      }
    }
  }

  // A double garage still fits beside the house. The rear garden is kept
  // for the pool and the yard's furniture. Ordinary parcels use town defaults.
  function lot(l){
    if(!l.grand||!l.door)return null;
    const w=l.door.nx?l.d:l.w,d=l.door.nx?l.w:l.d;
    if(w<24||d<22)return null;
    return {w:Math.min(23,w-7.5),d:Math.min(17,d*.53)};
  }
  C.cityEstate={plan,dress,lot};
  if(!C.registerFacade||!C.HOUSE_PARTS)return;

  function entrance(H,metal,wood){
    const f=H.df;
    if(H.noDoor||H.driveIn)return;
    H.doorColour(wood);
    const y=H.FH-.4;
    H.fb(f,-2.65,2.65,y,y+.15,.04,2.35,metal);
    H.fb(f,-2.57,2.57,y-.07,y,.1,2.27,wood);
    for(const s of [-1,1]){
      const u=s*(H.doorW/2+.23);
      H.fb(f,u-.15,u+.15,.03,y,.05,.28,wood);
      H.lamp(f,s*1.44,y-.11,1.72,.075,0xffe4ba);
    }
    H.fb(f,-1.8,1.8,-.12,.14,0,1.95,0xbeb9ad);
    H.platF(f,-1.8,1.8,0,1.95,.14);
  }

  // A two-storey loggia. An offset band of cedar shutters lives beside
  // the end bay, leaving the shell's glass clear. The lower canopy is the
  // deck above, a real landing if someone climbs through a broken pane.
  C.registerFacade("terracevilla",{
    label:"Terrace Villa",maxStoreys:3,structure:"glassbox",window:"curtain",crownsRoof:true,ownDoor:true,
    build(ctx,F){
      const H=C.HOUSE_PARTS.begin(ctx,F),roof=H.rTop+H.PP+.16,metal=0x263237;
      const stone=H.pick(0xaf01,[0xeae5db,0xd5d4d0,0xbfb3a6]),wood=H.pick(0xaf02,[0x925a39,0xaa7754,0x795844]);
      F.windowFrame(ctx,metal);
      H.publish({body:stone,trim:wood,roof:metal,flat:true});
      for(const f of H.faces){
        const front=f===H.df,rear=f.s===(H.doorSide^1),wide=front||rear,L=f.span/2;
        const margin=wide?1.42:1;
        for(let k=0;k<H.ST;k++){
          const base=k*H.FH;
          const holes=H.row(f,k,{per:wide?4.5:3.2,odd:front,w:wide?4:1.5,sill:.6,head:H.FH-.5,margin});
          if(front&&!k&&H.doorHole())holes.push(H.doorHole());
          H.skin(f,k?base:-.2,base+H.FH,holes,k&&!wide?wood:stone,.07);
          if(wide) {
            // Projecting stone jambs articulate the glass frontage. Keep the
            // centre of each bay free and the door swing clear below.
            for(const s of [-1,1]){
              const t=s*(L-.58);
              H.fb(f,t-.24,t+.24,base,base+H.FH-.18,.07,.3,wood);
              H.fb(f,t-.09,t+.09,base+.08,base+H.FH-.25,.3,.34,metal);
            }
            if(!k)for(const h of holes)if(!h.door)
              H.fb(f,h.t0-.03,h.t1+.03,h.y1+.03,h.y1+.11,.07,.24,metal);
          }
          if(!wide||!k)continue;
          const dir=H.sign(0xaf11+f.s),a=-L+.25,b=L-.25,edge=dir*(L-.88);
          H.fb(f,a,b,base-.18,base+.02,.07,1.65,stone);
          H.platF(f,a,b,.07,1.65,base+.02);
          H.fb(f,a,b,base+.91,base+.98,1.52,1.6,metal);
          H.solidF(f,a,b,base,base+.98,1.52,1.6);
          // Return each guard rail to the house, over the same solid edge.
          for(const t of [a+.06,b-.06]){
            H.fb(f,t-.035,t+.035,base+.91,base+.98,.07,1.52,metal);
            H.fb(f,t-.025,t+.025,base+.02,base+.91,.38,.44,metal);
            H.solidF(f,t-.035,t+.035,base,base+.98,.07,1.52);
          }
          for(let i=0,n=Math.ceil((b-a)/1.65);i<=n;i++){
            const t=a+.06+(b-a-.12)*i/n;
            H.fb(f,t-.025,t+.025,base+.02,base+.91,1.53,1.59,metal);
          }
          for(let i=-2;i<=2;i++){
            const t=edge+i*.21;
            H.fb(f,t-.06,t+.06,base+.02,base+H.FH-.18,1.24,1.45,wood);
          }
        }
        H.skin(f,H.rTop,roof,[],metal,.11);
        const ext=f.horiz?.44:0;
        H.fb(f,-L-ext,L+ext,roof,roof+.1,.04,.44,stone);
        if(wide){
          H.fb(f,-L+.25,L-.25,H.rTop-.18,H.rTop,.07,1.65,stone);
          H.fb(f,-L+.21,L-.21,H.rTop,H.rTop+.09,.12,1.68,metal);
        }
      }
      entrance(H,metal,wood);
    }
  });

  // Deep pale slab edges alternate with narrow dark reveals. Full height
  // corner fins continue above the parapet into an open, stepped crown.
  C.registerFacade("terracetower",{
    label:"Terrace Tower",minStoreys:8,structure:"glassbox",window:"ribbon",crownsRoof:true,ownDoor:true,
    build(ctx,F){
      const H=C.HOUSE_PARTS.begin(ctx,F),metal=0x243743,stone=0xdedfd8;
      const bronze=H.pick(0xaf31,[0xb68457,0x819ba0,0x937352]),roof=H.rTop+H.PP+.15;
      F.windowFrame(ctx,metal);
      for(const f of H.faces){
        const L=f.span/2,short=f.span<Math.max(H.W,H.D);
        F.windowStyle(ctx,f.s,0,"lobby");
        if(f===H.df)for(const s of [-1,1])H.fb(f,s<0?-L:1.12,s<0?-1.12:L,.05,.54,0,.15,metal);
        else H.fb(f,-L,L,.05,.54,0,.15,metal);
        for(let k=1;k<=H.ST;k++){
          const y=k*H.FH,deep=k%4===0||k===H.ST||k===1;
          H.fb(f,-L,L,y-.41,y+.45,0,.09,metal);
          H.fb(f,-L,L,y-.2,y+.11,.09,deep?.88:.31,stone);
        }
        const height=roof+(short?2.6:4.2);
        for(const s of [-1,1]){
          const t=s*(L-.42);
          H.fb(f,t-.27,t+.27,-.08,height,0,.53,metal);
          H.fb(f,t-.1,t+.1,.13,height-.12,.53,.65,bronze);
        }
        H.fb(f,-L,L,H.rTop+.45,roof,0,.1,metal);
        H.fb(f,-L+.1,L-.1,height,height+.33,.16,.6,stone);
        for(let i=1;i<8;i++){
          const t=(L-.42)*(i/4-1);
          H.fb(f,t-.055,t+.055,roof,height,.06,.33,bronze);
        }
      }
      entrance(H,metal,bronze);
    }
  });
})(window.CBZ);
