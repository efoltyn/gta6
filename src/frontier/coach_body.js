/* The coach, drawn: Rivergate Lines, cream over green, eleven metres of it, thirty-two seats and one for whoever drives.

   A car like every other in the city (CBZ.carStyleBuilders, the shape city/armored.js uses): made of the car kit's own
   materials, so it can be shot at, dented, stolen, driven. What is behind the windows is there: a floor, eight rows either side
   of a gangway, a rack over them, a lamp in the ceiling that burns after dark. The seats are the city's seat model
   (city/carseats.js), written down here instead of worked out, since no car has eight rows.

     CBZ.carStyleBuilders.coach()      the body, nose at +z, its door on the right behind the front bumper
     F.COACH                           the model it is ordered by (CBZ.cityMakeCar), its measures and its door
     F.coachLamp(night)                how bright it is inside, 0..1 (coach.js, once in a while)                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,THREE=window.THREE;if(!F||!THREE)return;
  const M={L:11,W:2.5,hw:1.25,floor:1.05,belt:1.74,head:2.5,top:3.0,zF:3.15,zR:-2.65,R:.5,door:[3.92,4.86],rows:8,first:2.9,pitch:1.0,cushion:1.47};
  F.COACH={name:"Rivergate Lines coach",value:48000,rarity:0,color:0x2f5a4c,s:1,body:"truck",detailStyle:"coach",designStyle:"coach",coach:true,seatFill:.16,
    dims:M,doorAt:{x:-(M.hw+.55),z:(M.door[0]+M.door[1])/2}};
  // ---- the chairs: the driver, then row by row, window and gangway, left and right (left is +x)
  const seats=()=>{
    const eye=(x,z)=>({x,y:2.24,z:z+.06}),L=[{id:"driver",row:0,col:"L",side:1,x:.72,z:4.2,cushionY:M.cushion,w:.52,bench:false,isDriver:true,eye:eye(.72,4.2),roofY:2.4,doors:["FR"]}];
    for(let r=0;r<M.rows;r++)for(const [id,x] of [["RW",-.93],["LW",.93],["RA",-.45],["LA",.45]]){const z=M.first-r*M.pitch,s=x>0?1:-1;L.push({id:"r"+(r+1)+id[1]+id[0],row:r+1,col:id[0],side:s,x,z,cushionY:M.cushion,w:.44,bench:false,isDriver:false,window:id[1]==="W",eye:eye(x,z),roofY:2.4,doors:["FR"]});}
    return L;
  };
  F.coachSeats=seats;
  const cabin=()=>{
    const S=seats(),d=S[0];
    return{baseY:M.belt,peakY:M.head-M.belt,cx:-.4,w:M.W-.12,floorY:M.floor,roofY:2.4,beltY:M.belt,zRear:-5.2,zFront:5.2,rows:M.rows+1,kind:"coach",zRoofRear:-5.2,cushionY:M.cushion,seatX:d.x,seatZ:d.z,rearSeatZ:M.first,
      wheel:{x:d.x,y:1.86,z:4.72,r:.23,rake:.9},steerName:"cabin_steer",cluster:{dials:[]},dashFaceZ:4.86,dashTopY:1.78,eye:{x:d.x,y:d.eye.y,z:d.eye.z},doorX:M.hw,windowTopY:M.head-.06,
      seatLayout:{kind:"coach",rows:M.rows+1,seats:S,doors:[{id:"FR",side:-1,row:0,z0:M.door[0],z1:M.door[1],virtual:true}]},dressed:true};
  };
  const lit=[];let words=null,flank=null;
  F.coachLamp=n=>{for(const [m,k] of lit)if(m.emissiveIntensity!==k*n)m.emissiveIntensity=k*n;};
  // the name on its flanks and over the windscreen: one picture for both
  function name(K){
    if(words)return words;if(typeof document==="undefined")return words=K.sharedMat("coach-word",0xe9e2cc);
    const c=document.createElement("canvas");c.width=512;c.height=128;const g=c.getContext("2d");g.fillStyle="#2f5a4c";g.fillRect(0,0,512,64);g.fillStyle="#e9e2cc";g.font="700 40px Georgia, serif";g.textAlign="center";g.textBaseline="middle";g.fillText("RIVERGATE LINES",256,34);
    g.fillStyle="#efe6cb";g.fillRect(0,64,512,64);g.fillStyle="#23302b";g.font="700 42px Georgia, serif";g.fillText("COACH",256,98);
    const t=new THREE.CanvasTexture(c);if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;words=new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:0});words._shared=true;lit.push([words,.55]);return words;
  }
  function word(root,K,w,h,x,y,z,ry,low,rx){
    const g=new THREE.PlaneGeometry(w,h),u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setY(i,(u.getY(i)+(low?0:1))/2);g._shared=true;
    const m=new THREE.Mesh(g,name(K));m.position.set(x,y,z);m.rotation.set(rx||0,ry,0,"YXZ");m.castShadow=m.receiveShadow=false;m.raycast=()=>{};Object.assign(m.userData,{decal:true,noHit:true,goreDecal:true});root.add(m);return m;
  }
  function build(){
    const K=C.cityCarKit,H=K.shape,root=new THREE.Group(),RB=H.RBX,hw=M.hw,box=(m,x0,x1,y0,y1,z0,z1)=>K.addBox(root,Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0),(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,m);
    const green=K.paintMat("coach",0x2f5a4c,{metalness:.2,roughness:.45,envMapIntensity:.7}),cream=K.sharedMat("coach-cream",0xded5ba),dark=K.roleMat("coach-dark","plastic",0x1b1e20),steel=K.chromeMat(),glass=K.glassMat(),red=K.sharedMat("coach-red",0x8c2f24);
    const glow=(k,c,e)=>{const m=K.sharedMat("coach-"+k,c,{emissive:c,ei:0});if(!lit.some(q=>q[0]===m))lit.push([m,e]);return m;},lining=glow("lining",0xb9ae92,.36),chair=glow("chair",0x7c3f34,.3),floor=glow("floor",0x4b443b,.24),tube=glow("tube",0xffe3b0,1.15);
    const sides=f=>{f(1);f(-1);},wall=(m,s,y0,y1,z0,z1,t,o)=>box(m,s*(hw-(t||.05)),s*(hw+(o||0)),y0,y1,z0,z1);          // (o: how far it stands out; two in one plane flicker)
    // ---- the flanks: green to the belt, two chrome strips, the doors of the luggage lockers, arches over the wheels
    sides(s=>{
      const D=s<0?M.door:null;
      for(const [a,b] of [[-5.36,M.zR-.66],[M.zR+.66,M.zF-.66]])wall(green,s,.46,1.06,a,b);
      wall(green,s,1.06,M.belt,-5.36,D?D[0]:5.3);if(D)wall(green,s,.46,M.belt,D[1],5.3);else wall(green,s,.46,1.06,M.zF+.66,5.3);
      for(const z of [M.zF,M.zR])H.arc(root,dark,M.R+.13,.34,.05,0,Math.PI,s*(hw-.16),M.R,z,14);
      wall(cream,s,1.06,1.13,-5.38,D?D[0]:5.32,.065,.014);wall(steel,s,1.3,1.335,-5.38,D?D[0]:5.32,.066,.018);wall(steel,s,1.4,1.435,-5.38,D?D[0]:5.32,.066,.018);
      for(const [a,b] of [[-1.85,-.45],[-.38,1.02],[1.09,2.4]]){box(dark,s*(hw-.02),s*(hw+.012),.54,.56,a,b);box(dark,s*(hw-.02),s*(hw+.012),1.0,1.02,a,b);for(const z of [a,b])box(dark,s*(hw-.02),s*(hw+.012),.54,1.02,z-.01,z+.01);box(steel,s*hw,s*(hw+.026),.76,.79,(a+b)/2-.09,(a+b)/2+.09);}
      // the windows: a pane, a post, a pane
      for(const z of [-5.3,-4.45,-3.45,-2.45,-1.45,-.45,.55,1.55,2.55,3.55].concat(D?[]:[4.62]))wall(cream,s,M.belt,M.head,z-.05,z+.05,.06);
      box(glass,s*(hw-.035),s*(hw-.02),M.belt,M.head,-5.3,D?D[0]-.04:5.16);wall(cream,s,M.belt-.03,M.belt+.03,-5.38,D?D[0]:5.3,.07,.012);wall(cream,s,M.head-.04,M.head+.06,-5.38,5.3,.06,.008);
      box(lining,s*(hw-.075),s*(hw-.052),M.floor,M.belt,-5.24,D?D[0]-.05:5.1);
      for(const z of [-4.9,4.95])if(!(D&&z>0))box(red,s*(hw-.02),s*(hw+.02),1.18,1.24,z-.05,z+.05);
    });
    // ---- the roof, round at its edges; a hump for the air, a lamp down the middle of the ceiling
    H.loft(root,cream,[{z:-5.42,y:2.66,hw:1.2,hh:.24,p:4},{z:-5.2,y:2.72,hw:hw+.005,hh:.29,p:4},{z:4.9,y:2.72,hw:hw+.005,hh:.29,p:4},{z:5.36,y:2.67,hw:1.2,hh:.23,p:4}],24);
    RB(root,cream,-.62,.62,2.94,3.13,-3.05,-1.55,.07);RB(root,dark,-.5,.5,2.98,3.09,-3.075,-3.0,.015);for(let i=0;i<4;i++)box(steel,-.46,.46,3.0+i*.024,3.008+i*.024,-3.085,-3.07);RB(root,cream,-.36,.36,2.96,3.045,1.1,1.75,.03);box(lining,-1.17,1.17,2.405,2.42,-5.2,5.0);box(tube,-.09,.09,2.385,2.405,-4.9,3.4);
    // ---- the face: two panes with a post, the board over them, the lamps, a bumper
    RB(root,green,-hw,hw,.5,1.66,5.2,5.44,.1);RB(root,steel,-1.2,1.2,.44,.66,5.36,5.54,.05);for(let i=0;i<5;i++)box(dark,-.55,.55,.8+i*.09,.84+i*.09,5.44,5.452);box(cream,-hw+.02,hw-.02,1.3,1.345,5.44,5.455);
    const pane=(m,x,w,h,z)=>{const q=K.addBox(root,w,h,.02,x,(1.66+2.48)/2,z,m);q.rotation.x=-.2;return q;};pane(glass,.6,1.12,.84,5.29);pane(glass,-.6,1.12,.84,5.29);for(const x of [0,-1.19,1.19])pane(cream,x,.09,.86,5.3);
    box(cream,-1.16,1.16,2.44,2.62,5.08,5.24);word(root,K,1.5,.2,0,2.7,5.385,0,true);
    sides(s=>{H.CYLX(root,steel,.13,.05,s*.86,.98,5.45,"z",16);H.CYLX(root,K.lightFrontMat(),.105,.06,s*.86,.98,5.455,"z",16);H.CYLX(root,K.sharedMat("semi-marker",0xffb347,{emissive:0xffa028,ei:.7}),.05,.05,s*1.08,.98,5.45,"z",10);
      H.rod(root,dark,[s*1.18,2.36,5.2],[s*1.46,2.28,5.42],.016);RB(root,dark,s*1.38,s*1.52,1.86,2.3,5.4,5.46,.02);RB(root,K.lightTailMat(),s*.98,s*1.14,.92,1.16,-5.46,-5.42,.02);});
    // ---- the back: a window, the slats of the engine, a plate, a bumper
    RB(root,green,-hw,hw,.5,1.76,-5.44,-5.3,.08);for(let i=0;i<7;i++)box(dark,-.8,.8,.72+i*.1,.77+i*.1,-5.455,-5.44);box(cream,-hw+.03,hw-.03,1.74,1.86,-5.42,-5.32);box(cream,-hw+.03,hw-.03,2.4,2.56,-5.42,-5.32);for(const s of [-1,1])box(cream,s*.86,s*(hw-.03),1.86,2.4,-5.42,-5.32);box(glass,-.86,.86,1.86,2.4,-5.38,-5.365);RB(root,steel,-1.2,1.2,.44,.62,-5.54,-5.38,.05);K.addBox(root,.34,.17,.012,0,.6,-5.46,K.plateMat());
    // ---- inside: the floor, the steps at the door, the rail behind the driver, the racks
    box(floor,-hw+.05,hw-.05,M.floor-.06,M.floor,-5.24,M.door[0]);box(floor,-.3,hw-.05,M.floor-.06,M.floor,M.door[0],5.2);box(floor,-hw+.05,-.3,.44,.5,M.door[0],M.door[1]);box(floor,-.72,-.3,.5,.78,M.door[0],M.door[1]);box(dark,-hw+.06,hw-.06,.34,.44,-5.2,5.2);
    box(lining,.3,hw-.08,M.floor,1.62,3.72,3.76);H.rod(root,steel,[.3,M.floor,3.74],[.3,2.44,3.74],.018);H.rod(root,steel,[-.34,.8,M.door[0]],[-.34,2.44,M.door[0]],.018);
    sides(s=>{box(lining,s*.76,s*1.16,2.26,2.28,-5.1,2.9);H.rod(root,steel,[s*.76,2.31,-5.1],[s*.76,2.31,2.9],.014);});
    for(const [m,z,s] of [[red,.9,1],[dark,-1.7,-1],[floor,-3.4,1]])RB(root,m,s*.8,s*1.12,2.28,2.45,z-.32,z+.3,.04);                                  // (what somebody has put up there)
    // ---- the chairs
    for(const S of seats()){
      const z=S.z,x=S.x;if(S.isDriver){RB(root,dark,x-.24,x+.24,1.3,M.cushion,z-.26,z+.24,.05);RB(root,dark,x-.24,x+.24,M.cushion,2.12,z-.36,z-.25,.05);box(dark,x-.08,x+.08,M.floor,1.3,z-.1,z+.1);continue;}
      box(chair,x-.225,x+.225,1.36,M.cushion,z-.24,z+.24);const b=K.addBox(root,.45,.72,.11,x,1.8,z-.31,chair);b.rotation.x=-.12;box(lining,x-.15,x+.15,2.08,2.19,z-.4,z-.34);if(S.window)box(steel,S.side*.24,S.side*1.16,1.14,1.18,z-.02,z+.02);if(S.window)box(steel,S.side*.26,S.side*.3,M.floor,1.36,z-.02,z+.02);
    }
    // ---- where he drives: the board, the wheel
    RB(root,dark,.12,hw-.1,1.36,1.8,4.84,5.16,.05);box(lining,.2,1.1,1.2,1.36,4.9,5.1);{const w=new THREE.Mesh(new THREE.TorusGeometry(.23,.018,6,20),dark);w.geometry._shared=true;w.position.set(.72,1.88,4.7);w.rotation.x=-1.05;w.name="cabin_steer";root.add(w);H.rod(root,dark,[.72,1.4,4.95],[.72,1.86,4.71],.03);}
    // ---- the door: one leaf of glass in a green frame, it goes back along the flank
    {const d=new THREE.Group(),z0=M.door[0]+.02,z1=M.door[1]-.02,X=-hw+.03,p=(m,y0,y1,a,b,t)=>K.addBox(d,t||.05,y1-y0,b-a,X,(y0+y1)/2,(a+b)/2,m);p(green,.5,.98,z0,z1);p(green,2.38,2.48,z0,z1);p(green,.98,2.38,z0,z0+.08);p(green,.98,2.38,z1-.08,z1);p(green,1.52,1.58,z0,z1);p(glass,1.0,2.38,z0+.06,z1-.06,.018);d.name="coach_door";root.add(d);}
    // ---- wheels: one before, two behind
    sides(s=>{const f=K.makeWheel(M.R,.27,"steel",.55);f.rotation.z=-s*Math.PI/2;f.position.set(s*1.07,M.R,M.zF);root.add(f);for(const x of [1.07,.78]){const r=K.makeWheel(M.R,.26,"steel",.55);r.rotation.z=-s*Math.PI/2;r.position.set(s*x,M.R,M.zR);root.add(r);}});
    for(const s of [-1,1]){const m=word(root,K,2.1,.245,s*(hw+.012),1.575,-.4,s*Math.PI/2,false);if(m.material.map){m.material=flank||(flank=new THREE.MeshLambertMaterial({map:m.material.map}));flank._shared=true;}}      // (paint on its side: only the board in front is lit)
    root.userData.cabinInfo=cabin();root.userData._cabinBuilt=true;root.userData.loftBody=true;root.userData.vehicleDims={width:M.W,length:M.L,height:M.top+.13,wheelbase:M.zF-M.zR};
    return root;
  }
  C.carStyleBuilders=C.carStyleBuilders||{};C.carStyleBuilders.coach=build;
})(window.CBZ);
