/* An owned plot's cellar. Local u runs across the frontage, v toward the street.
   The ramp is outside even a 26 m house. Only the flat, roofed room extends
   under its foundation. Both games use city mode and world coordinates here. */
(function (C, T) {
  "use strict";
  if (!C || !T) return;
  const mouths = [];
  let registered = false;
  const bottom = -4.5, ceiling = -1.5, lip = 12, landing = -1.5;
  const rampY = v => Math.max(bottom, Math.min(0, (v - lip) / 3));
  const roofY = v => ceiling + (v - landing) * 1.25 / (3 - landing);

  function site(plot) {
    if (!plot || !C.addCarving || !C.removeCarving || !C.groundMaskProvide || !C.groundMaskProfile ||
        !C.colliderAddMany || !C.colliderRemoveMany || !C.groundBaseAt ||
        C.CONFIG?.SOLID_GROUND === false || C.CONFIG?.GROUND_MASK === false ||
        (C.groundMaskAudit && !C.groundMaskAudit().installed)) return null;
    const {x,z,nx,nz} = plot;
    if (![x,z,nx,nz].every(Number.isFinite) || !(Math.abs(nx)===1 && nz===0 || Math.abs(nz)===1 && nx===0)) return null;
    const at = (u,v,y=0) => ({x:x+u*nz+v*nx, z:z-u*nx+v*nz, y});
    const grade = (u,v) => {
      const p=at(u,v);
      return C.city?.arena?.groundHeightAt ? C.city.arena.groundHeightAt(p.x,p.z) : C.groundBaseAt(p.x,p.z);
    };
    const y = grade(16.5,lip);
    // The collar must meet the paving, and enough earth must remain above the room.
    if (!Number.isFinite(y)) return null;
    for (const u of [14.7,16.5,18.3]) for(let v=3;v<=13;v++) {
      const h=grade(u,v);
      if (!Number.isFinite(h) || Math.abs(h-y)>.15) return null;
    }
    for (let u=6;u<=18;u+=2) for (let v=-11;v<=1;v+=2) {
      const h=grade(u,v);
      if (!Number.isFinite(h) || h<y-.75 || h>y+.75) return null;
    }
    return {at,y};
  }

  function build(root, plot) {
    const S=site(plot);
    if (!S || !root?.add) return null;
    const {at,y}=S, {x,z,nx,nz,id}=plot;
    const point = (u,v,h=0)=>at(u,v,y+h);
    const along = (X,Z)=>(X-x)*nx+(Z-z)*nz;
    const cols=[], P=[], K=[], color=new T.Color();
    const steel=0x34424a, dark=0x192329, white=0xeae3cf, gold=0xf7ad39, blue=0x237f87;
    const lamps=[[8,-4],[8,-9],[13,-4],[13,-9],[16.5,-6.5]];
    // Bake the fluorescent pools and contact shade into one vertex-coloured
    // mesh. The cellar can stay lit at midnight without another scene light.
    function quad(a,b,c,d,tint,f=1,lit=false) {
      color.setHex(tint);
      for (const p of [a,b,c,a,c,d]) {
        const [u,h,v]=p;
        let k=f;
        if (!lit && h<0 && v<=landing) {
          let light=.27;
          for(const [lu,lv] of lamps) light+=.78/(1+.45*((lu-u)**2+(lv-v)**2));
          k*=light*(h<bottom+.08?.8:1);
        }
        P.push(u,h,v); K.push(color.r*k,color.g*k,color.b*k);
      }
    }
    function wall(u,v,w,d,h0,h1) {
      const a=at(u-w/2,v-d/2), b=at(u+w/2,v+d/2);
      cols.push({minX:Math.min(a.x,b.x), maxX:Math.max(a.x,b.x), minZ:Math.min(a.z,b.z), maxZ:Math.max(a.z,b.z),
        y0:y+h0,y1:y+h1,noStep:true,_city:true,tag:"lair:"+id});
    }
    // Bottom centre, sizes across / high / deep. A slope tilts a prism's
    // upper and lower faces together so the anti-slip strips sit on the ramp.
    function box(u,h,v,w,t,d,tint,solid=false,slope=0,lit=false) {
      const corner=(i,j,k)=>[u+i*w/2,h+j*t+slope*k*d/2,v+k*d/2];
      const a=corner(-1,0,-1),b=corner(1,0,-1),c=corner(1,0,1),e=corner(-1,0,1);
      const A=corner(-1,1,-1),B=corner(1,1,-1),D=corner(1,1,1),E=corner(-1,1,1);
      quad(A,E,D,B,tint,1,lit); quad(a,b,c,e,tint,.57,lit);
      quad(e,c,D,E,tint,.86,lit); quad(a,A,B,b,tint,.69,lit);
      quad(a,e,E,A,tint,.74,lit); quad(b,B,D,c,tint,.59,lit);
      if (solid) wall(u,v,w,d,h,h+t);
    }
    function lamp(u,h,v,w,d,tint=0xfff2c6) {
      box(u,h,v,w,.055,d,tint,false,0,true);
    }
    // Nine metres open to the sky, then four and a half under the yard.
    box(16.5,-2.36,5.25,3,.115,13.5,0x808889,false,1/3);
    box(16.5,-.06,12.18,3.6,.105,.38,steel);
    for(let i=0;i<36;i++) {
      const v=lip-.18-i*.375;
      box(16.5,rampY(v)+.008,v,2.65,.008,.055,i%6?0x525e60:gold,false,1/3);
    }
    for(const s of [-1,1]) {
      const u=16.5+1.65*s;
      box(u,-4.65,5.25,.3,4.55,13.5,0x899192);
      box(u,-.1,7.5,.31,.4,9.6,0xb8bbaf);
      wall(u,7.5,.3,9.6,-4.65,1.03);
      wall(u,.6,.3,4.2,-4.65,-.15);
      for(let i=0;i<6;i++) box(u,.3,3+i*1.8,.083,.72,.083,steel);
      box(u,1,7.5,.105,.09,9.2,gold);
      // Sloping handrail, stanchions, recessed lamps.
      const r=16.5+1.36*s;
      box(r,-1.38,5.25,.07,.065,13.5,gold,false,1/3);
      for(let i=0;i<9;i++){
        const v=11.7-i*1.6;
        box(r,rampY(v),v,.055,.89,.055,steel);
        if(!(i%2)) lamp(16.5+1.46*s,rampY(v)+.48,v,.11,.4);
      }
    }
    box(16.5,-.875,.75,3,.12,4.5,steel,false,1.25/4.5);
    box(16.5,-.25,2.84,3.6,.55,.32,0x596364,true);
    box(16.5,.3,2.84,3.6,.73,.09,steel,true);
    lamp(16.5,-.26,2.92,2.65,.22);
    // Hall. The front wall stops at the inside edge of the ramp.
    const floor=bottom;
    for(let i=0;i<12;i++) for(let j=0;j<10;j++){
      const u=6.5+i,v=-2-j;
      box(u,floor-.09,v,1,.09,1,(i+j)%2?0x676f71:0x60686a);
      box(u,ceiling,v,1,.1,1,0x51595c);
    }
    function panel(u,v,w,d){
      box(u,floor-.05,v,w,3.1,d,0x989992,true);
      box(u,floor,v,w+.022,.84,d+.022,steel);
      box(u,floor+.84,v,w+.029,.06,d+.029,blue);
    }
    for(let j=0;j<5;j++) for(const u of [5.9,18.1]) panel(u,-2.5-j*2,.2,2);
    for(let i=0;i<6;i++) panel(7+2*i,-11.6,2,.2);
    for(let i=0;i<3;i++) panel(7.5+3*i,-1.4,3,.2);
    for(const u of [6.2,10,14,17.8]){
      box(u,ceiling-.17,-6.5,.24,.17,10,steel);
      box(u,floor,-11.36,.24,3,.25,steel,true);
    }
    for(const [u,v] of lamps){
      box(u,ceiling-.2,v,1.84,.2,.42,dark);
      for(const d of [-.1,.1]) lamp(u,ceiling-.25,v+d,1.67,.11);
    }
    for(const u of [14.6,14.84]) {
      box(u,ceiling-.22,-6.5,.14,.14,9.95,u===14.6?blue:gold);
      for(let i=0;i<5;i++) box(u,ceiling-.23,-2.1-i*2,.16,.16,.1,dark);
    }
    // Vault opposite the entrance, with a recessed keypad and steel bolts.
    box(16.4,floor,-10.85,2.22,2.31,1.14,steel,true);
    box(16.4,floor+.12,-10.26,1.96,2.06,.09,dark);
    box(16.4,floor+.19,-10.19,1.8,1.92,.09,0x748887);
    for(const h of [.45,1.67]) box(17.32,floor+h,-10.11,.15,.32,.2,0x243438);
    box(16.75,floor+.98,-10.09,.46,.59,.13,steel);
    lamp(16.75,floor+1.43,-10,.38,.08,0x7affba);
    for(const u of [16.64,16.75,16.86]) for(const h of [1.08,1.2,1.32]) box(u,floor+h,-10,.075,.065,.07,white);
    box(16.06,floor+.8,-10.07,.115,.68,.15,dark);
    box(16.06,floor+1.08,-9.97,.68,.115,.12,gold);
    for(const u of [15.16,17.65]) box(u,floor+.011,-9.12,.075,.012,1.98,gold);
    box(16.4,floor+.011,-8.13,2.56,.012,.075,gold);
    // Supply racks with bound cases, desk and terminals, cot with folded blanket.
    for(const u of [7.7,11.5]){
      wall(u,-10.88,3.04,1.04,floor,floor+2.2);
      for(const a of [-1.46,1.46]) for(const b of [-.45,.45]) box(u+a,floor,-10.88+b,.07,2.25,.07,steel);
      for(let j=0;j<4;j++){
        const h=floor+.11+.68*j;
        box(u,h,-10.88,3,.07,1,steel);
        if(j<3)for(const a of [-.94,0,.94]){
          box(u+a,h+.07,-10.88,.8,.46,.72,j===1?0x63764e:0x926b42);
          for(const b of [-.26,.26]) box(u+a+b,h+.07,-10.88,.065,.47,.74,dark);
          box(u+a,h+.21,-10.51,.28,.12,.03,white);
        }
      }
    }
    box(11.4,floor,-2.24,3.55,.77,1.15,steel,true);
    box(11.4,floor+.77,-2.24,3.65,.085,1.2,0xb68a55);
    for(const u of [10.64,12.16]) {
      box(u,floor+.85,-2.1,.18,.32,.2,dark);
      box(u,floor+1.13,-2.1,1.33,.79,.11,dark);
      box(u,floor+1.19,-2.16,1.2,.67,.03,0x11616f);
      for(let i=0;i<5;i++) lamp(u-.14,floor+1.31+i*.094,-2.18,.45+.14*(i%3),.02,0x95dfd7);
      box(u,floor+.86,-2.57,.73,.04,.25,dark);
    }
    box(6.85,floor,-5.35,1.42,.42,2.6,steel,true);
    box(6.85,floor+.42,-5.35,1.39,.21,2.58,white);
    box(6.85,floor+.63,-5.87,1.42,.06,1.48,blue);
    box(6.85,floor+.63,-4.47,1.07,.14,.48,0xf2e6d5);

    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(P,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(K,3));
    geo.computeBoundingSphere();
    const mat=new T.MeshBasicMaterial({vertexColors:true});
    C.groundMaskExempt(mat);
    const mesh=new T.Mesh(geo,mat);
    mesh.name="Underground lair "+id;
    mesh.position.set(x,y,z); mesh.rotation.y=Math.atan2(nx,nz);
    root.add(mesh); mesh.updateMatrixWorld(true);
    const carve=(u,v,w,d,opts)=>{
      const p=at(u,v);
      return C.addCarving({kind:"box",cx:p.x,cz:p.z,hw:(nx?d:w)/2,hd:(nx?w:d)/2,yaw:0,
        owner:"lair:"+id, mode:"city",dry:true,y0:y+bottom,y1:y+ceiling,...opts});
    };
    const ramp=carve(16.5,5.25,3,13.5,{open:true,y1:y+3,
      floorFn:(X,Z)=>y+rampY(along(X,Z)),
      roofFn:(X,Z)=>{const v=along(X,Z);return y+(v>3?3:roofY(v));}});
    const hall=carve(12,-6.5,12,10.04,{open:false});
    C.colliderAddMany(cols);
    // Three exact squares. The slight overlap is hidden under the concrete
    // collar and avoids a line of ground at the joints between mask slots.
    const {N,quantize}=C.groundMaskProfile;
    const prof=Array.from({length:N},(_,i)=>{
      const a=i*2*Math.PI/N;
      return quantize(1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))));
    });
    const holes=[4.5,7.5,10.5].map(v=>({...point(16.5,v),r:1.53,prof}));
    if(!registered){
      C.groundMaskProvide(()=>C.game.mode==="city"?mouths:null);
      registered=true;
    }
    mouths.push(...holes);
    C.groundMaskSync();
    let disposed=false;
    return {entry:point(16.5,12.7),stash:point(16.4,-9.1,floor),dispose(){
      if(disposed)return;
      disposed=true;
      C.removeCarving(ramp); C.removeCarving(hall); C.colliderRemoveMany(cols);
      mouths.splice(mouths.indexOf(holes[0]),holes.length);
      C.groundMaskSync();
      mesh.removeFromParent(); geo.dispose(); mat.dispose();
    }};
  }
  C.cityLair={build,canBuild:plot=>!!site(plot)};
})(window.CBZ,window.THREE);
