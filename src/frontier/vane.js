/* Vane Rock lives by the tide, and so does whoever is on it.

   Honora Vane is up at eight. Breakfast at the end of the long table, the glasshouse till
   noon, letters after luncheon, tea on the terrace at four with the tower before her. At
   six the butler, the cook and the gardener walk over the causeway home, and it closes
   behind them. The wireless; a plate for one; the piano until half past nine. At three in
   the night she is up again and goes through the house with a lamp, to the window from
   which one sees the light tower, and back.

     F.vaneDay(hour)  where each of them is, as a value
     F.vaneLife(S)    estate_west.js calls it once                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,g=C.game||{},hour=()=>C.cityHour?C.cityHour():12;
  P.who={her:{name:"Honora Vane",gender:"f",age:81,outfit:"dress"},butler:{name:"Ames",gender:"m",age:63,outfit:"waiter"},cook:{name:"Bridie Coll",gender:"f",age:52,outfit:"chef"},gardener:{name:"Tam Orr",gender:"m",age:67,outfit:"farmer"}};
  F.vaneDay=h=>{
    const n=h<6?h+24:h,walk=n>=27&&n<27.8;
    return {n,walk,she:walk?"walk":n<8?"bed":n<9?"place":n<12?"glass":n<13?"place":n<16?"letters":n<17?"bench":n<19?"chair":n<19.8?"place":n<21.5?"piano":"bed",
      staff:n>=6.5&&n<18,alone:n>=18.2||n<6.2,up:n>=8&&n<21.7||walk};
  };
  P.now=()=>{const d=F.vaneDay(hour());if(P.D&&P.D.gone){d.she="gone";d.up=d.walk=false;d.staff=d.staff&&P.D.gone.staff===true;}return d;};
  // ---- inside: the seat or spot a room offers -> who has it, when (as at Renner's)
  const she=k=>[{who:"her",when:d=>d.she===k}];
  P.inside={"longtable:place":she("place"),"parlour:letters":she("letters"),"parlour:chair":she("chair"),"drawing:piano":she("piano"),"hers:bed":she("bed"),"hall:walk":she("walk"),
    "hall:butler":[{who:"butler",job:"butler",when:d=>d.staff}],"kitchen:cook":[{who:"cook",job:"cook",when:d=>d.staff&&d.n>=7}]};
  // outside: her place in the glasshouse, her bench; Tam between the beds
  P.outside=[["her",14.5,31,-Math.PI/2,d=>d.she==="glass"],["her",-2.55,-6,-Math.PI/2,d=>d.she==="bench"],["gardener",6.2,22.3,1.2,d=>d.staff&&d.n>=8&&d.n<13],["gardener",24,17.5,0,d=>d.staff&&d.n>=13]];
  const looks=w=>{const q=P.who[w];return F.same("vane:"+w,{name:q.name,gender:q.gender,age:q.age,outfit:q.outfit,wealth:w==="her"?.9:.3,aggr:.02,hp:w==="her"?45:80});};
  F.vaneLife=S=>{
    const L=P.life={S,tide:-1,her:null,staff:{}},live=(f,w,row)=>()=>!!f(P.now())&&(!w||!F.body||F.body.may("vane:"+w,row));
    const mark=(w,p,row)=>{p._vane=w;if(F.body)F.body.mark("vane:"+w,row,p);if(w==="her")L.her=p;else L.staff[w]=p;if(P.arrived)P.arrived(w,p);};
    if(C.cityStaffPost&&C.cityStaffVenue){C.cityStaffVenue("vane",{stations:P.outside.length,note:"the people of Vane Rock"});
      P.outside.forEach(([w,x,z,face,when],i)=>C.cityStaffPost({venue:"vane",id:"vane:"+w+i,x:P.x+x,z:P.z+z,face,near:130,far:220,job:w==="her"?null:w,archetype:"laborer",alive:live(when,w,"out"+i),opts:looks(w),after:p=>mark(w,p,"out"+i)}));}
    const lot=S.shells.house;if(lot){
      // whose lamps burn: hers while she is up, the kitchen while they are here
      lot.lit=()=>{const d=P.now();return d.up||d.staff&&d.n>16.5;};
      lot.people=(k,r,tag,spot)=>{for(const q of P.inside[r.type+":"+tag]||[])k.B.person({x:spot.x,z:spot.z,face:spot.face||0,seat:spot.seat||null,bed:spot.bed||null,job:q.job||"",when:live(q.when,q.who,r.type+":"+tag),opts:looks(q.who),after:p=>{mark(q.who,p,r.type+":"+tag);if(q.who==="her"&&P.now().she==="walk")stroll(L,p);}});};}
    if(C.onUpdate)C.onUpdate(41.87,tick);
  };
  /* THE WALK AT THREE: down the hall, through the drawing room to the window with the tower in it, a while
     there, the library, and back. She carries a lamp; one sees it go from window to window from the shore. */
  P.path=p=>{const f=p.F,G=p.g,r=t=>p.floors[0].rooms.find(q=>q.type===t),dr=r("drawing"),li=r("library"),c=(G.c0+G.c1)/2,door=q=>q.doors.find(d=>d.wall==="front").a,at=(d,t)=>f.P(d,t);
    return [at(3.4,-1),at(c,-1),at(c,door(dr)),at(dr.d0+1.1,door(dr)),at(dr.d1-.9,(dr.t0+dr.t1)/2+.7),at(dr.d0+1.1,door(dr)),at(c,door(dr)),at(c,door(li)),at(li.d0+.1,door(li)),at(c,door(li)),at(c,-1)];};
  function stroll(L,p){
    const b=L.S.shells.house.building,h=b&&b._house;if(!h||!C.cityPostStand)return;p.staffPost=null;const W=P.path(h).map(q=>({x:b.ox+q.x,z:b.oz+q.z}));
    C.cityPostStand(p,{x:W[0].x,z:W[0].z,kind:"watch",relaxed:true,minStars:9,tag:"vane:walk",radius:.6,threat:()=>null});L.walk={p,W,k:0,wait:0};
    if(window.THREE&&p.group&&!p._lamp){const T=window.THREE,m=new T.Mesh(new T.BoxGeometry(.11,.17,.11),new T.MeshBasicMaterial({color:0xffd9a0}));m.position.set(-.3,.92,.26);m.name="her lamp";p.group.add(m);p._lamp=m;}
  }
  let acc=0;
  function walk(L,dt){const w=L.walk,p=w&&w.p,q=p&&p._post;if(!w)return;if(!q||p.dead||p._gone){L.walk=null;return;}if(p.rage||q.left||w.held)return;const a=w.W[w.k];q.x=a.x;q.z=a.z;if(Math.hypot(p.pos.x-a.x,p.pos.z-a.z)<.9){w.wait+=dt;if(w.wait>(w.k===4?22:w.k===8?9:.2)){w.wait=0;w.k=(w.k+1)%w.W.length;const n=w.W[w.k],l=Math.hypot(n.x-a.x,n.z-a.z)||1;q.fx=(n.x-a.x)/l;q.fz=(n.z-a.z)/l;}if(w.k===4){q.fx=-1;q.fz=0;}}}
  /* The sea does not rise, the causeway goes down: from the shore it is the same. Whoever stands on it
     has the water at his ankles, then at his knees, then swims; a car left on it is lost to the bay. */
  function tide(L,k){if(Math.abs(k-L.tide)<.002)return;L.tide=k;const w=L.S.way,y=P.way.top+(P.way.low-P.way.top)*k;w.t=k;w.g.position.y=y;w.g.updateMatrixWorld(true);w.pl.top=y+.02;}
  function tick(dt){
    const L=P.life,p=C.player&&C.player.pos;if(!L||!L.S.way||!p||g.mode&&g.mode!=="city"||Math.abs(p.x-P.x)>900||Math.abs(p.z-P.z)>900)return;
    tide(L,F.vaneTide(hour()));if((acc+=dt||0)<.25)return;const t=acc;acc=0;walk(L,t);if(P.watch)P.watch(L,P.now(),t);
  }
})(window.CBZ);
