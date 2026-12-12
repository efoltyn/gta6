const labels={home:"Phone apps",stocks:"Trade one share",succession:"CEO succession",office:"Executive desk",tax:"City tax increase",homes:"Homes for sale",deed:"Purchased property",biz:"Business branches",estate:"Ivory Ridge Mansion",sleep:"Sleep in a rotated house"};
const subjects = ["home","stocks","succession","office","tax","homes","deed","biz","estate","sleep"].map(id=>({id,shot:id,label:labels[id],focus:"Gang City · Seed 90210"}));
async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = (keepCanvasOnly) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__pzsOverlay") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  let S = window.__pzsSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    CBZ.game.cash = 50000000;
    CBZ.game.cityBank = 50000000;
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (_) {} }
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__pzsOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__pzsSeq = { overlay };
  }

  CBZ.game.cash = 50000000;
  CBZ.game.cityBank = 50000000;
  const A = CBZ.city.arena;
  const ref = ((A && A.shopLots) || [])[0] || { cx: 0, cz: 0 };
  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set((ref.cx || 0) + 18, 0.2, (ref.cz || 0) + 18);
    if (CBZ.cam) { CBZ.cam.yaw = 0.6; CBZ.cam.pitch = -0.05; }
  }


  const subject = input.subject;
  const facts = {};
  const Ap = CBZ.phoneApps;


  if (CBZ.phoneClose) { try { CBZ.phoneClose(); } catch (_) {} }

  const id = subject.id;
  const lots=A.lots.filter(l=>l.outskirtsId);
  facts.parcels=lots.length;
  const co=CBZ.cityCompanies.list()[0];
  const sym=co && co.id.toUpperCase();
  if (id==="home") CBZ.phoneOpen("home");
  if (id==="stocks" || id==="succession") {
    if (id==="succession" && co) CBZ.citySucceedCompanyOwner(co);
    CBZ.phoneOpen(CBZ.stocks.tape?"stocks":"home");
    if (CBZ.stocks.tape && co) {


      facts.quote=CBZ.stocks.get(sym).price.toFixed(2);
      if(id==="stocks") {
        CBZ._phoneTap(112,453);
        facts.bought=CBZ.stocks.position(sym).qty;
        CBZ._phoneTap(335,453);
        facts.remaining=CBZ.stocks.position(sym).qty;
      }
    }
  }
  if (id==="tax") {
    const seat=CBZ.polity.list("city").find(r=>r.office);
    if(seat) {
      const holder=seat.office.holder;
      seat.office.holder=CBZ.officials?.PLAYER_SID || "player";
      try {facts.enacted=CBZ.gov.decree("taxUp").ok;} finally {seat.office.holder=holder;}
      facts.rate=seat.taxRate;
    }
    CBZ.phoneOpen(CBZ.stocks.tape?"stocks":"home");
    if (sym) facts.price=CBZ.stocks.get(sym)?.price;
  }
  if (id==="deed") {
    const item=Ap.zillowList("homes","desc")[0];
    const lot=item.rec.lot;
    facts.purchase=Ap.zillowBuy(item.id).ok;
    facts.sameLot=Ap.zillowGet(item.id).rec.lot===lot && CBZ.cityOwnsLot(lot);
    CBZ.phoneOpen("zillow");
    CBZ._phoneView({zTab:"homes",zSort:"desc"});
    CBZ._phoneTap(170,317);
  }
  if (id==="homes" || id==="biz") {
    CBZ.phoneOpen("zillow"); CBZ._phoneView({zTab:id,zSort:"desc"});
    const items=Ap.zillowList(id,"desc");
    facts.first=items[0]?.name;
  }
  for(let i=0;i<15;i++) CBZ.stepSim(1/30);
  await wait(400);
  if (id==="office") {
    const office=A.lots.find(l=>l.building?.execOffice)?.building.execOffice;
    if (office) {
      office.ensure();
      CBZ.player.pos.set(office.spawn.x,office.floorY+.1,office.spawn.z);
      for(let i=0;i<20;i++) CBZ.stepSim(1/30);
      CBZ.camera.position.set(office.desk.x+1.05,office.floorY+1.36,office.desk.z);
      CBZ.camera.lookAt(office.desk.x-.26,office.floorY+1.05,office.desk.z);
      facts.tickers=CBZ.stocks.list().length;
    }
  }
  if(id==="estate") {
    const lot=lots[0], x=lot?.cx ?? 288,z=lot?.cz ?? -805;
    facts.location=[x,z];
    const sign=z<A.center.z ? 1 : -1;
    CBZ.player.pos.set(x+16,.2,z+sign*20);
    for(let i=0;i<25;i++) CBZ.stepSim(1/30);
    CBZ.camera.position.set(x+13,8,z+sign*32); CBZ.camera.lookAt(x,3,z);
  }
  if(id==="sleep") {
    const P=CBZ.player;
    let e, bed, spot, hx, hz;
    const M=CBZ.metroCities.find(m=>m.plan.bldgs.some(b=>b.type==="house"&&Math.abs(Math.sin(2*b.rot))>.55));
    if (M) for (const [i,b] of M.plan.bldgs.entries()) {
      if (b.type!=="house" || !(Math.abs(Math.sin(2*b.rot))>.55)) continue;
      const t=CBZ.metroFabric.tileOfBuilding(M.plan,i);
      if (!t) continue;
      if(!t.built) CBZ.metroFabric.buildTile(M.plan,t);
      e=CBZ.metroHomes.buildNow(M,i);
      if(!e?.built?._house) continue;
      P.pos.set(e.Q.x,.2,e.Q.z);
      for (const [k,f] of e.built._house.floors.entries()) {
        // Observe the builder input independently of the interaction record.
        const drawn=new Map(), buildBed=CBZ.furnish.bed;
        CBZ.furnish.bed=function(x,y,z,yaw,opts) {
          const result=buildBed.apply(this,arguments);
          if (result.beds[0]) drawn.set(result.beds[0],{x,z,yaw});
          return result;
        };
        try {CBZ.fitoutBuildNow(e.built,k);} finally {CBZ.furnish.bed=buildBed;}
        const room=f.rooms.find(r=>r._bedRec);
        if(!room) continue;
        bed=room._bedRec;
        const piece=drawn.get(bed);
        if (!piece) { bed=null; continue; }
        spot=e.built.group.localToWorld(new THREE.Vector3(piece.x,0,piece.z));
        [hx,hz]=e.X.dir(Math.sin(piece.yaw),Math.cos(piece.yaw)); break;
      }
      if(bed) break;
    }
    if (!bed) return {ok:false,err:"No rotated mattress"};
    P.pos.set(spot.x+hz,bed.y,spot.z-hx);
    CBZ.propSleep(P,bed,{lieOnly:true,instant:true});
    for(let i=0;i<5;i++) CBZ.stepSim(1/30);
    CBZ.camera.position.set(spot.x+hz*1.6,bed.top+1.9,spot.z-hx*1.6);
    CBZ.camera.lookAt(spot.x,bed.top+.15,spot.z);
    facts.lying=!!P._propBed;
    facts.error=Math.hypot(bed.x-spot.x,bed.z-spot.z).toFixed(2);
  }
  const camera = CBZ.camera;
  camera.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  // HARNESS TRAP: capture the frame before a later simulation tick moves the camera.
  let frame=document.getElementById("marketFrame");
  if (!frame) {frame=document.createElement("img"); frame.id="marketFrame"; document.body.appendChild(frame);}
  frame.style.cssText="position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483646;pointer-events:none";
  frame.src=CBZ.renderer.domElement.toDataURL("image/png"); await frame.decode();

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:620px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:600px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  return {ok:true,metrics:facts,cam:camera.position.toArray()};
}
export default {
  id:"market-estates", title:"Gang City · Stocks and property",
  defaultBefore:"local", beforeLabel:"BEFORE", afterLabel:"AFTER",
  viewport:{width:1180,height:700},readyExpression:"window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams:{seed:90210},stageTimeoutMs:600000,subjects,stage:stageAll
};
