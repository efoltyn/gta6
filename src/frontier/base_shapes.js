/* THE SHAPES OF A TOWN'S BASE: a post, what makes a camp of it, what makes a base with a runway of that.

   Sixteen towns have one (town_bases.js). None is built when somebody comes near and none is thrown away behind him: all
   of them are these three meshes, drawn where they stand. So nothing ever comes into view, and sixteen cost what one does.

   THE FRAME   x along the road, away from the town's houses; z away from the road, 0 at the wall; y up; metres.
   A PART      is a structure one can lose: its corners carry its bit. A base says which of its parts stand and which lie
               in ruins (two numbers an instance), the vertex shader does the rest.
   FINE (d=1)  what is thinner than a hand: rails, wire, window bars, bunks. It is left out past 380 metres, where it is
               less than a point of the screen; d=2 (posts, wheels, boxes) past 1,100. The rest is the same mesh, so nobody
               sees the change.
   LAYERS      ground, then what is painted on it. No two of them share a plane: a layer is drawn a little nearer to the eye
               than the one under it, more the farther off it is (a decal at a fixed height flickers from the air).

     CBZ.baseShapes = { post, camp, field }   each { P, N, K, B, L, near, far, parts: [{ id, name, x, z, r, h, hp }], solids: [[x0, z0, x1, z1, y0, y1, part]] }
     P Float32 corners, N Int8 normals, K Uint8 colour and glow, B Float32 the part's bit, L Uint8 layer; near, far and air: indices */
(function(G){
  "use strict";
  const C=G.CBZ||(G.CBZ={});
  // paint: display colours, taken to light by whoever builds the mesh
  const Q={gravel:0x8f8571,dirt:0x7d6f58,concrete:0x9c9a92,tar:0x46474a,line:0xd9d6c8,amber:0xc9992e,hesco:0xa9956f,wire:0x5f6163,post:0x4d5150,drab:0x5a5f45,drab2:0x4b5039,sand:0xb7a57f,wood:0x7a5f42,board:0x93775a,tin:0x7c8582,tin2:0x68716f,steel:0x6d7377,dark:0x2b2e30,glass:0x26333c,white:0xd7d5cb,red:0xa3382c,net:0x5d6446,bag:0xa7966f,cloth:0x6a6b52,sheet:0xb9b5a4,lamp:0xf0dfae,rust:0x81503a,black:0x1d1f20,
    camo:0x454c33,cover:0x3e472c,tan:0xa8926a,jet:0x7a8a98,jetnose:0x4d5860,jetfin:0x3f4e60,jetgrey:0x747d7f,jetgrey2:0x5f696f,visor:0x7d7048};
  // what a paint is laid on: 1 boards one over the other, 2 folded tin, 3 a basket of wire with stones in it, 4 poured concrete, 5 sacking, 6 sawn wood
  const ON={board:1,sand:1,tin:2,tin2:2,hesco:3,concrete:4,bag:5,cloth:5,net:5,wood:6};
  function Kit(){
    const o={P:[],N:[],K:[],B:[],L:[],near:[],far:[],air:[],parts:[],solids:[]};let part=0,fine=0,glow=0,layer=0,on=0,col=[0,0,0],T=null,seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    const at=(x,y,z)=>T?[T.x+x*T.c+z*T.s,y+T.y,T.z-x*T.s+z*T.c]:[x,y,z],dir=(x,y,z)=>T?[x*T.c+z*T.s,y,-x*T.s+z*T.c]:[x,y,z];
    const K={o,rnd,
      part(id,name,x,z,r,h,hp){part=id;if(name)o.parts.push({id,name,x,z,r,h:h||3,hp:hp||60});return K;},
      fine(on){fine=on===false?0:on||1;return K;},layer(n){layer=n||0;return K;},glow(g){glow=g||0;return K;},
      paint(c,k){const h=typeof c==="number"?c:Q[c];on=ON[c]||0;const v=k||0;col=[h>>16&255,h>>8&255,h&255].map(q=>Math.max(0,Math.min(255,Math.round(q*(1+v)))));return K;},
      turn(x,z,yaw,y){T=x==null?null:{x,z,y:y||0,c:Math.cos(yaw||0),s:Math.sin(yaw||0)};return K;},
      // four corners, seen from outside against the clock; its foot a shade darker where it stands on the ground
      quad(a,b,c,d,n){const i=o.P.length/3;if(!n){const nn=(p,q,r)=>{const u=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],w=[r[0]-p[0],r[1]-p[1],r[2]-p[2]];return[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];};const e=nn(a,b,c),f=nn(a,c,d);n=[e[0]+f[0],e[1]+f[1],e[2]+f[2]];}const l=Math.hypot(...n)||1,m=dir(n[0]/l,n[1]/l,n[2]/l);
        for(const q of [a,b,c,d]){o.P.push(...at(...q));o.N.push(Math.round(m[0]*127),Math.round(m[1]*127),Math.round(m[2]*127),on);const s=layer||glow?1:.8+.2*Math.min(1,Math.max(0,q[1])/1.3);o.K.push(Math.round(col[0]*s),Math.round(col[1]*s),Math.round(col[2]*s),glow);o.B.push(Math.pow(2,part));o.L.push(layer);}
        const t=[i,i+1,i+2,i,i+2,i+3];if(fine!==3){o.near.push(...t);if(fine!==1)o.far.push(...t);}if(!fine||fine===3)o.air.push(...t);return K;},
      box(x0,y0,z0,x1,y1,z1,no){no=no||"";const a=[x0,y0,z0],b=[x1,y0,z0],c=[x1,y0,z1],d=[x0,y0,z1],e=[x0,y1,z0],f=[x1,y1,z0],g=[x1,y1,z1],h=[x0,y1,z1];
        if(!/t/.test(no))K.quad(h,g,f,e);if(!/b/.test(no)&&y0>.03)K.quad(a,b,c,d);if(!/n/.test(no))K.quad(b,a,e,f);if(!/s/.test(no))K.quad(d,c,g,h);if(!/w/.test(no))K.quad(a,d,h,e);if(!/e/.test(no))K.quad(c,b,f,g);return K;},
      flat(x0,z0,x1,z1,y){y=y||0;return K.quad([x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]);},
      // a tube standing (or lying: axis "x" or "z"), n sides, closed
      tube(x,y,z,r0,r1,h,n,axis){const p=(k,r,t)=>{const a=k/n*Math.PI*2,c=Math.cos(a)*r,s=Math.sin(a)*r;return axis==="x"?[x+t,y+c,z+s]:axis==="z"?[x+s,y+c,z+t]:[x+s,y+t,z+c];};
        for(let k=0;k<n;k++)K.quad(p(k,r0,0),p(k+1,r0,0),p(k+1,r1,h),p(k,r1,h));
        const cap=(r,t,up)=>{for(let k=1;k<n-1;k+=2){const q=[p(0,r,t),p(k,r,t),p(k+1,r,t),p(Math.min(n-1,k+2),r,t)];K.quad(...(up?q:q.reverse()));}};if(r1>.01)cap(r1,h,true);if(axis&&r0>.01)cap(r0,0,false);return K;},
      // a pitched roof over x0..x1, its ridge along x
      gable(x0,x1,z0,z1,y,h,over,th){const m=(z0+z1)/2,a=x0-over,b=x1+over,s=h/((z1-z0)/2),lo=y-s*over,t=th||.09,up=v=>[v[0],v[1]+t,v[2]];for(const [z,q] of [[z0-over,1],[z1+over,-1]]){const A=[a,lo,z],B=[b,lo,z],D=[b,y+h,m],E=[a,y+h,m];
          const face=(...v)=>K.quad(...(q>0?v:v.reverse()));face(up(B),up(A),up(E),up(D));face(A,B,D,E);face(B,A,up(A),up(B));face(A,E,up(E),up(A));face(D,B,up(B),up(D));}return K;},
      // an arched hall (hangar, shelter): half a tube along z, wall thickness t
      arch(x,z0,z1,w,h,n,t){const p=(k,g)=>{const a=Math.PI*k/n;return[x-Math.cos(a)*(w/2-g),Math.sin(a)*(h-g)];};for(let k=0;k<n;k++){const [a,b]=p(k,0),[c,d]=p(k+1,0),[e,f]=p(k,t),[g,i]=p(k+1,t);K.quad([a,b,z0],[a,b,z1],[c,d,z1],[c,d,z0]);K.quad([e,f,z1],[e,f,z0],[g,i,z0],[g,i,z1]);K.quad([a,b,z1],[e,f,z1],[g,i,z1],[c,d,z1]);K.quad([c,d,z0],[g,i,z0],[e,f,z0],[a,b,z0]);}return K;},
      solid(x0,z0,x1,z1,y0,y1){const a=at(x0,0,z0),b=at(x1,0,z1);o.solids.push([Math.min(a[0],b[0]),Math.min(a[2],b[2]),Math.max(a[0],b[0]),Math.max(a[2],b[2]),y0+(T?T.y:0),y1+(T?T.y:0),part]);return K;},
    };return K;
  }

  // ---- things that stand in more than one of them --------------------------------------------------------------------------
  // earth baskets in a row along x (or z), three strands of wire on posts over them
  function baskets(K,x0,z0,x1,z1){
    const along=Math.abs(x1-x0)>Math.abs(z1-z0),L=along?x1-x0:z1-z0,n=Math.max(1,Math.round(Math.abs(L)/1.6)),s=L/n,w=.55;
    // (from the air one long wall; from down the road basket by basket)
    K.fine(3).paint("hesco",-.02);if(along)K.box(Math.min(x0,x1),0,z0-w,Math.max(x0,x1),1.45,z0+w);else K.box(x0-w,0,Math.min(z0,z1),x0+w,1.45,Math.max(z0,z1));K.fine(2);
    for(let i=0;i<n;i++){const a=(along?x0:z0)+s*i,b=a+s,g=.03,h=1.42+K.rnd()*.07;K.paint("hesco",K.rnd()*.13-.07);if(along)K.box(Math.min(a,b)+g,0,z0-w,Math.max(a,b)-g,h,z0+w);else K.box(x0-w,0,Math.min(a,b)+g,x0+w,h,Math.max(a,b)-g);}
    const m=Math.max(1,Math.round(Math.abs(L)/4.8));K.fine(2).paint("post");for(let i=0;i<=m;i++){const q=(along?x0:z0)+L/m*i,x=along?q:x0,z=along?z0:q;K.box(x-.035,1.4,z-.035,x+.035,2.5,z+.035);}
    K.fine().paint("wire");for(const y of [1.8,2.1,2.42])if(along)K.box(Math.min(x0,x1),y-.012,z0-.012,Math.max(x0,x1),y+.012,z0+.012);else K.box(x0-.012,y-.012,Math.min(z0,z1),x0+.012,y+.012,Math.max(z0,z1));K.fine(false);
    K.solid(along?Math.min(x0,x1):x0-w,along?z0-w:Math.min(z0,z1),along?Math.max(x0,x1):x0+w,along?z0+w:Math.max(z0,z1),0,1.45);
  }
  /* A HUT ONE CAN WALK INTO: boards or block below, tin above, its door in the long side toward -z, windows with bars.
     inside: "bunks" | "office" */
  function hut(K,x,z,w,d,h,yaw,wall,inside,roof){
    K.turn(x,z,yaw);const t=.14,X=w/2,Z=d/2,dw=.52,dx=-X*.34,r=roof||.9;const win=[];for(let k=X*.18;k<X-1.1;k+=2.5)win.push(k);
    const side=(z0,z1,out)=>{ // the wall with openings: door (only on the front) and windows
      const cut=(out<0?[[dx-dw,dx+dw,0,2.06]]:[]).concat((out<0?win:win.concat(win.map(v=>-v))).map(v=>[v-.52,v+.52,1.0,1.95])).sort((a,b)=>a[0]-b[0]);let a=-X;
      for(const [p,q,y0,y1] of cut){K.paint(wall,-.02);if(p-a>.02)K.box(a,0,z0,p,h,z1);if(y0>.01)K.box(p,0,z0,q,y0,z1);K.box(p,y1,z0,q,h,z1);a=q;}if(X-a>.02)K.box(a,0,z0,X,h,z1);
      // The wall and its collision must agree at eye height. Keep the
      // barred frames open in all three detail levels.
      let start=-X;
      for(const [p,q,lo,hi] of cut){
        if(p>start)K.solid(start,z0,p,z1,0,h);
        if(lo>0)K.solid(p,z0,q,z1,0,lo);
        K.solid(p,z0,q,z1,hi,h);
        start=q;
      }
      if(start<X)K.solid(start,z0,X,z1,0,h);
      for(const [p,q,y0] of cut)if(y0>.01){const o=(z0+z1)/2;K.fine().paint("white",-.12);for(const b of [p,(p+q)/2-.02,q-.04])K.box(b,1.0,o-.05,b+.04,1.95,o+.05);K.box(p,1.45,o-.04,q,1.49,o+.04);K.box(p-.06,.95,z0-.03,q+.06,1.016,z1+.03);K.fine(false);}
    };
    side(-Z,-Z+t,-1);side(Z-t,Z,1);K.paint(wall,.02);for(const s of [-1,1]){const a=s<0?-X:X-t;K.box(a,0,-Z+t,a+t,h,Z-t);K.solid(a,-Z+t,a+t,Z-t,0,h);const g=[[s*X,h,-Z],[s*X,h+r,0],[s*X,h+r,0],[s*X,h,Z]],gi=g.map(q=>[q[0]-s*t,q[1],q[2]]);K.quad(...(s>0?g:g.slice().reverse()));K.quad(...(s>0?gi.slice().reverse():gi));}
    K.paint("tin",-.03).gable(-X,X,-Z,Z,h,r,.34);K.fine().paint("tin2");for(let q=-X;q<=X;q+=1.1)for(const s of [-1,1]){const y0=h-.34*r/Z+.13,y1=h+r+.13;K.quad(...(s<0?[[q+.05,y0,-Z-.34],[q-.05,y0,-Z-.34],[q-.05,y1,0],[q+.05,y1,0]]:[[q-.05,y0,Z+.34],[q+.05,y0,Z+.34],[q+.05,y1,0],[q-.05,y1,0]]));}K.fine(false);
    // the floor, the open door, the lamp over it
    K.paint("board",-.25).layer(3).flat(-X+t,-Z+t,X-t,Z-t).layer(0);K.fine().paint("wood",-.1).box(dx-dw-.05,.04,-Z-1.02,dx-dw,2.02,-Z);K.paint("dark").box(dx-.1,2.2,-Z-.2,dx+.1,2.32,-Z).paint("lamp").glow(255).box(dx-.08,2.14,-Z-.18,dx+.08,2.2,-Z-.02).box(-.5,h-.16,-.04,.5,h-.1,.04).glow(0);
    if(inside==="bunks"){
      for(let k=X-.75,i=0;k>-X+.6&&i<6;k-=1.55,i++)for(const y of [.42,1.42]){K.paint("post").box(k-.42,y-.05,Z-2.15,k+.42,y,Z-.2);K.paint(i%3?"cloth":"drab").box(k-.4,y,Z-1.6,k+.4,y+.13,Z-.22);K.paint("sheet").box(k-.38,y,Z-2.12,k+.38,y+.12,Z-1.6);if(y<1)for(const [a,b] of [[-.42,-2.15],[.38,-2.15],[-.42,-.24],[.38,-.24]])K.paint("post").box(k+a,0,Z+b,k+a+.04,1.75,Z+b+.04);}
      for(let k=X-.7,i=0;k>X*.1&&i<4;k-=.62,i++)K.paint("drab2",i%2*.06).box(k-.28,0,-Z+t+.02,k+.28,.9,-Z+t+.5);
      K.paint("black").tube(-X+1.1,0,.3,.24,.22,.85,8).tube(-X+1.1,.85,.3,.07,.07,h-.3,6);K.paint("wood").box(-X+.4,.68,1.2,-X+1.7,.74,2);for(const [a,b] of [[.45,1.25],[1.6,1.25],[.45,1.92],[1.6,1.92]])K.box(-X+a,0,b,-X+a+.05,.68,b+.05);
    }else{
      K.paint("wood").box(-.2,.72,.2,2.0,.78,1.3);for(const [a,b] of [[-.15,.25],[1.9,.25],[-.15,1.2],[1.9,1.2]])K.box(a,0,b,a+.05,.72,b+.05);K.paint("sheet").box(.1,.78,.4,.75,.785,.85).paint("drab").box(1.1,.78,.5,1.65,1.12,.9).paint("dark").box(1.18,.86,.49,1.42,1.02,.5);
      // The map belongs on the unbroken west wall, clear of the rear sash.
      K.paint("board").box(-X+t,1,-.6,-X+t+.05,2.05,1.6);
      K.paint(0xc9bd98).box(-X+t+.05,1.08,-.5,-X+t+.07,1.98,1.5);
      K.paint("red").box(-X+t+.07,1.4,.3,-X+t+.08,1.46,.36).box(-X+t+.07,1.62,.9,-X+t+.08,1.68,.96);
      K.paint("steel").box(X-t-.55,0,-Z+t+.1,X-t,1.7,-Z+t+1.1);K.paint("dark").box(.7,.42,-.75,1.2,.47,-.25).box(.7,.47,-.75,1.2,.95,-.7);for(const [a,b] of [[.72,-.73],[1.14,-.73],[.72,-.3],[1.14,-.3]])K.box(a,0,b,a+.04,.42,b+.04);
    }
    K.fine(false).turn();
  }
  // a tower on four legs, its cabin open to all sides
  function tower(K,x,z,h){
    K.turn(x,z,0);const a=1.5,b=1.15;K.paint("wood");for(const i of [-1,1])for(const j of [-1,1]){const p=[i*a,0,j*a],q=[i*b,h,j*b],w=.09;for(const [dx,dz,ex,ez] of [[-w,-w,w,-w],[w,-w,w,w],[w,w,-w,w],[-w,w,-w,-w]])K.quad([p[0]+ex,0,p[2]+ez],[p[0]+dx,0,p[2]+dz],[q[0]+dx,h,q[2]+dz],[q[0]+ex,h,q[2]+ez]);K.solid(p[0]-.12,p[2]-.12,p[0]+.12,p[2]+.12,0,h);}
    for(const y of [h*.36,h*.7]){const s=a+(b-a)*y/h;for(const j of [-1,1]){K.box(-s,y-.06,j*s-.05,s,y+.06,j*s+.05).box(j*s-.05,y-.06,-s,j*s+.05,y+.06,s);}}
    K.paint("board").box(-1.5,h,-1.5,1.5,h+.12,1.5);K.paint("drab");for(const s of [-1,1]){K.box(-1.5,h+.12,s*1.46-.05,1.5,h+1.12,s*1.46+.05).box(s*1.46-.05,h+.12,-1.4,s*1.46+.05,h+1.12,1.4);}
    K.paint("post");for(const i of [-1,1])for(const j of [-1,1])K.box(i*1.4-.05,h+1.12,j*1.4-.05,i*1.4+.05,h+2.25,j*1.4+.05);K.paint("tin").turn(x,z,0,h+2.2).gable(-1.6,1.6,-1.6,1.6,.02,.45,.2).turn(x,z,0);
    K.fine().paint("wood",-.1);for(let y=.3;y<h;y+=.33)K.box(a*.9+.02,y,-.26,a*.9+.07,y+.04,.26);for(const s of [-.28,.24])K.box(a*.9+.02,0,s,a*.9+.08,h+.9,s+.05);K.paint("dark").tube(0,h+1.2,-1.55,.05,.05,.3,6).tube(0,h+1.62,-1.78,.17,.2,.28,8,"z").paint("lamp").glow(255).tube(0,h+1.62,-1.81,.16,.16,.02,8,"z").glow(0).fine(false);
    K.solid(-1.5,-1.5,1.5,1.5,h,h+.12).turn();
  }
  // bags of sand in a half ring, open to the back
  function nest(K,x,z,yaw){K.turn(x,z,yaw).fine(2);const n=8;for(let r=0;r<4;r++)for(let i=0;i<n;i++){const a=Math.PI*(i+.5)/n+(r%2?.16:0),R=1.55-r*.03,cx=-Math.cos(a)*R,cz=-Math.sin(a)*R;K.paint("bag",K.rnd()*.14-.07);
      // along the ring (t), out of it (o)
      const t=[Math.sin(a),-Math.cos(a)],o=[-Math.cos(a),-Math.sin(a)],e=.3,w=.17,y0=r*.2,y1=y0+.21,p=(u,v,y)=>[cx+t[0]*u+o[0]*v,y,cz+t[1]*u+o[1]*v],A=p(-e,w,y0),B=p(e,w,y0),D=p(e,-w,y0),E=p(-e,-w,y0),up=q=>[q[0],y1,q[2]],face=(q,m)=>{const u=[q[1][0]-q[0][0],q[1][1]-q[0][1],q[1][2]-q[0][2]],v=[q[2][0]-q[0][0],q[2][1]-q[0][1],q[2][2]-q[0][2]],c=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];K.quad(...(c[0]*m[0]+c[1]*m[1]+c[2]*m[2]>0?q:q.reverse()));};
      face([A,B,up(B),up(A)],[o[0],0,o[1]]);face([E,D,up(D),up(E)],[-o[0],0,-o[1]]);if(r===3)face([up(A),up(B),up(D),up(E)],[0,1,0]);face([B,D,up(D),up(B)],[t[0],0,t[1]]);face([A,E,up(E),up(A)],[-t[0],0,-t[1]]);}
    K.fine().paint("dark").box(-.05,.86,-1.45,.05,.96,.15).box(-.07,.78,-.5,.07,1.0,.05).paint("drab").box(.08,.78,-.4,.3,1.0,-.12).fine(false);K.solid(-1.7,-1.7,1.7,-.9,0,.8).turn();}
  // an old twin gun in its ring of bags; the real one stands in its place when somebody comes (city/flak.js)
  function flak(K,x,z,gap){K.turn(x,z,0).fine(2);for(let h=0;h<3;h++)for(let i=0;i<14;i++){const a=gap+.45+(i+.5)/14*(6.283-.9),b=a+(h%2?.2:0),c=Math.cos(b),s=Math.sin(b),R=2.7,e=.53,w=.17,p=(u,v,y)=>[c*(R+v)-s*u,y,s*(R+v)+c*u],y0=h*.3,y1=y0+.31;K.paint("bag",K.rnd()*.14-.07).quad(p(e,w,y0),p(-e,w,y0),p(-e,w,y1),p(e,w,y1)).quad(p(-e,-w,y0),p(e,-w,y0),p(e,-w,y1),p(-e,-w,y1)).quad(p(e,w,y1),p(-e,w,y1),p(-e,-w,y1),p(e,-w,y1));}
    K.fine(false).paint("drab2").tube(0,0,0,.7,.55,.62,8).paint("drab").box(-.4,.62,-.25,.4,1.42,.25).box(-1.1,.8,.42,-.38,1.7,.46).box(.38,.8,.42,1.1,1.7,.46);K.paint("steel");for(const s of [-.16,.16]){const u=Math.cos(.5),v=Math.sin(.5),q=(t,a,b)=>[s+a,1.18+v*t+u*b,u*t-v*b],r=.045,L=[-.5,2.6];K.quad(q(L[0],r,-r),q(L[0],r,r),q(L[1],r,r),q(L[1],r,-r)).quad(q(L[0],-r,r),q(L[0],-r,-r),q(L[1],-r,-r),q(L[1],-r,r)).quad(q(L[0],r,r),q(L[0],-r,r),q(L[1],-r,r),q(L[1],r,r)).quad(q(L[0],-r,-r),q(L[0],r,-r),q(L[1],r,-r),q(L[1],-r,-r));}K.turn();}
  // cloth in rags on poles, one end lower than the other
  function net(K,x0,z0,x1,z1,h){K.paint("wood");for(const x of [x0,x1])for(const z of [z0,z1])K.box(x-.05,0,z-.05,x+.05,h,z+.05);const n=6,m=5,Y=(i,j)=>h+.05-.55*Math.sin(i/n*3.14)*Math.sin(j/m*3.14)-(i===0||i===n||j===0||j===m?.25*((i+j)%2):0),P=(i,j)=>[x0-.6+(x1-x0+1.2)*i/n,Y(i,j),z0-.6+(z1-z0+1.2)*j/m];for(let i=0;i<n;i++)for(let j=0;j<m;j++){if((i*5+j*3)%11===4)continue;const a=P(i,j),b=P(i+1,j),c=P(i+1,j+1),d=P(i,j+1);K.paint("net",K.rnd()*.3-.15).quad(d,c,b,a).quad(a,b,c,d);}}
  // a tent for eight: canvas, two poles, cots; its way in toward -z
  function tent(K,x,z){K.turn(x,z,0);const W=2.8,D=4,E=1.5,R=2.8,two=(...q)=>{K.quad(...q).quad(...q.map(p=>p.slice()).reverse());};K.paint("cloth");for(const s of [-1,1]){K.paint("cloth",s*.05);two([s*W,0,-D],[s*W,0,D],[s*W,E,D],[s*W,E,-D]);two([s*(W+.25),E-.12,-D-.2],[s*(W+.25),E-.12,D+.2],[0,R,D+.2],[0,R,-D-.2]);two([s*.75,0,-D],[s*W,0,-D],[s*W,E,-D],[s*.75,R-.35,-D]);K.solid(s*W-.08,-D,s*W+.08,D,0,E);K.solid(Math.min(s*.75,s*W),-D-.06,Math.max(s*.75,s*W),-D+.06,0,E);}
    K.paint("cloth",-.08);two([-W,0,D],[W,0,D],[W,E,D],[-W,E,D]);two([-W,E,D],[W,E,D],[0,R,D],[0,R,D]);K.solid(-W,D-.06,W,D+.06,0,E);K.layer(3).paint("board",-.2).flat(-W+.05,-D+.05,W-.05,D-.05).layer(0);K.fine().paint("wood").box(-.04,0,-2.6,.04,R,-2.5).box(-.04,0,2.5,.04,R,2.6);for(const s of [-1,1])for(const q of [-1.9,1.2]){K.paint("drab").box(s*2.05-.36,.4,q-.95,s*2.05+.36,.47,q+.95).paint("sheet").box(s*2.05-.3,.47,q+.6,s*2.05+.3,.56,q+.92).paint("wood").box(s*2.05-.36,0,q-.8,s*2.05+.36,.05,q-.74).box(s*2.05-.3,.05,q-.8,s*2.05-.26,.4,q-.74).box(s*2.05+.26,.05,q+.74,s*2.05+.3,.4,q+.8).paint("drab2").box(s*2.05-.3,0,q-1.4,s*2.05+.3,.35,q-1.02);}K.fine(false).turn();}
  // where they eat: a roof of canvas, two tables, the stove on its trailer
  function kitchen(K,x,z){K.turn(x,z,0).paint("wood");for(const a of [-4,0,4])for(const b of [-2.8,2.8])K.box(a-.05,0,b-.05,a+.05,2.65,b+.05);for(let i=0;i<4;i++){const a=-4.3+i*2.15,b=a+2.15,y=q=>2.7-.16*Math.sin(((q+4.3)/4.3%1)*3.14);K.paint("cloth",i%2*.08);const q=[[a,y(a),3.1],[b,y(b),3.1],[b,y(b),-3.1],[a,y(a),-3.1]];K.quad(...q).quad(...q.slice().reverse());}
    K.fine(2);for(const s of [-2,2]){K.paint("wood").box(s-1.3,.7,-.4,s+1.3,.76,.4);for(const b of [-1,1])K.box(s-1.25,.42,b*.72-.14,s+1.25,.46,b*.72+.14);K.paint("post").box(s-1.05,0,-.7,s-.99,.7,.7).box(s+.99,0,-.7,s+1.05,.7,.7).solid(s-1.3,-.4,s+1.3,.4,0,.76);}
    K.paint("drab").box(-2.6,.5,3.4,.4,1.2,4.5).paint("steel").tube(-1.9,1.2,3.95,.24,.24,.36,8).tube(-1.1,1.2,3.95,.24,.24,.42,8).tube(-.3,1.2,3.95,.24,.24,.3,8);wheels(K.turn(x-1.1,z+3.95,Math.PI/2),.55,.34,[0]);K.turn(x,z,0).solid(-2.6,3.4,.4,4.5,0,1.5);K.paint("drab").tube(1.6,1.1,3.95,.6,.6,2.2,10,"x");K.solid(1.6,3.35,3.8,4.55,0,1.7);K.fine(false).turn();}
  // it feeds the lamps: a box on wheels behind a wall of bags
  function generator(K,x,z){K.turn(x,z,0).paint("drab").box(-1.5,.42,-.62,1.5,1.7,.62).paint("drab2").box(-1.55,1.7,-.68,1.55,1.76,.68).paint("dark").box(-1.4,.7,-.64,-.7,1.4,-.62).box(1.5,.9,-.4,1.53,1.5,.4).tube(-1.1,1.76,-.3,.05,.05,.5,6).paint("red").tube(-2.2,0,.3,.29,.29,.88,8);K.solid(-1.5,-.62,1.5,.62,0,1.76).turn();}
  /* The machines as one sees them from down the road. The real ones take their place close by (town_bases.js REAL), so each is
     drawn to the length, width, height and paint of the one that relieves it: measure city/unitmodels.js before changing one. */
  // a body along z through its sections [z, half width below, half width above, y below, y above, (half width between, its y)]
  function body(K,secs){
    const ring=([z,b,t,y0,y1,m,ym])=>m==null?[[b,y0,z],[t,y1,z],[-t,y1,z],[-b,y0,z]]:[[b,y0,z],[m,ym,z],[t,y1,z],[-t,y1,z],[-m,ym,z],[-b,y0,z]];
    const R=secs.slice().sort((a,b)=>a[0]-b[0]).map(ring),cap=q=>{K.quad(q[0],q[1],q[2],q[3]);if(q[5])K.quad(q[0],q[3],q[4],q[5]);};
    for(let i=1;i<R.length;i++){const a=R[i-1],b=R[i],n=a.length;for(let k=0;k<n;k++){const j=(k+1)%n;K.quad(a[k],a[j],b[j],b[k]);}}
    cap(R[R.length-1]);cap(R[0].slice().reverse());return K;
  }
  // a plate of four corners pushed along v, the same on the other side when `both`
  function plate(K,P,v,both){
    for(const s of both?[1,-1]:[1]){
      const a=P.map(p=>[s*p[0],p[1],p[2]]),b=P.map(p=>[s*(p[0]+v[0]),p[1]+v[1],p[2]+v[2]]),e=(i,j)=>[a[i][0]-a[j][0],a[i][1]-a[j][1],a[i][2]-a[j][2]],u=e(1,0),w=e(2,0);
      const up=((u[1]*w[2]-u[2]*w[1])*s*v[0]+(u[2]*w[0]-u[0]*w[2])*v[1]+(u[0]*w[1]-u[1]*w[0])*v[2])>0,face=q=>K.quad(...(up?q:q.reverse()));
      face(b.slice());face(a.slice().reverse());for(let k=0;k<4;k++){const n=(k+1)%4;face([a[k],a[n],b[n],b[k]]);}
    }
    return K;
  }
  // glass in a cab: a pane in its raked front, one in each side
  function panes(K,w,y0,y1,z0,z1,back,side){
    const n=.02;K.paint("glass").quad([-w,y0,z0+n],[w,y0,z0+n],[w*.94,y1,z1+n],[-w*.94,y1,z1+n]);
    for(const s of [-1,1]){const x=s*(side+.012),q=[[x,y0,z0-.18],[x,y0,back],[x,y1,back],[x,y1,z1-.14]];K.quad(...(s>0?q:q.reverse()));}
  }
  // a cloth on hoops over a bed
  const tilt=(K,w,z0,z1,y0,y1)=>body(K.paint("cover"),[[z0,w,w*.62,y0,y1,w,y0+(y1-y0)*.62],[z1,w,w*.62,y0,y1,w,y0+(y1-y0)*.62]]);
  function gun(K,y,z,l){K.paint("dark").box(-.09,y-.1,z-.35,.09,y+.1,z+.3).box(-.03,y-.03,z+.3,.03,y+.03,z+l);}
  function jet(K,o){
    body(K.paint(o.paint),o.hull);body(K.paint("jetnose"),o.nose);body(K.paint(o.glass||"glass"),o.canopy);
    for(const w of o.wings)plate(K.paint(o.paint),w.at.map(p=>[p[0],w.y,p[1]]),[0,w.t||.11,0],true);
    for(const f of o.fins)plate(K.paint(o.fin),f.at.map(p=>[f.x-.05,p[1],p[0]]),[.1,0,0],f.x>0);
    K.paint("dark");for(const x of o.pipes)K.tube(x,o.pipe[0],o.pipe[1],o.pipe[2]*.86,o.pipe[2],.8,10,"z");
    for(const m of o.mouths)K.box(...m);
    K.fine(2).paint("white").box(-.05,.4,o.legs[0]-.05,.05,o.belly,o.legs[0]+.05);for(const s of [-1,1])K.box(s*o.legs[1]-.06,.4,o.legs[2]-.06,s*o.legs[1]+.06,o.belly+.2,o.legs[2]+.06);
    K.paint("black").tube(-.09,.27,o.legs[0],.27,.27,.18,10,"x");for(const s of [-1,1])K.tube(s*o.legs[1]-.12,.36,o.legs[2],.36,.36,.24,10,"x");K.fine(false);
  }
  const M={
    // m35_truck
    lorry(K){
      K.paint("dark").box(-.45,.72,-3.45,.45,1.05,3.2);body(K.paint("camo"),[[1.75,.8,.72,1.0,1.78],[3.2,.62,.55,1.0,1.68]]);
      for(const s of [-1,1])plate(K,[[.62,1.02,3.4],[1.24,1.02,3.4],[1.24,1.2,2.85],[.62,1.2,2.85]].map(p=>[s*p[0],p[1],p[2]]),[0,.07,0]).box(s>0?.62:-1.24,1.2,1.78,s>0?1.24:-.62,1.27,2.86);
      K.box(-1.24,.72,3.34,1.24,.95,3.46);body(K,[[.45,1.16,1.1,.95,2.55],[1.55,1.16,1.1,.95,2.55],[1.8,1.16,1.1,.95,1.75]]);panes(K,.98,1.82,2.42,1.79,1.62,.62,1.13);
      K.paint("camo").box(-1.22,1.13,-3.42,1.22,1.82,.36);tilt(K,1.2,-3.4,.34,1.82,3.05);K.paint("dark").box(-.5,1.08,3.2,.5,1.62,3.23);K.fine(2);gun(K,2.95,1.2,1.35);K.fine(false);wheels(K,1.02,.46,[2.28,-.94,-2.16]);
    },
    // fmtv: the cab over its wheels, a gap, the bed
    truck(K){
      K.paint("dark").box(-.5,.95,-3.6,.5,1.45,3.2);body(K.paint("camo"),[[1.3,1.24,1.18,1.17,3.12],[3.24,1.24,1.18,1.17,3.12],[3.42,1.24,1.2,1.17,2.1],[3.49,1.24,1.22,1.17,1.7]]);
      K.quad([-1.02,2.2,3.42],[1.02,2.2,3.42],[.98,2.95,3.3],[-.98,2.95,3.3]);panes(K,1.02,2.2,2.95,3.42,3.29,1.75,1.21);K.paint("dark").box(-.85,1.62,3.47,.85,2.02,3.52);
      K.paint("camo").box(-1.3,.98,3.4,1.3,1.3,3.62).box(-1.3,1.5,-3.6,1.3,2.3,.9);tilt(K,1.27,-3.58,.88,2.3,3.42);K.fine(2);gun(K,3.35,2.5,1.5);K.fine(false);wheels(K,1.12,.62,[2.42,-1.06,-2.49]);
    },
    // hmmwv: a low bonnet, the raked glass, the back running down, a turret of plates
    jeep(K){
      K.paint("dark").box(-.7,.42,-2.3,.7,.62,2.3);body(K.paint("camo"),[[-2.42,1.05,1.0,.62,1.5],[-1.4,1.08,1.04,.62,1.5],[.98,1.08,1.04,.62,1.36],[2.36,1.05,.92,.66,1.2]]);
      body(K,[[-2.36,1.02,.9,1.46,1.52],[-1.36,1.04,.88,1.46,2.0],[.76,1.04,.88,1.3,2.0],[.98,1.04,.98,1.3,1.4]]);panes(K,.86,1.44,1.93,.97,.8,-.95,.99);
      body(K.paint("camo"),[[-1.0,.72,.66,2.0,2.72],[.2,.92,.86,2.0,2.72]]);K.paint("dark").box(-.72,.72,2.36,.72,1.12,2.39).box(-1.08,.5,2.4,1.08,.68,2.54);K.fine(2);gun(K,2.36,.2,1.25);K.fine(false);wheels(K,.95,.52,[1.64,-1.62]);
    },
    // technical: a pickup with a gun on its bed
    pickup(K){
      K.paint("dark").box(-.55,.38,-2.6,.55,.55,2.4);body(K.paint("camo"),[[-.36,.9,.88,.45,1.14],[1.1,.9,.86,.45,1.14],[2.45,.88,.78,.48,1.0],[2.6,.84,.76,.52,.9]]);
      body(K,[[-.34,.86,.7,1.12,1.77],[.58,.86,.7,1.12,1.77],[1.12,.86,.8,1.1,1.16]]);panes(K,.7,1.2,1.7,1.09,.66,-.18,.79);
      K.paint("rust",-.25).box(-.9,.47,-2.67,.9,.86,-.4).box(-.9,.86,-2.67,-.82,1.34,-.4).box(.82,.86,-2.67,.9,1.34,-.4).box(-.82,.86,-2.67,.82,1.34,-2.6);
      K.paint("dark").box(-.62,.5,2.6,.62,1.1,2.68).box(-.05,.86,-1.35,.05,2.1,-1.25);K.fine(2).box(-.68,1.34,-.5,-.62,1.92,-.44).box(.62,1.34,-.5,.68,1.92,-.44).box(-.68,1.92,-.5,.68,1.98,-.44);K.paint("rust",-.25).box(-.5,1.95,-1.0,-.14,2.5,-.96).box(.14,1.95,-1.0,.5,2.5,-.96);gun(K,2.2,-1.2,1.15);K.fine(false);wheels(K,.86,.38,[1.74,-1.35]);
    },
    // stryker_apc in its cage of slats
    apc(K){
      body(K.paint("tan"),[[-3.72,.92,1.06,.95,2.0,1.36,1.5],[-3.4,.92,1.1,.9,2.05,1.36,1.5],[2.35,.92,1.1,.9,2.05,1.36,1.5],[3.4,.86,.95,1.1,1.5,1.22,1.4]]);
      K.paint("tan",-.12).box(-1.0,2.05,-3.0,-.1,2.2,-1.4).box(.2,2.05,-2.2,.95,2.18,-1.0);K.paint("tan",.04).box(-.3,2.05,.1,.3,2.5,.7).tube(.5,2.05,-.4,.34,.3,.26,10);K.fine(2);gun(K,2.62,.5,1.35);
      K.paint("tan",-.06);for(const y of [1.32,1.58,1.84,2.08]){for(const s of [-1,1])K.box(s*1.79-.02,y-.035,-3.95,s*1.79+.02,y+.035,2.9);K.box(-1.79,y-.035,-3.98,1.79,y+.035,-3.94).box(-1.45,y-.035,3.86,1.45,y+.035,3.9);for(const s of [-1,1])plate(K,[[1.79,y-.035,2.9],[1.45,y-.035,3.88],[1.45,y+.035,3.88],[1.79,y+.035,2.9]].map(p=>[s*p[0],p[1],p[2]]),[s*.03,0,.01]);}
      for(const s of [-1,1])for(const z of [-3.9,-1.6,.7,2.85])K.box(s*1.77-.03,1.28,z-.03,s*1.77+.03,2.12,z+.03);K.fine(false);wheels(K,1.2,.6,[2.0,.77,-1.2,-2.44]);
    },
    // uh60_black_hawk: cabin, engines on its roof, the boom, the fin leaning back; four blades over it, four at the tail
    heli(K){
      body(K.paint("drab"),[[-3.3,.5,.55,1.05,2.7,.72,1.8],[-1.9,.95,.95,.6,2.35,1.18,1.4],[2.9,.95,.9,.55,2.15,1.18,1.3],[4.3,.75,.62,.62,1.62,.98,1.1],[5.3,.24,.2,.9,1.2,.34,1.05]]);
      body(K,[[2.86,.96,.84,2.1,2.16],[4.25,.86,.66,1.6,1.66]]);K.paint("glass").quad([-.84,1.68,4.26],[.84,1.68,4.26],[.76,2.13,2.98],[-.76,2.13,2.98]);for(const s of [-1,1]){const q=[[s*1.12,1.3,3.7],[s*1.2,1.35,2.5],[s*.99,2.0,2.5],[s*.86,1.72,3.7]];K.quad(...(s>0?q:q.reverse()));}
      body(K.paint("drab",-.06),[[-3.0,.5,.4,2.3,2.75],[-1.2,.8,.62,2.1,3.1],[1.2,.8,.62,2.1,3.1],[2.0,.6,.4,2.1,2.3]]);
      body(K.paint("drab"),[[-9.0,.16,.16,1.65,2.25],[-3.2,.5,.52,1.05,2.7]]);plate(K,[[-.1,1.65,-8.5],[-.1,2.25,-8.2],[-.1,3.85,-9.5],[-.1,3.85,-10.3]],[.2,0,0]);plate(K,[[0,1.95,-8.7],[2.2,1.95,-8.85],[2.2,1.95,-9.45],[0,1.95,-9.6]],[0,.08,0],true);
      K.paint("dark").tube(0,3.05,0,.3,.16,.65,8);for(let i=0;i<4;i++){const a=.4+i*Math.PI/2,c=Math.cos(a),s=Math.sin(a),p=(r,w,y)=>[s*r+c*w,y,c*r-s*w],q=[p(.2,-.24,3.58),p(.2,.24,3.58),p(8.3,.24,3.5),p(8.3,-.24,3.5)];K.quad(...q).quad(...q.slice().reverse());}
      for(const [y,z] of [[1,0],[0,1]])K.box(-.62,3.7-(y?1.6:.1),-9.9-(z?1.6:.1),-.58,3.7+(y?1.6:.1),-9.9+(z?1.6:.1));
      K.fine(2).box(-.07,.3,-7.2,.07,1.5,-7.05);for(const s of [-1,1])K.box(s*1.2-.06,.35,1.95,s*1.2+.06,1.0,2.1);K.fine(false);wheels(K,1.45,.33,[2.0]);K.fine(2).paint("black").tube(-.1,.24,-7.12,.24,.24,.2,8,"x");K.fine(false);
    },
    f16(K){jet(K,{paint:"jet",fin:"jetfin",glass:"visor",belly:1.4,legs:[3.0,.95,-1.0],
      hull:[[-6.7,.5,.5,1.55,2.6,.6,2.1],[-5,.62,.5,1.45,2.75,1.15,2.1],[-1.8,.62,.5,1.4,2.75,1.2,2.1],[2.2,.55,.45,1.25,2.75,.85,2.15],[5.66,.26,.26,1.6,2.3,.36,1.95]],
      nose:[[5.64,.26,.26,1.6,2.3,.36,1.95],[7.5,.03,.03,1.85,1.92,.04,1.88]],canopy:[[2.3,.36,.2,2.6,2.78],[3.8,.38,.2,2.5,3.1],[5.5,.2,.1,2.28,2.36]],
      wings:[{y:2.05,at:[[.6,3.2],[1.3,1.22],[1.3,-3.2],[.6,-3.2]]},{y:2.05,at:[[1.25,1.22],[4.98,-1.62],[4.98,-2.96],[1.25,-3.2]]},{y:2.0,at:[[.6,-4.0],[2.75,-5.63],[2.75,-6.9],[.6,-7.4]]}],
      fins:[{x:0,at:[[-1.8,2.7],[-5.3,4.88],[-7.3,4.88],[-7.0,2.5]]}],pipes:[0],pipe:[2.08,-7.5,.52],mouths:[[-.5,1.22,2.2,.5,1.72,3.3]]});},
    rafale(K){jet(K,{paint:"jetgrey",fin:"jetgrey2",belly:1.4,legs:[3.3,1.35,-1.2],
      hull:[[-6.9,.85,.8,1.45,2.4,1.0,1.95],[-3,.95,.6,1.3,2.8,1.3,2.0],[2.4,.75,.45,1.35,2.8,1.05,2.05],[5.4,.3,.28,1.6,2.35,.42,1.95]],
      nose:[[5.38,.3,.28,1.6,2.35,.42,1.95],[7.65,.03,.03,1.88,1.96,.04,1.92]],canopy:[[2.7,.36,.2,2.7,2.84],[4.2,.38,.2,2.5,3.1],[5.35,.2,.1,2.3,2.4]],
      wings:[{y:1.95,at:[[.9,2.4],[2.2,.85],[2.2,-5.1],[.9,-5.3]]},{y:1.95,at:[[2.15,.85],[5.48,-3.8],[5.48,-4.7],[2.15,-5.1]]},{y:2.35,t:.07,at:[[.7,3.15],[2.2,1.8],[2.2,1.05],[.7,1.05]]}],
      fins:[{x:0,at:[[-2.4,2.7],[-5.4,5.3],[-7.5,5.3],[-7.3,2.3]]}],pipes:[-.5,.5],pipe:[1.93,-7.6,.46],mouths:[[-1.12,1.45,2.2,-.55,2.1,2.75],[.55,1.45,2.2,1.12,2.1,2.75]]});},
    f15(K){jet(K,{paint:"jet",fin:"jetfin",belly:1.7,legs:[5.0,1.3,-1.5],
      hull:[[-7.9,1.5,1.4,1.7,2.75],[-3,1.95,1.8,1.55,3.0],[4.0,1.98,1.8,1.5,2.95],[4.6,1.98,1.8,2.2,2.95]],
      nose:[[3.6,.56,.5,1.7,3.0,.68,2.4],[6.8,.4,.38,1.8,2.7,.52,2.3],[9.7,.03,.03,2.16,2.24,.04,2.2]],canopy:[[3.6,.4,.2,2.8,3.04],[5.1,.42,.22,2.7,3.42],[6.4,.24,.12,2.68,2.8]],
      wings:[{y:2.75,at:[[1.8,2.4],[6.55,-2.1],[6.55,-3.4],[1.8,-4.5]]},{y:2.2,at:[[1.4,-5.4],[4.3,-7.7],[4.3,-9.5],[1.4,-9.5]]}],
      fins:[{x:1.95,at:[[-3.75,2.8],[-6.3,5.62],[-8.7,5.62],[-8.6,2.4]]}],pipes:[-.85,.85],pipe:[2.25,-8.9,.62],mouths:[[-1.9,1.6,4.4,-.72,2.8,4.66],[.72,1.6,4.4,1.9,2.8,4.66]]});},
    // a rocket's lorry: a cab of its own, a long bed on four axles, the cradle and the jacks
    launcher(K){
      K.paint("dark").box(-.55,.72,-4.6,.55,1.1,4.3);K.paint("drab").box(-1.3,1.05,-4.6,1.3,1.25,2.3);
      body(K,[[2.6,1.25,1.16,1.1,2.9],[4.28,1.25,1.16,1.1,2.9],[4.58,1.25,1.2,1.1,2.05],[4.6,1.25,1.22,1.1,1.8]]);panes(K,1.04,2.12,2.76,4.57,4.34,3.1,1.2);K.paint("dark").box(-.7,1.35,4.6,.7,1.75,4.64);K.paint("drab").box(-1.3,.8,4.5,1.3,1.1,4.76);
      K.paint("drab2").box(-1.2,1.25,1.2,1.2,2.2,2.4);for(const s of [-1,1])K.box(s*1.0-.12,1.25,-4.4,s*1.0+.12,1.5,1.2);K.fine(2);for(const z of [-4.3,.9])for(const s of [-1,1])K.box(s*1.36-.09,.05,z-.09,s*1.36+.09,1.2,z+.09).box(s*1.36-.26,0,z-.26,s*1.36+.26,.08,z+.26);K.fine(false);
      wheels(K,1.15,.58,[3.4,1.9,-2.2,-3.6]);
    },
    missile(K){const a=.95,s=Math.sin(a),c=Math.cos(a),y0=1.75,z0=-3.9,at=(r,k,n,t)=>{const q=k/n*6.2832,u=Math.cos(q)*r,v=Math.sin(q)*r;return[v,y0+t*s+u*c,z0+t*c-u*s];},n=10,ring=(r0,r1,t0,t1)=>{for(let k=0;k<n;k++)K.quad(at(r0,k,n,t0),at(r0,k+1,n,t0),at(r1,k+1,n,t1),at(r1,k,n,t1));};K.paint("white",-.08);ring(.44,.44,0,7.2);K.paint("red");ring(.44,.3,7.2,8);ring(.3,.02,8,9);K.paint("dark");ring(.3,.44,-.3,0);K.paint("drab2").box(-.5,1.25,-4.2,.5,1.7,-1.6);},
  };
  function wheels(K,x,r,zs){K.fine(2).paint("black");for(const z of zs)for(const s of [-1,1])K.tube(s>0?x-.18:-x-.18,r,z,r,r,.36,10,"x");K.fine(false);}
  const machine=(K,name,x,z,yaw)=>{K.turn(x,z,yaw);M[name](K);K.turn();};
  const mark=(K,x0,z0,x1,z1,c)=>K.paint(c||"line").layer(4).flat(x0,z0,x1,z1).layer(0);

  // ---- THE POST: 58 by 48 metres ------------------------------------------------------------------------------------------------
  function post(){
    const K=Kit();K.part(0);K.paint("gravel").layer(1).flat(0,0,58,48).paint("dirt",.05).flat(23,-16,33,0).layer(2).paint("dirt").flat(25.4,-16,30.6,34).flat(12,20,48,25).layer(0);
    K.part(1,"the wall",8,0,9,2,150);baskets(K,.05,.6,22.6,.6);K.part(2,"the wall",48,0,9,2,150);baskets(K,33.4,.6,57.95,.6);
    K.part(3,"the wall",0,24,12,2,150);baskets(K,.6,1.17,.6,46.83);K.part(4,"the wall",58,24,12,2,150);baskets(K,57.4,1.17,57.4,46.83);K.part(5,"the wall",29,48,14,2,150);baskets(K,.05,47.4,57.95,47.4);
    // the gate: a booth, a bar across the way in, two blocks to slow down for
    K.part(6,"the gate",22,3,3,3,50);K.turn(21,3.6,0).paint("drab").box(-1.2,0,-1.1,1.2,1.05,1.1).box(-1.2,1.95,-1.1,1.2,2.45,1.1).paint("tin").box(-1.45,2.45,-1.35,1.45,2.56,1.35);K.solid(-1.2,-1.1,1.2,1.1,0,1.05).solid(-1.2,-1.1,1.2,1.1,1.95,2.56);K.paint("post");for(const a of [-1.2,-.03,1.14])for(const b of [-1.1,1.04])K.box(a,1.05,b,a+.06,1.95,b+.06);K.fine(false).turn();
    K.paint("post").box(23.0,0,.3,23.3,1.15,.6);for(let i=0;i<6;i++)K.paint(i%2?"white":"red").box(23.35+i*1.6,1.0,.4,24.95+i*1.6,1.1,.5);for(const [x,z] of [[25,-7],[31,-11]]){K.paint("concrete").box(x-1.2,0,z-.3,x+1.2,.8,z+.3).solid(x-1.2,z-.3,x+1.2,z+.3,0,.8);K.paint("red").box(x-1.21,.3,z-.31,x+1.21,.5,z+.31,"tb");}
    nest(K,36.2,4.6,0);
    K.part(7,"the barracks hut",13,36.5,7,3.4,70);hut(K,13,36.5,14,6,2.5,0,"board","bunks",1.1);
    K.part(8,"the office",44.5,37,6,3.2,70);hut(K,44.5,37,9,5.6,2.5,0,"sand","office",.9);
    K.part(9,"the tower",52.4,6.2,3,10,60);tower(K,52.4,6.2,6.6);
    K.part(10,"the fuel",49.5,20,4,3,35);K.paint("post");for(const x of [47.6,51.4])for(const z of [17.2,19.8])K.box(x-.08,0,z-.08,x+.08,1.5,z+.08);K.paint("rust").tube(47.2,2.2,18.5,.85,.85,4.6,12,"x");K.paint("drab").box(47.4,0,21.4,50.4,1.5,23).paint("dark").box(47.5,.4,21.37,48.6,1.2,21.41).tube(50,1.5,22.2,.08,.08,.7,6);K.solid(47.2,17.6,51.8,19.4,0,3).solid(47.4,21.4,50.4,23,0,1.5);
    K.part(11,"the stores",8,16.5,5,3,45);K.paint("post");for(const x of [4.2,11.8])for(const z of [13,20])K.box(x-.06,0,z-.06,x+.06,2.7,z+.06);for(let i=0;i<4;i++)for(let j=0;j<4;j++){const X=q=>3.6+q*2.2,Z=q=>12.4+q*2.05,Y=(a,b)=>2.75-.42*Math.sin(a/4*3.14)*Math.sin(b/4*3.14);const a=[X(i),Y(i,j),Z(j)],b=[X(i+1),Y(i+1,j),Z(j)],c=[X(i+1),Y(i+1,j+1),Z(j+1)],d=[X(i),Y(i,j+1),Z(j+1)];K.paint("net",K.rnd()*.2-.1).quad(d,c,b,a).quad(a,b,c,d);}
    K.fine(2);for(let i=0;i<9;i++){const x=5.2+(i%3)*1.9,z=14.2+Math.floor(i/3)*1.9,n=1+Math.floor(K.rnd()*2.4);for(let k=0;k<n;k++){K.paint(k%2?"wood":"drab",K.rnd()*.12-.06).box(x-.6,k*.5,z-.38,x+.6,k*.5+.47,z+.38);}K.solid(x-.6,z-.38,x+.6,z+.38,0,n*.5);}K.fine(false);
    K.part(12,"the flag",29,40,2,2,40);K.paint("concrete").box(27.9,0,38.9,30.1,.3,41.1).box(28.3,.3,39.3,29.7,.55,40.7);K.solid(27.9,38.9,30.1,41.1,0,.5);
    K.part(13,"a gun",14.4,6.6,3,2.4,60);flak(K,14.4,6.6,2.3);K.part(14,"a gun",36.4,31,3,2.4,60);flak(K,36.4,31,-2.2);K.part(15,"the net",40,14.4,5,4,20);net(K,35.6,10.2,44.4,18.6,3.9);
    K.part(16,"a lorry",37.5,14,4,3,40);machine(K,"lorry",37.5,14,0);K.part(17,"a jeep",42.5,14,3,2,30);machine(K,"jeep",42.5,14,0);
    return K.o;
  }
  // ---- WHAT MAKES A CAMP OF IT: out to 128 by 104 ---------------------------------------------------------------------------------
  function camp(){
    const K=Kit();K.part(0);K.paint("gravel",.02).layer(1).flat(58,0,128,48).flat(0,48,128,104).layer(2).paint("dirt").flat(25.4,48,30.6,78).flat(30.6,70,122,75.4).flat(57,20,97,25).flat(94,25,97,70);
    // the helicopter's square
    K.paint("concrete").layer(3).flat(98,30,122,54).layer(0);mark(K,98.6,30.6,121.4,31);mark(K,98.6,53,121.4,53.4);mark(K,98.6,31,99,53);mark(K,121,31,121.4,53);mark(K,106.4,37,107.6,47,"white");mark(K,112.4,37,113.6,47,"white");mark(K,107.6,41.4,112.4,42.6,"white");
    K.part(1,"the wall",93,0,20,2,150);baskets(K,57.97,.6,127.95,.6);K.part(2,"the wall",128,52,22,2,150);baskets(K,127.4,1.17,127.4,102.83);K.part(3,"the wall",40,104,20,2,150);baskets(K,.05,103.4,72,103.4);K.part(4,"the wall",100,104,20,2,150);baskets(K,72,103.4,127.95,103.4);K.part(5,"the wall",0,76,18,2,150);baskets(K,.6,46.83,.6,102.83);
    K.part(6,"a barracks",16,60,11,4,110);hut(K,16,60,24,7,2.7,0,"concrete","bunks",1.3);K.part(7,"a barracks",16,90,11,4,110);hut(K,16,90,24,7,2.7,0,"concrete","bunks",1.3);
    // the workshop: three bays open to the front, a hoist, a bench
    K.part(8,"the workshop",70,90,11,6,130);K.turn(70,90,0);for(const x of [-11,-3.75,3.75,11]){K.paint("tin2").box(x-.16,0,-5,x+.16,5,4.8);K.solid(x-.16,-5,x+.16,4.8,0,5);}K.paint("tin").box(-11,0,4.8,11,5,5);K.solid(-11,4.8,11,5,0,5);K.gable(-11.2,11.2,-5,5,5,1.3,.5,.1);for(const s of [-1,1]){const g=[[s*11.16,5,-5],[s*11.16,6.3,0],[s*11.16,6.3,0],[s*11.16,5,5]];K.quad(...(s>0?g:g.slice().reverse())).quad(...(s>0?g.slice().reverse():g));}K.paint("tin2").box(-10.8,4.2,-5.05,10.8,5,-4.9);K.layer(3).paint("concrete",-.12).flat(-11,-7,11,4.8).layer(0);
    K.fine().paint("wood").box(-10.6,.85,3.6,-4.2,.92,4.7);for(const x of [-10.5,-7.4,-4.4])K.box(x,0,3.7,x+.08,.85,4.6);K.paint("red").box(4.6,0,3.9,5.6,1.3,4.6).paint("dark").box(-3.5,4.6,-.1,3.5,4.8,.1).tube(0,3.1,0,.03,.03,1.5,5);K.paint("lamp").glow(230);for(const x of [-7.4,0,7.4])K.box(x-.6,4.75,-1.5,x+.6,4.82,-1.3);K.glow(0).fine(false).turn();
    // the radar: a mast on a block, the dish looking out over the road
    K.part(9,"the radar",112,90,5,17,60);K.turn(112,90,.5);K.paint("concrete").box(-3,0,-2.4,3,3,2.4);K.solid(-3,-2.4,3,2.4,0,3);K.paint("steel").tube(0,3,0,.5,.34,8.5,10).box(-.5,11.3,-.5,.5,12.2,.5);for(let i=0;i<8;i++){const X=q=>-4.4+q*1.1,Z=(q,y)=>-.75-.77*Math.pow((q-4)/4,2)-.25*Math.pow((y-12.8)/1.6,2);for(const [y0,y1] of [[11.2,12.8],[12.8,14.4]]){const a=[X(i),y0,Z(i,y0)],b=[X(i+1),y0,Z(i+1,y0)],c=[X(i+1),y1,Z(i+1,y1)],d=[X(i),y1,Z(i,y1)];K.paint("grey",(i%2)*.05).quad(a,b,c,d).quad(d,c,b,a);}}K.paint("post").box(-.08,12.2,-2.6,.08,12.36,0).box(-.3,12.1,-2.9,.3,12.5,-2.5).box(-.1,12.2,-.8,.1,14.3,-.6);K.paint("red").glow(255).box(-.1,14.4,-.9,.1,14.6,-.7).glow(0).turn();
    K.part(10,"the tower",122.6,98.4,3,10,60);tower(K,122.6,98.4,7.4);
    // the ammunition, under earth
    K.part(11,"the ammunition",50,58,7,4,170);K.turn(50,58,0);K.paint("dirt",-.05);const e=[[-6,0],[-4,2.6],[-1.6,3.7],[1.6,3.7],[4,2.6],[6,0]];for(let i=0;i<5;i++){const [a,b]=e[i],[c,d]=e[i+1];K.quad([a,b,-4],[a,b,6],[c,d,6],[c,d,-4]);K.quad([a,b,6],[a*.85,0,8.4],[c*.85,0,8.4],[c,d,6]);}K.paint("concrete").box(-5.2,0,-4.5,5.2,3.4,-4);K.paint("drab2").box(-1.3,0,-4.6,1.3,2.5,-4.5);K.fine().paint("amber").box(-.35,1.7,-4.64,.35,2.2,-4.6).fine(false);K.solid(-5.4,-4.5,5.4,7,0,3.4).turn();
    K.part(12,"the fuel",83.5,60,6,4,45);for(const x of [80.5,86.5]){K.paint("white",-.12).tube(x,0,60,2.3,2.3,3.6,14).paint("grey").tube(x,3.6,60,2.35,.2,.5,14);K.solid(x-2.1,57.9,x+2.1,62.1,0,3.8);}K.paint("hesco");for(const [a,b,c,d] of [[77,56.4,90,56.9],[77,63.2,90,63.7],[77,56.9,77.5,63.2],[89.5,56.9,90,63.2]])K.box(a,0,b,c,.7,d).solid(a,b,c,d,0,.7);
    K.part(13,"the tents",107.3,62.5,8,3,45);tent(K,103,62.5);tent(K,111.6,62.5);K.part(14,"the generator",121.5,63,3,2,40);generator(K,121,63);K.part(15,"the kitchen",37.2,60.5,6,3,50);kitchen(K,37.2,60.5);
    K.part(21,"a gun",45,88,3,2.4,60);flak(K,45,88,-1.57);K.part(22,"a gun",96,88,3,2.4,60);flak(K,96,88,-1.57);
    for(const [n,k,x,z,y] of [[16,"heli",110,42,0],[17,"apc",64,34,Math.PI],[18,"apc",70,34,Math.PI],[19,"pickup",76,34,Math.PI],[20,"truck",82,34,Math.PI]]){K.part(n,k==="heli"?"a helicopter":k==="apc"?"an armoured carrier":k==="pickup"?"a jeep":"a lorry",x,z,k==="heli"?6:4,3,k==="apc"?90:45);machine(K,k,x,z,y);}
    return K.o;
  }
  // ---- WHAT MAKES AN AIRFIELD OF THAT: out to 450 by 156 ---------------------------------------------------------------------------
  function field(){
    const K=Kit();K.part(0);K.paint("gravel",.03).layer(1).flat(128,0,336,76).flat(336,0,450,70);
    K.paint("tar",-.03).layer(2).flat(8,122,442,148).flat(140,106,438,116).flat(150,116,164,122).flat(424,116,438,122);K.paint("concrete",-.03).flat(140,76,312,106).flat(346,18,440,58);K.layer(0);
    for(let x=30;x<420;x+=24)mark(K,x,134.7,x+13,135.3);for(let i=0;i<6;i++)for(const x of [12,424])mark(K,x,124+i*3.9,x+13,126.2+i*3.9);mark(K,8,122.8,442,123.2);mark(K,8,146.8,442,147.2);mark(K,142,110.8,436,111.1,"amber");
    K.part(1,"the wall",230,0,40,2,200);baskets(K,127.97,.6,449.95,.6);K.part(2,"the wall",450,78,30,2,200);baskets(K,449.4,1.17,449.4,154.83);K.part(3,"the wall",225,156,40,2,200);baskets(K,.05,155.4,449.95,155.4);K.part(4,"the wall",0,130,14,2,200);baskets(K,.6,102.83,.6,154.83);
    // two hangars, open to the apron, a workbench and lamps in each
    for(const [n,x] of [[5,166],[6,196]]){K.part(n,"a hangar",x,62,13,9,170);K.paint("tin",n%2*.05).arch(x,46,75,24,9.2,12,.3);K.paint("tin2");for(const s of [-1,1])K.solid(x+s*11.6-.5,46,x+s*11.6+.5,75,0,5);
      back(K,x,11.7,8.9,46.2,10);K.solid(x-11.7,46,x+11.7,46.4,0,8);K.layer(3).paint("concrete",-.1).flat(x-11.6,46.3,x+11.6,76).layer(0);K.fine().paint("lamp").glow(230);for(const z of [52,60,67])K.box(x-1.2,8.6,z-.12,x+1.2,8.68,z+.12);K.glow(0).paint("wood").box(x-10,.85,47,x-4,.93,48.1).paint("red").box(x+6,0,47,x+7.4,1.2,47.8).fine(false);}
    // shelters of concrete
    for(const [n,x] of [[7,232],[8,262]]){K.part(n,"a shelter",x,84,11,8,320);K.paint("concrete",-.06).arch(x,74,96,20,7.4,10,1.0);K.solid(x-10,74,x-7.6,96,0,5).solid(x+7.6,74,x+10,96,0,5).solid(x-10,73.4,x+10,74.4,0,6.5);K.paint("concrete",-.12);back(K,x,9.4,6.9,74.2,8);}
    // the tower: a shaft, a cab of glass with a walk round it
    K.part(9,"the control tower",136,92,6,20,150);K.turn(136,92,0);K.paint("concrete",.04).box(-2.4,0,-2.4,2.4,13,2.4);K.solid(-2.4,-2.4,2.4,2.4,0,13);K.paint("concrete",-.1).box(-3.9,13,-3.9,3.9,13.4,3.9);
    K.paint("steel");
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a)),p=(r,u,y)=>[c*r-s*u*r,y,s*r+c*u*r];
      for(const t of [-1,-.5,0,.5]){
        const q=[p(3,t,14.2),p(3.5,t,16.4),p(3.5,t+.035,16.4),p(3,t+.035,14.2)];
        K.quad(...q).quad(...q.slice().reverse());
      }
    }
    K.paint("dark").box(-.8,14.2,-1.2,.8,14.83,-.55).paint("lamp").glow(180).box(-.55,14.83,-.85,.55,15.2,-.75);
    K.glow(0).paint("drab").box(-3,13.4,-3,3,14.2,3);K.paint("tin2").box(-3.9,16.4,-3.9,3.9,16.8,3.9);K.paint("steel").tube(0,16.8,0,.09,.05,4.5,6);K.paint("red").glow(255).box(-.12,21.3,-.12,.12,21.5,.12).glow(0);K.fine().paint("post");for(const s of [-1,1])for(const y of [13.9,14.4])K.box(-3.85,y,s*3.8-.03,3.85,y+.05,s*3.8+.03).box(s*3.8-.03,y+.06,-3.75,s*3.8+.03,y+.11,3.75);K.fine(false).turn();
    K.part(10,"the operations house",143,58,8,6,160);hut(K,143,58,12,7,3,0,"concrete","office",1.2);
    // where the launchers stand: a round pad of tar each, a wall of earth behind it
    for(const [n,x] of [[11,364],[12,392],[13,420]]){K.part(n,"a launching pad",x,34,8,3,200);K.paint("tar",.1).layer(3);for(let k=0;k<8;k++){const p=q=>[x+Math.sin(q/16*6.2832)*9,0,38+Math.cos(q/16*6.2832)*9];K.quad([x,0,38],p(k*2),p(k*2+1),p(k*2+2),[0,1,0]);}K.layer(0);K.paint("dirt",-.05);const b=[[-14,0],[-12.35,3],[-10.9,3],[-8.9,0]];for(let i=0;i<3;i++)K.quad([x-11,b[i+1][1],38+b[i+1][0]],[x-11,b[i][1],38+b[i][0]],[x+11,b[i][1],38+b[i][0]],[x+11,b[i+1][1],38+b[i+1][0]]);for(const s of [-1,1]){const v=b.map(q=>[x+s*11,q[1],38+q[0]]);K.quad(...(s>0?v:v.slice().reverse()));}K.solid(x-11,38-13,x+11,38-10,0,3);}
    // lights along the runway
    K.part(14).fine(2);K.paint("lamp").glow(255);for(let x=16;x<=436;x+=30)for(const z of [121.4,148.6])K.box(x-.12,0,z-.12,x+.12,.3,z+.12);K.glow(0).fine(false);
    K.part(15,"a gun",334,41,3,2.4,60);flak(K,334,41,-2.3);
    for(const [n,k,x,z,y] of [[16,"f16",178,92,0],[17,"rafale",206,92,0],[18,"f15",290,90,0]]){K.part(n,"a jet",x,z,6,4,50);machine(K,k,x,z,y);}
    [[19,364],[20,392],[21,420]].forEach(([n,x])=>{K.part(n,"a launcher",x,38,5,4,70);machine(K,"launcher",x,38,0);});[[22,364],[23,392],[24,420]].forEach(([n,x])=>{K.part(n,"a missile",x,38,5,4,50);machine(K,"missile",x,38,0);});
    return K.o;
  }
  // the closed end of an arched hall, seen from both sides
  function back(K,x,rx,ry,z,seg){for(let k=0;k<seg;k++){const a=Math.PI*k/seg,b=Math.PI*(k+1)/seg,X=q=>x-Math.cos(q)*rx,Y=q=>Math.sin(q)*ry,v=[[X(b),0,z],[X(a),0,z],[X(a),Y(a),z],[X(b),Y(b),z]];K.quad(...v).quad(...v.map(q=>[q[0],q[1],z+.1]).reverse());}}
  // A town may need its collision boxes before it has ever been drawn.
  // Keep the exact attribute formats that town_bases will take, without
  // retaining the builder's growable arrays alongside the renderer.
  function model(build){
    const o=build(), value={parts:o.parts,solids:o.solids};
    const buffers={
      P:new Float32Array(o.P), N:new Int8Array(o.N), K:new Uint8Array(o.K),
      B:new Float32Array(o.B), L:new Uint8Array(o.L),
      near:new Uint16Array(o.near), far:new Uint16Array(o.far), air:new Uint16Array(o.air)
    };
    Object.defineProperty(value,"buffers",{value:buffers,writable:true});
    // Inspection tools use the original doubles and plain index arrays.
    // Neither gameplay nor a graphics context restore needs that source.
    let source;
    for(const key of Object.keys(buffers))Object.defineProperty(value,key,{
      enumerable:true,get(){return (source||(source=build()))[key];}
    });
    return value;
  }
  const S={size:{post:[58,48],camp:[128,104],field:[450,156]}};
  for(const [k,f] of [["post",post],["camp",camp],["field",field]])Object.defineProperty(S,k,{
    configurable:true,enumerable:true,get(){
      const v=model(f);Object.defineProperty(S,k,{value:v,enumerable:true});return v;
    }
  });
  C.baseShapes=S;if(typeof module!=="undefined"&&module.exports)module.exports=S;
})(typeof window!=="undefined"?window:globalThis);
