(function(C){
  "use strict";
  const F=C.frontier;if(!F)return;
  // Two stories run here. The Executive's card is the Juniper start (Frontier
  // saves are stamped "exec", so the id stays); the Pilot is Gang City's own
  // airborne opening with its full aircraft list. The other prologues require
  // landmarks (the Apex, airport or cruise ship) that do not exist here.
  C.CONFIG.CITY_HITMAN_CAMPAIGN=false;
  const title=document.querySelector("#title .mode-city-only");
  if(title){
    title.querySelector(".hub-kicker").textContent="SIXTEEN TOWNS    /    ONE LIFE";
    title.querySelector(".logo").innerHTML='FRONT<span class="z">IER</span>';
    title.querySelector(".sub").textContent="Start in Juniper. Find a car, follow the signs and buy a piece of land. Open Atlas to name a town or build your first tower.";
    for(const b of title.querySelectorAll("#originSelect .origin-btn")){
      if(b.dataset.origin==="exec")b.querySelector("b").textContent="The Settler";
      else if(b.dataset.origin!=="pilot")b.style.setProperty("display","none","important");
    }
  }
  const survey=[
    ["Juniper East",236,-659,900,0],["Willow Corner",-241,-741,1800,1],["North Gate",42,-956,2300,2],
    ["Salt Flats West",2220,-658,1400,0],["Pinecrest Lodge",-42,-3070,3200,3],
    ["Westhaven Orchard",-2190,-742,1700,1],["Harbor View",42,1730,5000,2],
    ["Lantern Point",5150,1942,6500,0],["Mesa Heights",2358,1710,2500,3],["Coldwater Pass",-2250,-2942,2900,1]
  ];
  if(F.expanded)for(let i=8;i<F.places.length;i++){
    const [name,x,z]=F.places[i];
    survey.push([name+" Acres",x+114,z+45,1100+100*i,0]);
  }
  F.plots=survey.map(([label,x,z,price,side],i)=>({label,x,z,price,side,id:"survey-"+i}));
  const cash=n=>"$"+Math.round(n).toLocaleString("en-US");
  const dist=p=>Math.hypot(C.player.pos.x-p.x,C.player.pos.z-p.z);
  const note=s=>C.city.note(s,3);
  const pin=(x,z,label)=>{
    if(C.fullMap?.setWaypoint)C.fullMap.setWaypoint(x,z,label,{exact:true});
    else C.citySetWaypoint?.(x,z,label);
    F.pin={x,z,label};note("Route to "+label);
  };
  function forest(A){
    const rng=C.seedStream("frontier-groves"),trunk=new THREE.CylinderGeometry(.16,.27,1,6);
    const crown=new THREE.ConeGeometry(1,1,7);
    const tm=new THREE.MeshLambertMaterial({color:0x664838});
    const mat=new THREE.MeshLambertMaterial({color:0xffffff});
    const q=new THREE.Object3D(),colors=[0x2e624e,0x285341,0x426e45,0x587d46,0x426559];
    for(let i=-10;i<5;i++)for(let j=-12;j<10;j++){
      const points=[];
      const n=8+Math.floor(rng()*50);
      const ox=i*340+160,oz=j*340+140;
      for(let k=0;k<n;k++){
        const x=ox+310*(rng()-.5),z=oz+310*(rng()-.5),y=F.height(x,z);
        if(F.clearance(x,z)<40||y>260||F.coast(x,z)<50||x>1250||z<-3360)continue;
        points.push([x,y,z,5+rng()*10,colors[Math.floor(rng()*colors.length)]]);
      }
      if(!points.length)continue;
      const logs=new THREE.InstancedMesh(trunk,tm,points.length),leaves=new THREE.InstancedMesh(crown,mat,points.length*2);
      points.forEach(([x,y,z,h,color],k)=>{
        q.position.set(x,y+.18*h-1,z);q.scale.set(1,.42*h+2,1);q.updateMatrix();logs.setMatrixAt(k,q.matrix);
        for(let b=0;b<2;b++){
          const r=h*(b?.16:.23);
          q.position.y=y+h*(b?.75:.48);q.scale.set(r,h*.58,r);q.updateMatrix();
          leaves.setMatrixAt(k*2+b,q.matrix);leaves.setColorAt(k*2+b,new THREE.Color(color).multiplyScalar(b?1.15:1));
        }
      });
      logs.name="Frontier trunks";leaves.name="Frontier firs";A.root.add(logs,leaves);
    }
  }
  const buildOptions=[{floors:1,cost:450,title:"Cabin"},{floors:6,cost:5500,title:"Apartments"},{floors:24,cost:32000,title:"Skyscraper"}];
  function raise(p,k){
    if(p.building)return;
    const plan=buildOptions[k];if(!plan)return;
    const side=p.side,nx=[0,0,1,-1][side],nz=[1,-1,0,0][side];
    const n=plan.floors,w=n===1?14:26,d=n===1?12:24;
    const b=C.cityMakeBuilding(F.arena.root,p.x,p.z,w,d,n,n===1?0xe0b878:0xb4c7cd,side,
      {facade:n===1?"house":"office",stairs:true,dress:{style:n>6?"artdeco":"stone"}});
    if(!b)throw Error("No building returned");
    b.name=p.label+" "+plan.title;b.side=side;
    b.door={x:p.x-nx*(w/2-1.6),z:p.z-nz*(d/2-1.6),nx,nz};
    const lot={cx:p.x,cz:p.z,w:48,d:48,building:b,kind:"residence",i:700+F.plots.indexOf(p),j:0};
    if(n>1){
      C.cityLiftPick?.(b);
      C.cityLiftBuild?.(lot);
      if(!F.arena.elevatorLots.includes(lot))F.arena.elevatorLots.push(lot);
    }else C.cityHouse?.furnish(b,lot);
    p.building=b;
    C.markCollidersDirty?.();F.signs.forEach(f=>f());
  }
  F.construct=(p,k)=>{
    if(!F.plots.includes(p)||!buildOptions[k]||p.building||!C.cityZillow.isOwned(p.id)||dist(p)>46)return false;
    const plan=buildOptions[k],g=C.game;
    if(g.cash<plan.cost){note("Bring "+cash(plan.cost)+" in cash");return false;}
    raise(p,k);g.cash-=plan.cost;
    F.data.deeds[F.plots.indexOf(p)]=k;
    F.save();C.cityWorldCommit();C.cityHudDirty?.();note(plan.title+" complete");return true;
  };
  F.land=A=>{
    forest(A);
    F.plots.forEach((p,i)=>{
      const nx=[0,0,-1,1][p.side],nz=[-1,1,0,0][p.side];
      F.sign(A,p.x+nx*24,p.z+nz*24,Math.atan2(nx,nz),()=>p.label,()=>p.building?"BUILT  /  "+p.building.storeys+" FLOORS":"LAND   •   LOT "+(i+1),4);
      if(Number.isInteger(F.data.deeds[i]))raise(p,F.data.deeds[i]);
    });
  };
  const mayors=["Iris Grant","Raul Vega","June Park","Sam Ellis","Tessa Lin","Drew Costa","Ruth Snow","Leon West",
    "Hazel Banks","Jules Stone","Anton Hayes","Lena Cross","Marie Sol","Bill Sharp","Rita Cole","Cam Bell"];
  function citizens(){
    const rng=C.seedStream("frontier-mayors");
    for(const t of F.towns){
      const x=t.x+(t.id?8.2:12.5),z=t.z-(t.id?13:18);
      const p=C.cityMakePed(x,z,rng,{name:mayors[t.id],job:"Mayor of "+t.name,archetype:"resident",behavior:"wander",wealth:.85,aggr:.1});
      if(!p)continue;
      p.name=mayors[t.id];p.nameKnown=true;p.frontierMayor=t.id;
      t.mayor=p;F.arena.root.add(p.group);if(!C.cityPeds.includes(p))C.cityPeds.push(p);
    }
    for(const [x,z] of [[4100,1000],[4600,2700],[-4400,1500],[-4900,500],[6100,-900],[5500,300],[5000,1900],[0,1900],[2400,-700]]){
      let shore=z;while(F.coast(x,shore)>-12&&shore<z+1450)shore+=3;
      if(F.coast(x,shore)>-8)continue;
      const model=C.cityEcon.carByName("Speedboat");if(!model)continue;
      const car=C.cityMakeCar(x,shore,0,false,model,0);
      if(car){car.ai=false;car.v=car.baseV=0;car.road=null;}
    }
    const car=C.cityMakeCar(18,-692,Math.PI/2,false,C.cityEcon.carByName("Sedan"),0);
    if(car){car.ai=false;car.v=car.baseV=0;car.road=null;}
  }
  F.rename=(i,text)=>{
    const t=F.towns[i],s=String(text).replace(/[<>\x00-\x1f]/g,"").trim().slice(0,22);
    if(!s||!t||dist(t)>85)return false;
    F.data.names[i]=s;t.name=s;
    if(t.seat)t.seat.name=s;
    if(t.mayor)t.mayor.job="Mayor of "+s;
    if(t.site)t.site.name=s;
    if(t.region)t.region.name=s;
    F.save();F.signs.forEach(f=>f());return true;
  };
  function atlas(){
    const style=document.createElement("style");
    style.textContent=`
    #ft-open,#ft-atlas{font:600 14px system-ui;color:#fff9e4;background:#122c29f5;box-shadow:0 4px 24px #0004;pointer-events:auto;touch-action:manipulation}
    #ft-open{display:none;position:fixed;top:calc(env(safe-area-inset-top) + 7px);left:50%;transform:translateX(-50%);z-index:600;border:1px solid #e8d8ae80;border-radius:24px;padding:8px 16px;white-space:nowrap}
    #ft-atlas{inset:0;margin:auto;border:1px solid #72857e;border-radius:18px;width:min(420px,88vw);max-height:79dvh;overflow:auto;padding:16px;overscroll-behavior:contain;touch-action:pan-y}
    #ft-atlas::backdrop{background:#07171788}#ft-atlas h2{font:700 25px Georgia;margin:0 0 9px;color:#fff5ca}
    #ft-atlas h3{font-size:11px;letter-spacing:.15em;color:#ecc681;margin:18px 0 7px}
    #ft-atlas button,#ft-atlas input{font:600 14px system-ui;border:0;border-radius:8px;background:#23453f;color:#fff;padding:12px;margin:2px 0;width:100%;text-align:left;touch-action:manipulation}
    #ft-atlas input{font-size:16px;background:#f9f3dd;color:#102d29;box-sizing:border-box;user-select:text}
    #ft-atlas button:hover{background:#386255}#ft-atlas button.close{width:auto;float:right;padding:6px 13px;position:sticky;top:0}
    #ft-atlas p{line-height:1.45;margin:6px 0 12px;color:#c3d9ce}#ft-atlas canvas{position:static;width:100%;height:auto;display:block;border-radius:10px;margin-top:12px}`;
    document.head.append(style);
    const open=document.createElement("button"),panel=document.createElement("dialog");
    open.id="ft-open";panel.id="ft-atlas";document.body.append(open,panel);
    for(const el of [open,panel])for(const event of ["pointerdown","pointerup","touchstart","touchend","keydown","keyup"])el.addEventListener(event,e=>e.stopPropagation());
    function item(tag,label,fn){
      const el=document.createElement(tag);el.textContent=label;panel.append(el);
      if(fn)el.onclick=fn;return el;
    }
    const action=(label,fn)=>item("button",label,fn);
    function navigate(p,label){
      // Stop at the frontage rather than pinning an inaccessible building centre.
      if(p.id && typeof p.id==="string" && p.id.startsWith("survey-")){
        pin(p.x+[0,0,-23,23][p.side],p.z+[-23,23,0,0][p.side],label);
      }else pin(p.x,p.z,label);
      panel.close();
    }
    function render(){
      panel.replaceChildren();action("Done",()=>panel.close()).className="close";
      item("h2","Frontier");item("p",cash(C.game.cash)+" cash   ·   "+cash(C.game.cityBank||0)+" bank");
      const nearest=F.plots.slice().sort((a,b)=>dist(a)-dist(b))[0],Z=C.cityZillow;
      if(F.level>=3&&dist(nearest)<=46){
        const p=nearest,rec=Z.recById(p.id);
        item("h3",p.label.toUpperCase());
        if(!Z.isOwned(p.id))action("Buy land   ·   "+cash(Z.buyPriceOf(rec)),()=>{Z.buyByLot(rec.lot);render();});
        else if(!p.building)buildOptions.forEach(({title,cost,floors},k)=>action(title+"   ·   "+floors+"F   ·   "+cash(cost),()=>{if(F.construct(p,k))panel.close();}));
        else item("p",p.building.name+"   ·   "+p.building.storeys+" floors");
      }
      const cv=item("canvas","");cv.width=680;cv.height=420;
      const ct=cv.getContext("2d"),X=x=>310+x*.052,Y=z=>243+z*.052;
      for(let i=0;i<680;i+=3)for(let j=0;j<420;j+=3){
        const x=(i-310)/.052,z=(j-243)/.052;
        ct.fillStyle=F.coast(x,z)<0?"#184358":z< -2090?"#dce7e3":x>1450?"#c99c63":"#6e9267";ct.fillRect(i,j,3,3);
      }
      ct.lineWidth=3;ct.strokeStyle="#f8e6b2";
      for(const [x,z,u,v] of F.routes){ct.beginPath();ct.moveTo(X(x),Y(z));ct.lineTo(X(u),Y(v));ct.stroke();}
      function dot(x,z,r,color){ct.fillStyle=color;ct.beginPath();ct.arc(X(x),Y(z),r,0,Math.PI*2);ct.fill();}
      for(const t of F.towns){dot(t.x,t.z,8,"#122c29");ct.font="bold 16px system-ui";ct.lineWidth=4;ct.strokeStyle="#122c29";ct.textAlign="center";const labelY=Y(t.z)+(t.id%2?26:-14);
        ct.strokeText(t.name,X(t.x),labelY,94);ct.fillStyle="#fff";ct.fillText(t.name,X(t.x),labelY,94);}
      if(F.pin)dot(F.pin.x,F.pin.z,9,"#ff7d44");
      dot(C.player.pos.x,C.player.pos.z,7,"#ffda47");
      item("p","Gold marks your position. Pick a destination to set a waypoint. Visit a lot and reopen Atlas to buy or build.");
      const town=F.towns.find(t=>dist(t)<85);
      if(town){
        item("h3","TOWN REGISTER");
        item("p",town.mayor?.dead?"Mayor’s office vacant":"Mayor "+mayors[town.id]);
        const input=item("input","");input.value=town.name;input.maxLength=22;input.setAttribute("aria-label","Town name");
        action("Rename town",()=>{F.rename(town.id,input.value);render();});
      }
      const list=(section,places)=>{
        item("h3",section);
        places.sort((a,b)=>dist(a)-dist(b)).forEach(p=>{
          const d=dist(p);
          action(p.label+"   ·   "+(d>999?(d/1000).toFixed(1)+" km":Math.round(d)+" m"),()=>navigate(p,p.label));
        });
      };
      if(F.level>=3)list("LAND FOR SALE & DEEDS",F.plots.slice());
      list("TOWNS",F.towns.map(t=>({...t,label:t.name})));
      const sites=F.homes.map(l=>({x:l.cx,z:l.cz,label:l.building.name}));
      if(F.level>=5)sites.push({x:-2920,z:-2350,label:"Fort Brandt"});
      if(F.level>=6)for(const site of C.govComplexes||[])sites.push({x:site.cx,z:site.cz,label:site.def.name});
      list("LANDMARKS & HOMES",sites);
      item("h3","WORLD LAYERS");
      for(const c of F.costs)item("p",c.name+"   ·   "+c.ms+" ms to build   ·   "+c.colliders+" colliders");
    }
    open.onclick=()=>{document.exitPointerLock?.();render();panel.showModal();};
    let wait=0;
    C.onUpdateSorted(93.8,dt=>{
      if((wait-=dt)>0)return;wait=.24;
      const active=C.game.mode==="city"&&C.game.state==="playing";
      open.style.display=active?"block":"none";
      if(!active)return;
      if(F.pin&&dist(F.pin)<12)F.pin=null;
      const p=F.level>=3&&F.plots.find(t=>dist(t)<=46);
      open.textContent=p?"Lot · "+p.label:F.pin?"Atlas · "+Math.round(dist(F.pin))+" m":"Atlas";
    });
    document.addEventListener("keydown",e=>{
      if(e.code!=="KeyU" || e.repeat || e.target instanceof HTMLInputElement || C.game.mode!=="city" || C.game.state!=="playing")return;
      e.preventDefault();e.stopImmediatePropagation();
      if(panel.open)panel.close();else open.click();
    },true);
    F.open=()=>open.click();
  }
  F.life=()=>{
    let run=false;
    C.onUpdateSorted(48,()=>{
      if(C.game.mode!=="city"||C.game.state!=="playing"){run=false;return;}
      if(run)return;
      run=true;
      if(!F.towns.some(t=>t.mayor&&C.cityPeds.includes(t.mayor)))citizens();
    });
    atlas();
  };
})(window.CBZ);
