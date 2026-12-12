const subjects=["Ivory Ridge Mansion","Foxglove Hall","Villa Solana"].flatMap((label,i)=>
  ["street","above"].map(view=>({id:view+i,shot:view+i,label,focus:view==="street"?"Approach from the front":"Road and property boundary"})));
subjects.push({id:"nearest",shot:"nearest",label:"Zillow · Homes",focus:"Lowest price and nearest first"});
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
  if(id==="nearest") {
    CBZ.phoneOpen("zillow"); CBZ._phoneView({zTab:"homes",zSort:"asc"});
    if(input.side==="after") CBZ._phoneTap(410,233);
    for(let i=0;i<18;i++) CBZ.stepSim(1/30);
    facts.sort=CBZ._phoneState().zSort;
    const homes=Ap.zillowList("homes",facts.sort);
    facts.meters=homes.slice(0,4).map(h=>h.dist);
    if(input.side==="after" && (facts.sort!=="nearest" || homes.some((h,i)=>i && h.dist<homes[i-1].dist)))
      return {ok:false,err:"Distance order failed"};
  } else {
    const lot=lots.find(l=>l.outskirtsId==="outer_"+id.slice(-1));
    if(!lot) return {ok:false,err:"Missing "+id+" roads "+A.roads.length+" metro "+A.roads.filter(r=>r.metro).length+" lots "+lots.length};
    const x=lot.yard?.x??lot.cx,z=lot.yard?.z??lot.cz;
    const nx=-lot.building.door.nx,nz=-lot.building.door.nz;
    facts.center=[Math.round(x),Math.round(z)];
    facts.plot=[lot.w,lot.d];
    CBZ.player.pos.set(x+nx*21+nz*15,.2,z+nz*21-nx*15);
    for(let i=0;i<25;i++) CBZ.stepSim(1/30);
    if(id.startsWith("above")) {
      CBZ.camera.position.set(x+nx*15,61,z+nz*15);
      CBZ.camera.lookAt(x+nx*6,0,z+nz*6);
    } else {
      CBZ.camera.position.set(x+nx*34+nz*11,8,z+nz*34-nx*11);
      CBZ.camera.lookAt(x,3,z);
    }
  }
  await wait(350);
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
  id:"estate-frontage", title:"Gang City · Estate frontage and nearest listings",
  defaultBefore:"local", beforeLabel:"BEFORE", afterLabel:"AFTER",
  viewport:{width:1180,height:700},readyExpression:"window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams:{seed:90210},stageTimeoutMs:600000,subjects,stage:stageAll
};
