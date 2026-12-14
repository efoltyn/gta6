export default {
  id: "tenant-neck",
  title: "Gang City · Tenant character neck",
  description: "Close-up and full-body views of The Tenant protagonist in Gang City.",
  defaultBefore: "https://efoltyn.github.io/gta6/gang-city.html",
  viewport: { width: 1080, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  metrics: {
    bare: { label: "Bare cloth slots" },
    collarVisible: { label: "Collar visible" },
    repaired: { label: "Integrity repairs" },
  },
  subjects: [
    { id: "front-close", label: "Front close-up · neck & tank neckline", az: 0, el: 0.08, dist: 0.95, lookY: 1.46, pose: "idle" },
    { id: "threeq-close", label: "Three-quarter close-up · neck & shoulders", az: 0.62, el: 0.14, dist: 1.02, lookY: 1.45, pose: "idle" },
    { id: "side-close", label: "Side profile · neck & trap junction", az: 1.52, el: 0.06, dist: 1.0, lookY: 1.46, pose: "idle" },
    { id: "back-close", label: "Back close-up · nape & tank straps", az: 3.14, el: 0.14, dist: 1.02, lookY: 1.45, pose: "idle" },
    { id: "turned-nod", label: "Head turned & nodded · neck column", az: 0.55, el: 0.12, dist: 1.02, lookY: 1.46, pose: "turn" },
    { id: "look-up", label: "Head tilted back & turned · nape/throat", az: -0.75, el: 0.10, dist: 1.02, lookY: 1.46, pose: "up" },
    { id: "third-person", label: "Third-person rear-3/4 · in-game angle", az: 2.65, el: 0.28, dist: 2.35, lookY: 1.22, pose: "idle" },
    { id: "full-front", label: "Full body · front three-quarter", az: 0.42, el: 0.10, dist: 2.65, lookY: 0.98, pose: "idle" },
  ],
  stage: async function stage(input) {
    const C = window.CBZ, T = window.THREE, s = input.subject;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!window._tenantDiag) {
      C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      try { localStorage.clear(); } catch (e) {}
      document.querySelector('.mode-btn[data-mode="city"]')?.click();
      C.setCityOrigin?.("tenant", true);
      document.querySelector('.origin-btn[data-origin="tenant"]')?.click();
      document.getElementById("playBtn")?.click();
      const end = Date.now() + 180000;
      while (!(C.game.state === "playing" && (C.city?.arena || C.city)?.lots?.length)) {
        if (Date.now() > end) throw new Error("City boot timeout");
        await wait(250);
      }
      C.dayPhase?.(0.35);
      await wait(1200);
      window.requestAnimationFrame = () => 0;
      await wait(250);
      for (let i = 0; i < 90; i++) {
        C.hitstop = 0; C.slowmo = 0;
        C.stepSim(1 / 30);
      }
      // Move the Tenant out onto open sunlit ground so every angle has clear sightlines & real sunlight
      const arena = C.city?.arena || C.city;
      const road = arena?.roads?.filter((r) => r.len < 1500).sort((a, b) => b.len - a.len)[0];
      const ox = road ? road.x : (arena?.spawn?.x || 0);
      const oz = road ? road.z : (arena?.spawn?.z || 0);
      const oy = C.floorAt ? (C.floorAt(ox, oz) || 0) : 0;
      C.player.pos.set(ox, oy, oz);
      C.player.vy = 0;
      C.player.grounded = true;
      const ch = C.playerChar;
      ch.group.position.set(ox, oy, oz);
      ch.group.rotation.set(0, 0.4, 0);
      if (C.cam) C.cam.fp = false;
      ch.group.visible = true;
      C.skySync?.();
      const css = document.createElement("style");
      C.renderer.domElement.id = "tenantCanvas";
      css.textContent = "body * {visibility:hidden!important} #tenantCanvas {visibility:visible!important}";
      document.head.appendChild(css);
      window._tenantDiag = { render: C.renderer.render.bind(C.renderer) };
    }
    const ch = C.playerChar;
    ch.group.visible = true;
    if (C.cam) C.cam.fp = false;
    if (C.setPlayerVisible) C.setPlayerVisible(true);
    if (ch.body) ch.body.rotation.set(0, 0, 0);
    if (ch.neck) {
      if (s.pose === "turn") ch.neck.rotation.set(0.42, 0.72, 0.25);
      else if (s.pose === "up") ch.neck.rotation.set(-0.45, -0.55, -0.15);
      else ch.neck.rotation.set(0, 0, 0);
    }
    if (C.human?.faceLod) C.human.faceLod(ch, true);
    ch.group.updateMatrixWorld(true);

    const rootPos = ch.group.position.clone();
    const yaw = ch.group.rotation.y || 0;
    const ang = yaw + s.az;
    const look = new T.Vector3(rootPos.x, rootPos.y + s.lookY, rootPos.z);
    const cam = C.camera;
    cam.fov = 34;
    cam.aspect = input.width / input.height;
    cam.near = 0.02;
    cam.far = 400;
    const rH = s.dist * Math.cos(s.el);
    cam.position.set(look.x + Math.sin(ang) * rH, look.y + s.dist * Math.sin(s.el), look.z + Math.cos(ang) * rH);
    cam.lookAt(look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    if (!C.scene.background || (C.scene.background.isColor && C.scene.background.getHex() === 0)) {
      C.scene.background = new T.Color(0x9bc4e6);
    }
    C.skySync?.();

    C.renderer.setRenderTarget(null);
    window._tenantDiag.render(C.scene, cam);

    const col = ch.skinSlots?.collar?.[0];
    const audit = C.outfitIntegrityAudit ? C.outfitIntegrityAudit() : null;
    const bare = C.cityClothesBare ? C.cityClothesBare(ch) : -1;
    return {
      ok: true,
      outfitId: C.game?.cityOutfitId,
      clothesKey: ch._clothesKey,
      collarVisible: !!(col && col.visible),
      bare,
      repaired: audit?.repaired || 0,
      metrics: {
        bare,
        collarVisible: col && col.visible ? 1 : 0,
        repaired: audit?.repaired || 0,
      },
    };
  },
};
