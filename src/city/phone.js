/* ============================================================
   city/phone.js — THE PHONE IN YOUR HAND (Gang City, every player).

   OWNER: "PHONE ADDED TO GANG CITY SO PRES CAN SEE NEWS, AND THEN ALSO CALL
   PEOPLE AND THINGS AND DECLARE WAR OVER IN-GAME FAKE TWITTER ETC".

   WHAT WAS HERE. A DOM modal on [P]: a dark card listing NEWS & MESSAGES,
   CONTACTS, GIG WORK, SERVICES and DEMOLITION as HTML rows. It had no
   hotbar slot, no touch way in, nothing in your hand, and it stood down
   whenever the story campaign's own handset (campaign_ui.js) was live. So in
   ordinary Gang City you had a phone only if you knew to press P, and what
   opened was a settings-style panel, not a phone. That is why the owner
   thought there was none. It is deleted; the demolition card went because
   the detonator is already a cell in your hand (systems/helditems.js).

   NOW. A real handset, drawn in 3D, with its screen painted on a canvas:
     - The PHONE cell on the hotbar (tap it, or its digit, or P) takes it out.
       In first person it comes up in front of you in your right hand
       (helditems.js poses the hand under it, this file owns the handset); in
       third person the body holds it at the chest and the same handset is
       raised in front of the camera so you can read it.
     - Taking it out frees the cursor (CBZ.cityMenuOpen is on camera.js's
       pause-exemption list). Clicks and taps land ON the glass: a ray from
       the camera through the pointer hits the screen plane, its UV is the
       canvas pixel. Touches elsewhere still walk and look.
     - Drawing a gun puts it away (the held-item rule: one thing in the hand).
     - While it is up, nothing from the world's HUD sits on it: any touch
       button, verb chip or the wheel whose box crosses the handset is hidden
       (coverHud), the handset stands above the hotbar, and the voice on the
       line is drawn beside it (CBZ.phoneScreenRect, systems/speech.js).
   Apps: News, Calls (opens on the call log), Holler (city/holler_screen.js draws it), and the Map
   (which is the full map). The logic is city/phone_apps.js and city/holler.js; this file draws and
   routes input.

   KEYS: P take out / put away, Esc back (home: put away).

   PUBLIC: CBZ.phoneOpen(app?), CBZ.phoneClose(), CBZ.phoneToggle(),
   CBZ.phoneIsOpen(), CBZ.cityPhoneChip() (the hotbar cell),
   CBZ.cityOpenPhone / cityClosePhone (fullmap.js, campaign_ui.js),
   CBZ.phoneFpHold(vm, T) (helditems.js), CBZ.phoneBuildProp(kind),
   CBZ.phoneAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || typeof document === "undefined") return;
  const g = CBZ.game || (CBZ.game = {});
  const A = function () { return CBZ.phoneApps || null; };

  // ---------------------------------------------------------------- the device
  const BODY = { w: 0.072, h: 0.1435, d: 0.0085, r: 0.0095 };
  const GLASS = { w: 0.068, h: 0.136 };           // 1:2, the canvas's aspect; two millimetres of frame at the sides
  const CW = 512, CH = 1024;
  /* ON ITS SIDE (a telephone held flat has 390 px of height). The handset stood upright there, 125 px wide with letters of
     six pixels, and then "closer", with a third of it below the glass. It is TURNED now, whole, over the hotbar: 1024 by
     512, two columns. Every page keeps its own coordinates, 512 wide: what stood at the top is the left column, moved up
     by the status line it has no room for, and its list runs down both (listIn), or a page puts its second half on the
     right itself (right). WT, WB: where a column of rows starts and ends, in the page's own coordinates. */
  let WIDE = false, _ox = 0;
  const SHIFT = 62, WT = SHIFT + 6, WB = SHIFT + 484;
  // Live 3D CCTV feed viewport inside the Cams app (canvas pixels -> glass local)
  const CAM_VP = { x: 24, y: 214, w: 464, h: 274 };
  function phoneBackingScale() { return WIDE ? 1.25 : CBZ.deviceClass === "phone" ? 0.75 : 1; }

  let cv = null, ctx = null, tex = null, screenMat = null, cvScale = 1, lastClock = "";
  function ensureCanvas() {
    const sc = phoneBackingScale();
    const pw = Math.round((WIDE ? CH : CW) * sc), ph = Math.round((WIDE ? CW : CH) * sc);
    if (cv && ctx && tex) {
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw; cv.height = ph;
        cvScale = sc;
        tex.dispose(); tex.needsUpdate = true;        // (the driver's texture has the size it was made with)
      }
      if (screenMat && screenMat.map !== tex) { screenMat.map = tex; screenMat.needsUpdate = true; }
      if (VIEW && VIEW.userData && VIEW.userData.glass && VIEW.userData.glass.material && VIEW.userData.glass.material.map !== tex) {
        VIEW.userData.glass.material.map = tex;
        VIEW.userData.glass.material.needsUpdate = true;
      }
      return true;
    }
    cv = document.createElement("canvas"); cv.width = pw; cv.height = ph;
    cvScale = sc;
    ctx = cv.getContext("2d");
    if (!ctx) { cv = null; return false; }
    cv._cbzRead = "board";                       // (read, and painted again: core/texfree.js)
    tex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace != null) tex.colorSpace = THREE.SRGBColorSpace;   // core/renderer.js outputs sRGB
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
    if (!screenMat) {
      screenMat = new THREE.MeshBasicMaterial({ map: tex, fog: false, toneMapped: false });
      screenMat._shared = true;
    } else {
      screenMat.map = tex;
      screenMat.needsUpdate = true;
    }
    if (VIEW && VIEW.userData && VIEW.userData.glass && VIEW.userData.glass.material) {
      VIEW.userData.glass.material.map = tex;
      VIEW.userData.glass.material.needsUpdate = true;
    }
    return true;
  }
  function releaseCanvas() {
    if (CBZ.deviceClass !== "phone") return;
    if (tex) { try { tex.dispose(); } catch (e) {} }
    tex = null;
    if (screenMat) { screenMat.map = null; screenMat.needsUpdate = true; }
    if (VIEW && VIEW.userData && VIEW.userData.glass && VIEW.userData.glass.material) {
      VIEW.userData.glass.material.map = null;
      VIEW.userData.glass.material.needsUpdate = true;
    }
    if (cv) {
      try { cv.width = 1; cv.height = 1; } catch (e) {}
      cv = null; ctx = null;
    }
  }

  // the handset before the eye: a black slab, the glass inset on its face, two
  // side keys. Real size; the caller scales it.
  const GEO = {};
  function geos() {
    if (GEO.body) return GEO;
    // (round at its corners)
    const q = new THREE.Shape(), x = BODY.w / 2, y = BODY.h / 2, r = BODY.r, P = Math.PI;
    q.moveTo(x, -y + r); q.lineTo(x, y - r); q.absarc(x - r, y - r, r, 0, P / 2); q.lineTo(-x + r, y); q.absarc(-x + r, y - r, r, P / 2, P); q.lineTo(-x, -y + r); q.absarc(-x + r, -y + r, r, P, P * 1.5); q.lineTo(x - r, -y); q.absarc(x - r, -y + r, r, P * 1.5, P * 2);
    GEO.body = new THREE.ExtrudeGeometry(q, { depth: BODY.d, bevelEnabled: false, curveSegments: 6 }); GEO.body.translate(0, 0, -BODY.d / 2);
    GEO.body.parameters = { width: BODY.w, height: BODY.h, depth: BODY.d };
    GEO.glass = new THREE.PlaneGeometry(GLASS.w, GLASS.h);
    GEO.wide = new THREE.PlaneGeometry(GLASS.h, GLASS.w);
    GEO.key = new THREE.BoxGeometry(0.0016, 0.018, 0.003);
    GEO.lens = new THREE.BoxGeometry(0.026, 0.026, 0.0016);
    for (const k in GEO) GEO[k]._shared = true;
    return GEO;
  }
  function build() {
    ensureCanvas();
    const G = geos();
    const grp = new THREE.Group();
    grp.name = "phone_view";
    // (black whatever the hour: under a noon sky at nine hundred metres it was pale grey)
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x010102, fog: false }), keyMat = new THREE.MeshBasicMaterial({ color: 0x040507, fog: false });
    const body = new THREE.Mesh(G.body, bodyMat);
    grp.add(body);
    const glass = new THREE.Mesh(G.glass, screenMat.clone());
    glass.position.set(0, 0, BODY.d / 2 + 0.0002);
    grp.add(glass);
    const pw = (CAM_VP.w / CW) * GLASS.w, ph = (CAM_VP.h / CH) * GLASS.h;
    const cx = ((CAM_VP.x + CAM_VP.w / 2) / CW - 0.5) * GLASS.w;
    const cy = (0.5 - (CAM_VP.y + CAM_VP.h / 2) / CH) * GLASS.h;
    const fm = new THREE.MeshBasicMaterial({ color: 0x0b1016, fog: false, toneMapped: false, transparent: true, depthWrite: false });
    const camFeed = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), fm);
    camFeed.position.set(cx, cy, BODY.d / 2 + 0.00055);
    camFeed.visible = false;
    grp.add(camFeed);
    const k1 = new THREE.Mesh(G.key, keyMat); k1.position.set(BODY.w / 2 + 0.0006, 0.03, 0); grp.add(k1);
    const k2 = new THREE.Mesh(G.key, keyMat); k2.position.set(-BODY.w / 2 - 0.0006, 0.035, 0); grp.add(k2);
    const lens = new THREE.Mesh(G.lens, keyMat); lens.position.set(-0.016, 0.052, -BODY.d / 2 - 0.0007); grp.add(lens);
    grp.userData.glass = glass; grp.userData.body = body; grp.userData.camFeed = camFeed; grp.userData.keys = [k1, k2];
    grp.traverse(function (o) {
      o.castShadow = false; o.receiveShadow = false;
      // drawn after the world (the depth clear in first person, depthTest off
      // in third), never culled, never fogged
      o.frustumCulled = false;
      if (o.material) { o.material.transparent = true; o.material.depthWrite = o !== camFeed; }
      o.renderOrder = o === camFeed ? 1005 : (o === glass ? 1004 : 1003);
    });
    return grp;
  }
  // the glass and the live picture on it, for the way the handset is held (it is turned to the left: its foot is on the right)
  function orient(v) {
    const gl = v.userData.glass, cf = v.userData.camFeed; gl.geometry = WIDE ? GEO.wide : GEO.glass; gl.rotation.z = WIDE ? -Math.PI / 2 : 0;
    for (const k of v.userData.keys) k.visible = !WIDE;
    if (cf) {
      const x = CAM_VP.x + CAM_VP.w / 2, y = CAM_VP.y + CAM_VP.h / 2; cf.rotation.z = gl.rotation.z;
      if (WIDE) cf.position.set((0.5 - (y - SHIFT) / CW) * GLASS.w, -(x / CH - 0.5) * GLASS.h, cf.position.z);
      else cf.position.set((x / CW - 0.5) * GLASS.w, (0.5 - y / CH) * GLASS.h, cf.position.z);
    }
  }
  function setWide(w) { if (w === WIDE) return; WIDE = w; ST.dirty = true; if (cv) ensureCanvas(); if (VIEW) orient(VIEW); }
  let VIEW = null;
  // (a cockpit is drawn after the world and over it, by a camera of its own: a handset on the world's camera was behind the dash)
  function lens() { return (CBZ.cockpitLens && CBZ.cockpitLens()) || CBZ.camera; }
  function view() {
    if (VIEW) { const c = lens(); if (c && VIEW.parent !== c) c.add(VIEW); return VIEW; }
    VIEW = build(); orient(VIEW);
    VIEW.visible = false;
    if (lens()) lens().add(VIEW);
    return VIEW;
  }
  function syncCamFeed(cam) {
    const F = CBZ.cctvPhoneFeed || null;
    if (ST.open && cam && F) {
      const v = view();
      const cf = v && v.userData && v.userData.camFeed;
      if (cf) {
        const mat = F.material();
        if (mat && cf.material !== mat) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.fog = false;
          cf.material = mat;
        }
        const fp = fpActive() && ST.fpFrame >= ST.frame - 2;
        if (cf.material && cf.material.depthTest !== fp) { cf.material.depthTest = fp; cf.material.needsUpdate = true; }
        F.setCam(cam);
        if (!F.isFresh()) { try { F.renderNow(cam); } catch (e) {} }
        cf.visible = true;
      }
      return;
    }
    if (VIEW && VIEW.userData && VIEW.userData.camFeed) VIEW.userData.camFeed.visible = false;
    if (F) { try { F.setCam(null); } catch (e) {} }
  }
  // the one his body holds in third person: the telephone everybody has
  // (city/carryitems.js), what is on the glass live
  CBZ.phoneBuildProp = function () {
    const m = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, { kind: "phone", hand: 1, screen: "off", shell: 0x101216 }); if (!m) return null;
    ensureCanvas(); const G = geos(), glass = new THREE.Mesh(G.glass, screenMat); glass.scale.set(0.0665 / GLASS.w, 0.1425 / GLASS.h, 1); glass.position.z = 0.0054; glass.userData.dynamic = true; m.add(glass);
    return m;
  };

  // ---------------------------------------------------------------- state
  const ST = { open: false, app: "home", tradeQty: 1, sSel: null, sPicker: false, sFilter: "Public", sIndustry: "", sReturn: 0,
    callList: "", chatN: -1, arrestTarget: null, scroll: { call: 0, news: 0, calls: 0, arrests: 0, social: 0, stocks: 0, zillow: 0, carvana: 0, cams: 0, rounds: 0, chat: 0, gang: 0 },
    maxScroll: { news: 0, calls: 0, arrests: 0, social: 0, stocks: 0, zillow: 0, carvana: 0, cams: 0, rounds: 0, chat: 0, gang: 0 },
    zTab: "all", zSort: "asc", zSel: null, cTab: "cars", cSort: "asc", cSel: null,
    camTab: "owned", camId: null,
    hits: [], dirty: true, paintT: 0, toast: null, toastOk: false, toastUntil: 0, fpFrame: -9, frame: 0, buzzUntil: 0, ringT: 0, opens: 0, taps: 0 };

  function playing() { return g.mode === "city" && g.state === "playing"; }
  function campaignLive() {
    try { const c = CBZ.campaignPhoneChip ? CBZ.campaignPhoneChip() : null; return !!(c && c.available); } catch (e) { return false; }
  }
  function fpActive() { return !!(CBZ.fps && CBZ.fps.active); }

  // ---------------------------------------------------------------- open / close
  /* AT THE WHEEL OR THE STICK, THE PHONE IS LOOKED AT FROM THE SEAT. It comes up and the eye goes in behind the glass; it goes
     down and the eye goes back out, if it was out before. (A motorcycle, or a car nobody can sit in: it stays outside.) */
  let seat = "";
  function eyeIn() {
    const P = CBZ.player; seat = "";
    if (P._aircraft) { if (CBZ.cockpitSetView && !CBZ.cockpitViewActive() && CBZ.cockpitSetView(true)) seat = "air"; else if (CBZ.cockpitSetView && !CBZ.cockpitViewActive()) CBZ.cockpitSetView(false); }
    else if (P.driving && CBZ.carFpSeat && !CBZ.carFpActive() && CBZ.carFpSeat()) seat = "car";
  }
  function eyeOut() {
    if (seat === "air") CBZ.cockpitSetView(false); else if (seat === "car") CBZ.carFpSetView(false);
    seat = "";
  }
  function open(app, opts) {
    if (!playing() || campaignLive()) return false;
    const P = CBZ.player;
    if (!P || P.dead) return false;
    if (CBZ.fullMap && CBZ.fullMap.active && CBZ.fullMap.close) { try { CBZ.fullMap.close(false); } catch (e) {} }
    if (CBZ.cityMenuOpen && !ST.open) return false;
    layout(); if (!ensureCanvas()) return false;
    // into the hand: the held-item rule puts a drawn gun away. Behind the wheel
    // the hands stay on it and the handset is just raised to the eye.
    ST.inHand = false;
    if (CBZ.heldItem && !P.driving) {
      try { ST.inHand = CBZ.heldItem.current() === "phone" || !!CBZ.heldItem.select("phone"); } catch (e) { ST.inHand = false; }
      if (!ST.inHand) return false;                 // cuffed: nothing comes out of the pocket
    }
    if (!ST.open) eyeIn();
    ST.open = true; ST.opens++;
    CBZ.cityMenuOpen = true;
    if (document.body && document.body.classList) document.body.classList.add("city-phone-up");
    barReadT = 0; coverT = 0;
    if (CBZ.keys) for (const k in CBZ.keys) CBZ.keys[k] = false;
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
    const Ap = A();
    if (app && app !== ST.app) ST.toast = null;
    ST.inviting = app === "calls" && !!opts?.invite;
    if (ST.inviting) {
      ST.scroll.calls = 0;
      if (Ap?.conv?.()?.state === "done") Ap.hangup();
    }
    if (app) ST.app = app;
    if (app === "thread") { ST.thread = typeof opts === "string" ? opts : ST.thread; if (CBZ.messagesScreen) CBZ.messagesScreen.clear(); if (!ST.thread || !CBZ.messages) ST.app = "threads"; else if (!CBZ.touchMode) ST.typeSoon = true; }
    if (/^(chat|gang)$/.test(ST.app) && !(CBZ.gangChat && CBZ.gangChat.has())) ST.app = "home";
    if (ST.app !== "home" && Ap && Ap.markRead) Ap.markRead(ST.app);
    if (ST.app === "chat") { CBZ.gangChat.read(); ST.chatN = -1; }
    ST.dirty = true;
    readBar(); layout();                            // (which way it is held, before anything is drawn on it)
    paint();
    if (CBZ.sfx) { try { CBZ.sfx("switch", { volume: 0.25, pitch: 1.4 }); } catch (e) {} }
    return true;
  }
  function close(relock) {
    if (!ST.open) return false;
    ST.open = false; ST.arrestTarget = null; stopType(); eyeOut();
    CBZ.cityMenuOpen = false;
    if (document.body && document.body.classList) document.body.classList.remove("city-phone-up");
    RECT = null;
    uncoverAll();
    if (CBZ.heldItem && CBZ.heldItem.current && CBZ.heldItem.current() === "phone") { try { CBZ.heldItem.clear(); } catch (e) {} }
    syncCamFeed(null);
    if (VIEW) VIEW.visible = false;
    ST.drag = null;
    if (CBZ.isMobileDevice) { clearThumbCache(); if (CBZ.hollerScreen) CBZ.hollerScreen.clear(); }
    releaseCanvas();
    if (relock !== false && CBZ.requestLock && g.state === "playing" && !CBZ.touchMode && !(CBZ.fullMap && CBZ.fullMap.active)) {
      try { CBZ.requestLock(); } catch (e) {}
    }
    return true;
  }
  function toggle(app) { return ST.open ? close() : open(app); }
  CBZ.phoneOpen = open;
  CBZ.phoneClose = function () { return close(); };
  CBZ.phoneToggle = function () { return toggle(); };
  CBZ.phoneIsOpen = function () { return ST.open; };
  CBZ.cityOpenPhone = function (app) { return open(app); };
  CBZ.cityClosePhone = function () { return close(false); };     // fullmap.js: the map takes the screen
  CBZ.cityPhoneChip = function () {
    const Ap = A();
    // the LED is for people: a missed call, a text, a call ringing now. News
    // and the feed only badge their own tiles on the home screen.
    let u = false;
    try { const n = Ap && Ap.unread(); u = !!n && (n.calls > 0 || n.messages > 0 || !!Ap.ringing()); } catch (e) { u = false; }
    return { on: true, available: playing() && !campaignLive(), open: ST.open, unread: u, buzz: Date.now() < ST.buzzUntil };
  };

  // ---------------------------------------------------------------- drawing
  const C = {
    bg0: "#0d1117", bg1: "#1a2130", text: "#eef2f7", dim: "#8d97a8", line: "rgba(255,255,255,.07)",
    red: "#ff4f4a", green: "#33c46b", blue: "#3d8bff", amber: "#ffb43d", card: "rgba(255,255,255,.05)",
  };
  const HEAD_Y = 118, BAR_Y = 966;              // content runs between the header and the home bar
  function font(px, w) { ctx.font = (w || "600") + " " + px + "px -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"; }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function lines(text, maxW, max) {
    const words = String(text || "").split(/\s+/), out = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
      const t = cur ? cur + " " + words[i] : words[i];
      if (ctx.measureText(t).width > maxW && cur) {
        out.push(cur); cur = words[i];
        if (out.length === max) { cur = ""; break; }
      } else cur = t;
      // News can include player-entered names wider than a whole column.
      if (max === Infinity && cur === words[i] && ctx.measureText(cur).width > maxW) {
        let part = "";
        for (const ch of cur) {
          if (part && ctx.measureText(part + ch).width > maxW) {
            out.push(part); part = "";
          }
          part += ch;
        }
        cur = part;
      }
    }
    if (cur && out.length < max) out.push(cur);
    return out;
  }
  let _clipTop = HEAD_Y;
  function hit(x, y, w, h, fn, clip, word) {
    const ct = typeof clip === "number" ? clip : (clip ? _clipTop : 0);
    if (clip && (y + h < ct || y > _clipBot)) return;
    if (clip && _clipBot < BAR_Y) h = Math.min(h, _clipBot - y);      // (a list over buttons ends where it ends)
    ST.hits.push({ x: x + _ox, y: y, w: w, h: h, fn: fn, clip: !!clip, clipTop: ct, clipBot: _clipBot, word: word || null });
  }
  function clockText() { return CBZ.clock ? CBZ.clock.text() : ""; }       // the game's one clock (core/daynight.js)
  function statusBar() {
    if (WIDE) return;
    font(26, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(clockText(), 40, 38);
    // signal + battery, drawn, no glyph fonts
    for (let i = 0; i < 4; i++) { ctx.fillRect(400 + i * 9, 46 - (i + 1) * 5, 6, (i + 1) * 5); }
    ctx.strokeStyle = C.text; ctx.lineWidth = 2; rr(444, 28, 38, 20, 5); ctx.stroke();
    ctx.fillRect(448, 32, 26, 12); ctx.fillRect(484, 34, 3, 8);
  }
  function header(title, onBack) {
    let z = 36; font(z, "800"); while (z > 22 && ctx.measureText(title).width > CW - 150) font(--z, "800");
    ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(title, CW / 2, 86);
    // back chevron
    ctx.strokeStyle = C.blue; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(50, 72); ctx.lineTo(34, 86); ctx.lineTo(50, 100); ctx.stroke();
    hit(0, 56, 120, 64, onBack || function () { goHome(); });
  }
  // the right-hand column, for what is no list
  function right(fn) { if (!WIDE) { fn(); return; } ctx.save(); ctx.translate(CW, 0); _ox = CW; try { fn(); } finally { ctx.restore(); _ox = 0; } }
  function homeBar() {
    if (WIDE) {
      ctx.fillStyle = "rgba(255,255,255,.75)"; rr(CW - 60, SHIFT + 498, 120, 7, 4); ctx.fill();
      hit(CW - 66, SHIFT + 488, 132, 24, function () { if (ST.app === "home") close(); else goHome(); }); return;
    }
    ctx.fillStyle = "rgba(255,255,255,.75)";
    rr(CW / 2 - 80, 990, 160, 9, 5); ctx.fill();
    hit(CW / 2 - 150, 970, 300, 54, function () { if (ST.app === "home") close(); else goHome(); });
  }
  function goHome() { ST.inviting = false; ST.app = "home"; ST.zSel = null; ST.cSel = null; ST.sSel = null; ST.sPicker = false; ST.dirty = true; }
  function setApp(a) {
    ST.arrestTarget = null;
    if (a === "social" && CBZ.hollerScreen) CBZ.hollerScreen.open(CBZ.holler && CBZ.holler.live().on ? "live" : "home");
    ST.toast = null; ST.app = a; ST.scroll[a] = 0; ST.zSel = null; ST.cSel = null; ST.sSel = null; ST.sPicker = false; ST.dirty = true;
    const Ap = A(); if (Ap && Ap.markRead) Ap.markRead(a);
    if (a === "chat" && CBZ.gangChat) { CBZ.gangChat.read(); ST.chatN = -1; }
  }
  // (is it up, and on what)
  CBZ.phoneOn = function (app, id) { return ST.open && (!app || ST.app === app) && (id == null || ST.thread === id); };
  // a text has come: it shakes once and its light goes
  CBZ.phoneBuzz = function () { if (!playing() || campaignLive()) return; ST.buzzUntil = Date.now() + 900; ST.dirty = true; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); if (CBZ.sfx) try { CBZ.sfx("switch", { volume: 0.3, pitch: 0.7 }); } catch (e) {} };
  // one line over whatever is on the glass
  function toastOver() { if (!ST.toast) return; font(23, "700"); const L = lines(ST.toast, CW - 110, 2), h = L.length * 30 + 26, y = (WIDE ? WB : BAR_Y - 90) - h - 10; ctx.fillStyle = "#2b3547"; rr(28, y, CW - 56, h, 18); ctx.fill(); ctx.fillStyle = ST.toastOk ? C.text : "#ffb4a2"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; L.forEach(function (l, i) { ctx.fillText(l, CW / 2, y + 28 + i * 30); }); }
  function showToast(msg, ok) {
    ST.toast = msg; ST.toastOk = !!ok; ST.toastUntil = (ST.clock || 0) + 3.6; ST.dirty = true;
  }
  function badge(x, y, n) {
    if (!(n > 0)) return;
    const s = n > 99 ? "99" : String(n);
    font(22, "800");
    const w = Math.max(34, ctx.measureText(s).width + 16);
    ctx.fillStyle = C.red; rr(x - w / 2, y - 17, w, 34, 17); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s, x, y + 1);
  }
  // whoever has a face shows it (city/holler_screen.js head); the others their first letter
  function face(x, y, r, id, name, color) { const K = CBZ.folks, acc = K && id && K.ofLine(id), a = acc && K.of(acc); if (a && /^(?:person|player|you|ruler)$/.test(a.kind) && CBZ.hollerScreen) CBZ.hollerScreen.head(UI, x, y, r, a); else avatar(x, y, r, name, color); }
  function avatar(x, y, r, name, color) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    font(Math.round(r * 0.95), "800"); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(name || "?").replace(/^(General|President|King|Queen|Prime Minister|Chancellor|Emir|Sultan)\s+/i, "").charAt(0).toUpperCase(), x, y + 2);
  }

  // ---- the app icons: drawn shapes, one per app
  function iconNews(x, y, s) {
    ctx.fillStyle = "#e9edf2"; rr(x + s * 0.2, y + s * 0.22, s * 0.6, s * 0.56, s * 0.06); ctx.fill();
    ctx.fillStyle = C.red; ctx.fillRect(x + s * 0.27, y + s * 0.3, s * 0.46, s * 0.1);
    ctx.fillStyle = "#9aa3b2";
    for (let i = 0; i < 4; i++) ctx.fillRect(x + s * 0.27, y + s * (0.47 + i * 0.07), s * (i === 3 ? 0.3 : 0.46), s * 0.035);
  }
  function iconCalls(x, y, s) {
    ctx.save(); ctx.translate(x + s / 2, y + s / 2); ctx.rotate(-0.75);
    ctx.fillStyle = "#fff";
    rr(-s * 0.28, -s * 0.07, s * 0.56, s * 0.14, s * 0.05); ctx.fill();
    rr(-s * 0.3, -s * 0.06, s * 0.13, s * 0.2, s * 0.05); ctx.fill();
    rr(s * 0.17, -s * 0.06, s * 0.13, s * 0.2, s * 0.05); ctx.fill();
    ctx.restore();
  }
  function iconMessages(x, y, s) {
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(x + s * 0.5, y + s * 0.47, s * 0.31, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + s * 0.27, y + s * 0.6); ctx.lineTo(x + s * 0.22, y + s * 0.8); ctx.lineTo(x + s * 0.45, y + s * 0.69); ctx.closePath(); ctx.fill();
  }
  function iconHoller(x, y, s) {
    // a shout: a mouth, and what goes out of it
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x + s * 0.3, y + s * 0.5, s * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = s * 0.075; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x + s * 0.3, y + s * 0.5, s * (0.22 + i * 0.14), -0.72, 0.72); ctx.stroke(); }
  }
  function iconMap(x, y, s) {
    ctx.fillStyle = "#f3e7c9";
    ctx.beginPath(); ctx.moveTo(x + s * 0.18, y + s * 0.26); ctx.lineTo(x + s * 0.4, y + s * 0.2); ctx.lineTo(x + s * 0.6, y + s * 0.26);
    ctx.lineTo(x + s * 0.82, y + s * 0.2); ctx.lineTo(x + s * 0.82, y + s * 0.74); ctx.lineTo(x + s * 0.6, y + s * 0.8);
    ctx.lineTo(x + s * 0.4, y + s * 0.74); ctx.lineTo(x + s * 0.18, y + s * 0.8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(x + s * 0.55, y + s * 0.44, s * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + s * 0.47, y + s * 0.47); ctx.lineTo(x + s * 0.55, y + s * 0.62); ctx.lineTo(x + s * 0.63, y + s * 0.47); ctx.fill();
  }
  function iconZillow(x, y, s) {
    // Crisp pitched house + bold Z roofline
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.50, y + s * 0.18);
    ctx.lineTo(x + s * 0.84, y + s * 0.46);
    ctx.lineTo(x + s * 0.76, y + s * 0.46);
    ctx.lineTo(x + s * 0.76, y + s * 0.80);
    ctx.lineTo(x + s * 0.24, y + s * 0.80);
    ctx.lineTo(x + s * 0.24, y + s * 0.46);
    ctx.lineTo(x + s * 0.16, y + s * 0.46);
    ctx.closePath();
    ctx.fill();
    // Stylized Z cutout inside the house
    ctx.strokeStyle = "#0f62fe"; ctx.lineWidth = Math.max(4, s * 0.075); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.36, y + s * 0.46);
    ctx.lineTo(x + s * 0.64, y + s * 0.46);
    ctx.lineTo(x + s * 0.36, y + s * 0.69);
    ctx.lineTo(x + s * 0.64, y + s * 0.69);
    ctx.stroke();
  }
  function iconCarvana(x, y, s) {
    // Sleek coupe silhouette + glowing cyan wheel arches
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.16, y + s * 0.64);
    ctx.lineTo(x + s * 0.20, y + s * 0.48);
    ctx.lineTo(x + s * 0.34, y + s * 0.34);
    ctx.lineTo(x + s * 0.64, y + s * 0.34);
    ctx.lineTo(x + s * 0.80, y + s * 0.48);
    ctx.lineTo(x + s * 0.86, y + s * 0.56);
    ctx.lineTo(x + s * 0.86, y + s * 0.66);
    ctx.lineTo(x + s * 0.16, y + s * 0.66);
    ctx.closePath();
    ctx.fill();
    // Windshield cutout
    ctx.fillStyle = "#0097b8";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.36, y + s * 0.39);
    ctx.lineTo(x + s * 0.61, y + s * 0.39);
    ctx.lineTo(x + s * 0.72, y + s * 0.49);
    ctx.lineTo(x + s * 0.28, y + s * 0.49);
    ctx.closePath();
    ctx.fill();
    // Wheels
    ctx.fillStyle = "#0e2a38";
    ctx.beginPath(); ctx.arc(x + s * 0.31, y + s * 0.67, s * 0.095, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + s * 0.70, y + s * 0.67, s * 0.095, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#bfefff";
    ctx.beginPath(); ctx.arc(x + s * 0.31, y + s * 0.67, s * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + s * 0.70, y + s * 0.67, s * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  function iconCams(x, y, s) {
    // Crisp security bullet camera + dark glass lens + glowing red REC dot
    ctx.save();
    // Subtle inner lens frame
    ctx.strokeStyle = "rgba(127,224,165,0.35)"; ctx.lineWidth = Math.max(2, s * 0.03);
    rr(x + s * 0.12, y + s * 0.14, s * 0.76, s * 0.72, s * 0.14); ctx.stroke();
    // Wall bracket & arm
    ctx.fillStyle = "#9fb0c2";
    ctx.fillRect(x + s * 0.18, y + s * 0.48, s * 0.08, s * 0.24);
    ctx.fillRect(x + s * 0.24, y + s * 0.56, s * 0.16, s * 0.07);
    // Camera housing (angled slightly downward)
    ctx.translate(x + s * 0.54, y + s * 0.47);
    ctx.rotate(0.24);
    ctx.fillStyle = "#f2f5f7";
    rr(-s * 0.24, -s * 0.12, s * 0.42, s * 0.23, s * 0.05); ctx.fill();
    // Sun shield overhang
    ctx.fillStyle = "#d4dde6";
    ctx.fillRect(-s * 0.24, -s * 0.15, s * 0.48, s * 0.05);
    // Lens hood & glass
    ctx.fillStyle = "#141c24";
    ctx.fillRect(s * 0.16, -s * 0.09, s * 0.10, s * 0.17);
    ctx.fillStyle = "#2dd4bf";
    ctx.beginPath(); ctx.arc(s * 0.23, 0, s * 0.042, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Red REC indicator top-right inside frame
    ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.arc(x + s * 0.75, y + s * 0.27, s * 0.068, 0, Math.PI * 2); ctx.fill();
  }
  // ---- ROUNDS: who pays you, what is waiting, who is in trouble (city/racket.js) --
  function rounds() { try { return CBZ.cityRacketBook ? CBZ.cityRacketBook() : { stores: 0, owed: 0, trib: 0, trouble: 0, rows: [] }; } catch (e) { return { stores: 0, owed: 0, trib: 0, trouble: 0, rows: [] }; } }
  function iconRounds(x, y, s) {                         // an envelope
    ctx.fillStyle = "#f1e3c0"; rr(x + s * 0.17, y + s * 0.29, s * 0.66, s * 0.44, 6); ctx.fill();
    ctx.strokeStyle = "#6b4a14"; ctx.lineWidth = 6; ctx.beginPath();
    ctx.moveTo(x + s * 0.2, y + s * 0.33); ctx.lineTo(x + s * 0.5, y + s * 0.55); ctx.lineTo(x + s * 0.8, y + s * 0.33); ctx.stroke();
  }
  const ROUND_INK = { robbed: "#ff5b4f", owed: "#ffb84d", wavering: "#ff8a5c", short: "#ffb84d", ready: "#7fe0a5", quiet: "#8a93a3" };
  function drawRounds() {
    header("Rounds");
    const B = rounds(), cash = function (n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); };
    if (!B.rows.length) { list("rounds", [emptyRow("No payments")]); return; }
    const rows = [function (y) {
      font(46, "800"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(cash(B.owed), 32, y + 14);
      font(24, "500"); ctx.fillStyle = C.dim; ctx.fillText("waiting on your round  ·  " + cash(B.trib) + " a day", 32, y + 68);
      return 118;
    }];
    for (const r of B.rows) rows.push(function (y) {
      const h = 112, ink = ROUND_INK[r.state] || C.dim;
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(44, y + 36, 9, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      font(30, "700"); ctx.fillStyle = C.text; ctx.fillText(lines(r.name, CW - 210, 1)[0] || r.name, 68, y + 18);
      font(23, "500"); ctx.fillStyle = C.dim; ctx.fillText(r.owner + (r.town ? ", " + r.town : ""), 68, y + 54);
      font(23, "600"); ctx.fillStyle = ink; ctx.fillText(r.line, 68, y + 80);
      font(26, "700"); ctx.fillStyle = C.dim; ctx.textAlign = "right"; ctx.fillText(cash(r.trib) + "/day", CW - 30, y + 20);
      ctx.fillStyle = C.line; ctx.fillRect(32, y + h - 1, CW - 64, 2);
      // a tap sets the route there: the door, or the man himself while he runs
      hit(0, y, CW, h, function () {
        const run = r.state === "robbed" && CBZ.cityThief ? CBZ.cityThief.live().filter(function (q) { return q.lot === r.lot; })[0] : null;
        const at = run ? run.last : r;
        if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(at.x, at.z, run ? "Thief, last seen" : r.name, { exact: true }); } catch (e) {} }
        if (CBZ.city && CBZ.city.note) CBZ.city.note("GPS set: " + (run ? "the thief" : r.name) + ".", 1.8);
      }, true);
      return h;
    });
    list("rounds", rows);
  }

  function drawHome() {
    const Ap = A();
    const un = Ap ? Ap.unread() : { news: 0, calls: 0, messages: 0, social: 0 };
    const ownCams = Ap && Ap.camsOwnedCount ? Ap.camsOwnedCount() : 0;
    ctx.save(); if (WIDE) ctx.translate(0, 110);
    font(94, "300"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(clockText(), CW / 2, 168);
    let d = 0; try { d = CBZ.worldDay ? CBZ.worldDay() | 0 : 0; } catch (e) {}
    font(26, "500"); ctx.fillStyle = C.dim; ctx.fillText("Day " + (d + 1), CW / 2, 236);
    if (Ap && Ap.zillowWallet && Ap.fmtMoney) {
      const w = Ap.zillowWallet();
      font(21, "700"); ctx.fillStyle = "#7fe0a5";
      ctx.fillText("Cash " + Ap.fmtMoney(w.cash) + "  ·  Bank " + Ap.fmtMoney(w.bank), CW / 2, 274);
    }
    ctx.restore();
    const tiles = [
      { id: "news", label: "News", col: "#b3261e", icon: iconNews, n: un.news },
      { id: "calls", label: "Calls", col: C.green, icon: iconCalls, n: un.calls },
      { id: "threads", label: "Messages", col: C.blue, icon: iconMessages, n: un.messages },
      { id: "social", label: "Holler", col: "#ff5a36", icon: iconHoller, n: un.social },
      { id: "map", label: "Map", col: "#2f6b4f", icon: iconMap, n: 0 },
      { id: "zillow", label: "Zillow", col: "#0f62fe", icon: iconZillow, n: 0 },
      { id: "carvana", label: "Carvana", col: "#00a8c6", icon: iconCarvana, n: 0 },
      { id: "cams", label: "Cams", col: "#172636", icon: iconCams, n: ownCams },
      { id: "stocks", label: "Stocks", col: "#15333b", icon: function (x,y,s) {
        ctx.strokeStyle = "#65efba"; ctx.lineWidth = 8; ctx.beginPath();
        ctx.lineCap = ctx.lineJoin = "round"; ctx.moveTo(x+s*.16,y+s*.72); ctx.lineTo(x+s*.39,y+s*.47); ctx.lineTo(x+s*.55,y+s*.58); ctx.lineTo(x+s*.84,y+s*.25); ctx.stroke();
      }, n: 0 },
      { id: "rounds", label: "Rounds", col: "#6b4a14", icon: iconRounds, n: rounds().trouble },
    ];
    const COLS = 4, S = WIDE ? 90 : 96, GAP = 24, x0 = (CW - S * COLS - GAP * (COLS - 1)) / 2, y0 = WIDE ? SHIFT + 30 : 330, LINE = S + (WIDE ? 54 : 66);
    right(function () { tiles.forEach(function (t, i) {
      const x = x0 + (i % COLS) * (S + GAP), y = y0 + Math.floor(i / COLS) * LINE;
      ctx.fillStyle = t.col; rr(x, y, S, S, 28); ctx.fill();
      t.icon(x, y, S);
      font(22, "600"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(t.label, x + S / 2, y + S + 9);
      badge(x + S - 6, y + 6, t.n);
      hit(x - 10, y - 6, S + 20, S + 44, function () {
        if (t.id === "map") { if (CBZ.fullMap && CBZ.fullMap.open) { close(false); try { CBZ.fullMap.open(); } catch (e) {} } return; }
        setApp(t.id);
      }, false, t.label);
    }); });
  }

  // a scrolled list: rows draw themselves at y and return their height
  let _clipBot = BAR_Y;
  // (on its side: the first row on the left, each of the others where there is more room; a row may say which: fn.col)
  function listWide(app, topY, rows, bottomY) {
    const top = [topY, WT], end = [Math.min(bottomY || WB, WB), WB], y = [topY + 8, WT + 8], at = [[], []], s = ST.scroll[app];
    _clipTop = 0; _clipBot = 0;
    rows.forEach(function (r, i) { const c = r.col != null ? r.col : !i || y[0] <= y[1] ? 0 : 1; at[c].push([r, y[c]]); y[c] += r(-1e5); });       // (its height, measured where nobody sees it)
    for (const c of [0, 1]) {
      _clipTop = top[c]; _clipBot = end[c]; _ox = c * CW;
      ctx.save(); ctx.translate(_ox, 0); ctx.beginPath(); ctx.rect(0, top[c], CW, end[c] - top[c]); ctx.clip();
      for (const q of at[c]) q[0](q[1] - s);
      ctx.restore();
    }
    _ox = 0;
    ST.maxScroll[app] = Math.max(0, y[0] - end[0] + 12, y[1] - end[1] + 12);
  }
  function listIn(app, topY, rows, bottomY) {
    const prevClip = _clipTop, end = bottomY || BAR_Y; if (!(ST.scroll[app] >= 0)) ST.scroll[app] = 0;
    if (WIDE) { listWide(app, topY, rows, bottomY); _clipTop = prevClip; _clipBot = BAR_Y; if (ST.scroll[app] > ST.maxScroll[app]) ST.scroll[app] = ST.maxScroll[app]; return; }
    _clipTop = topY; _clipBot = end;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, topY, CW, end - topY); ctx.clip();
    let y = topY + 8 - ST.scroll[app];
    for (let i = 0; i < rows.length; i++) y += rows[i](y);
    ctx.restore();
    _clipTop = prevClip; _clipBot = BAR_Y;
    const content = y + ST.scroll[app] - topY;
    ST.maxScroll[app] = Math.max(0, content - (end - topY) + 20);
    if (ST.scroll[app] > ST.maxScroll[app]) ST.scroll[app] = ST.maxScroll[app];
  }
  function list(app, rows) { listIn(app, HEAD_Y, rows); }
  function sectionTitle(t) {
    return function (y) { font(22, "700"); ctx.fillStyle = C.dim; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(t.toUpperCase(), 32, y + 14); return 52; };
  }
  function emptyRow(t) {
    return function (y) { font(28, "500"); ctx.fillStyle = C.dim; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(t, CW / 2, y + 120); return 200; };
  }

  /* NEWS: the stories of News One, the newest over the whole width with its
     picture, the others under it, each with the place or the face it is about. */
  function newsAgo(t) { return t < 90 ? "Just now" : t < 3600 ? Math.round(t / 60) + " min" : Math.floor(t / 3600) + " h"; }
  function framed(im, x, y, w, h, r) { ctx.save(); rr(x, y, w, h, r); ctx.clip(); ctx.fillStyle = "#1d2636"; ctx.fillRect(x, y, w, h); if (im) { const k = Math.max(w / im.width, h / im.height), sw = w / k, sh = h / k; ctx.drawImage(im, (im.width - sw) / 2, (im.height - sh) * (im.height > im.width * 0.9 ? 0.2 : 0.5), sw, sh, x, y, w, h); } ctx.restore(); }
  function drawNews() {
    const Ap = A(), items = Ap ? Ap.news() : [], HS = CBZ.hollerScreen, tag = function (s, x, y) { font(20, "800"); ctx.fillStyle = s.breaking ? C.red : C.amber; ctx.textAlign = "left"; ctx.textBaseline = "top"; const t = s.breaking ? "Breaking" : s.cat ? s.cat.charAt(0) + s.cat.slice(1).toLowerCase() : "News"; ctx.fillText(t, x, y); const w = ctx.measureText(t).width; if (s.age != null) { font(20, "500"); ctx.fillStyle = C.dim; ctx.fillText(newsAgo(s.age), x + w + 14, y); } };
    header("News One");
    const rows = items.length ? items.map(function (s, i) {
      return function (y) {
        const pic = HS && s.story ? HS.story(s.story) : null, big = i === 0 && pic; let h = 16;
        if (big) { framed(pic.cv, 24, y + h, CW - 48, 250, 20); h += 266; }
        const w = CW - 56 - (pic && !big ? 150 : 0), x = 28; tag(s, x, y + h); h += 30;
        font(big ? 36 : 28, "800"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top"; const lh = big ? 43 : 35;
        lines(s.h, w, Infinity).forEach(function (l) { ctx.fillText(l, x, y + h); h += lh; });
        if (s.sub) { font(24, "500"); ctx.fillStyle = C.dim; lines(s.sub, w, Infinity).forEach(function (l) { ctx.fillText(l, x, y + h + 2); h += 31; }); }
        if (pic && !big) { framed(pic.cv, CW - 24 - 134, y + 20, 134, 108, 14); h = Math.max(h, 134); }
        h += 18; ctx.fillStyle = C.line; ctx.fillRect(28, y + h - 1, CW - 56, 2); return h;
      };
    }) : [emptyRow("Nothing yet.")];
    list("news", rows);
  }

  function kindColor(k) { return k === "leader" ? "#7a5cff" : k === "gang" ? "#c0392b" : k === "staff" ? "#2d6cdf" : k === "crew" ? "#d68910" : k === "service" ? "#16a085" : k === "press" ? "#b3261e" : k === "you" ? "#2f9e5b" : "#5d6d7e"; }
  /* CALLS opens on the log: who called, who you called, who you missed
     (red, with the line he left), newest first, then everybody you can ring.
     Every row is a number: tap it and it rings. */
  function arrow(x, y, dir) {
    // in: an arrow coming down-left into the corner; out: leaving up-right
    ctx.save(); ctx.translate(x, y); if (dir === "out") ctx.rotate(Math.PI);
    ctx.strokeStyle = dir === "missed" ? C.red : C.dim; ctx.lineWidth = 3.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(8, -8); ctx.lineTo(-7, 7); ctx.moveTo(-7, -2); ctx.lineTo(-7, 7); ctx.lineTo(2, 7); ctx.stroke();
    ctx.restore();
  }
  function directoryRow(name, details, action, select, danger) {
    return function (y) {
      const h = 64 + details.length * 30;
      font(25, "800"); ctx.fillStyle = danger ? C.red : C.blue; ctx.textAlign = "right"; ctx.textBaseline = "top";
      ctx.fillText(action, CW - 28, y + 16);
      const w = CW - 72 - ctx.measureText(action).width;
      font(28, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left";
      ctx.fillText(lines(name, w, 1)[0] || name, 28, y + 16, w);
      font(22, "500"); ctx.fillStyle = C.dim;
      details.forEach((line,i) => ctx.fillText(lines(line, CW - 56, 1)[0] || line, 28, y + 53 + 30*i, CW - 56));
      ctx.fillStyle = C.line; ctx.fillRect(28, y + h - 2, CW - 56, 2);
      if (select) hit(0, y, CW, h, select, true, action + " " + name);
      return h;
    };
  }
  function jailBack() {
    if (ST.arrestTarget) { ST.arrestTarget = null; ST.dirty = true; }
    else setApp("calls");
  }
  function drawDirectory() {
    const Ap = A(), target = ST.arrestTarget;
    header("Arrest orders", jailBack);
    const rows = [];
    const feedback = result => {
      ST.scroll[ST.app] = 0;
      showToast(result.msg, result.ok);
    };
    if (ST.toast) rows.push(y => drawToastBanner(y + 4) + 4);
    if (target) {
      rows.push(directoryRow(target.name, [target.title || "Contact"], "", null));
      rows.push(directoryRow("Issue arrest order", [], "Confirm", () => {
        ST.arrestTarget = null;
        feedback(Ap.orderArrest(target));
      }, true));
      rows.push(directoryRow("Cancel", [], "", jailBack));
      rows.forEach(r => r.col = 0);
    } else {
      const targets = Ap.jailTargets();
      if (!targets.length) rows.push(emptyRow("No contacts"));
      for (const p of targets) rows.push(directoryRow(p.name, [p.title || "Contact"], "Select", () => {
        ST.arrestTarget = { id:p.id, name:p.name, title:p.title, sid:p.sid };
        ST.scroll.arrests = 0; ST.toast = null; ST.dirty = true;
      }));
    }
    list(ST.app, rows);
  }
  function drawCalls() {
    header(ST.inviting ? "Invite" : "Calls");
    const Ap = A();
    const log = !ST.inviting && Ap && Ap.log ? Ap.log().slice(0, 12) : [];
    const cs = Ap ? Ap.contacts().filter(c => !c.quiet && (!ST.inviting || !c.chat && Ap.canInvite(c.id))) : [];
    const nMiss = Ap && Ap.missedCount ? Ap.missedCount() : 0;
    const rows = [];
    const dial = r => { if (r?.dialing) dialTone(); if (r) ST.dirty = true; };
    rows.push(sectionTitle("Contacts"));
    cs.forEach(function (c) {
      rows.push(function (y) {
        const h = 84;
        face(66, y + h / 2, 28, c.id, c.name, kindColor(c.kind));
        font(29, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(lines(c.name, CW - 170, 1)[0] || "", 112, y + h / 2 - (c.chat ? 14 : 0));
        if (c.chat) { font(22, "500"); ctx.fillStyle = C.dim; ctx.fillText(c.role, 112, y + h / 2 + 19); badge(CW - 50, y + h / 2, CBZ.gangChat.unread()); }
        else if (c.pending || Ap.pending?.(c.id)) { ctx.fillStyle = C.green; ctx.beginPath(); ctx.arc(CW - 44, y + h / 2, 9, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = C.line; ctx.fillRect(112, y + h - 1, CW - 144, 2);
        hit(0, y, CW, h, () => c.chat ? setApp("chat") : dial(Ap.call(c.id)), true, (c.chat ? "Open " : "Call ") + c.name);
        return h;
      });
    });
    const nContacts = rows.length;
    if (log.length) {
      rows.push(function (y) {
        font(22, "700"); ctx.fillStyle = C.dim; ctx.textAlign = "left"; ctx.textBaseline = "top";
        ctx.fillText("RECENT", 32, y + 14);
        if (nMiss > 0) { ctx.fillStyle = C.red; ctx.textAlign = "right"; ctx.fillText(nMiss + " MISSED", CW - 32, y + 14); }
        return 52;
      });
      log.forEach(function (e) {
        rows.push(function (y) {
          const text = e.dir === "missed" || e.dir === "text" ? e.text : "";
          font(23, "500");
          const L = text ? lines(text, CW - 150, 2) : [];
          const h = Math.max(86, 60 + L.length * 30 + (L.length ? 6 : 0));
          if (e.dir === "text") {
            ctx.fillStyle = C.blue; rr(26, y + 22, 26, 20, 6); ctx.fill();
          } else arrow(40, y + 34, e.dir);
          font(28, "700"); ctx.fillStyle = e.missed ? C.red : C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
          ctx.fillText(lines(e.name, CW - 210, 1)[0] || "", 70, y + 16);
          font(22, "500"); ctx.fillStyle = C.dim; ctx.textAlign = "right";
          ctx.fillText(e.when || "", CW - 32, y + 20);
          ctx.textAlign = "left";
          if (L.length) { font(23, "500"); ctx.fillStyle = e.missed ? "#ffd2cf" : C.dim; L.forEach(function (l, i) { ctx.fillText(l, 70, y + 54 + i * 30); }); }
          else if (e.role && e.id !== "police-dispatch") { font(22, "500"); ctx.fillStyle = C.dim; ctx.fillText(lines(e.role, CW - 150, 1)[0] || "", 70, y + 52); }
          ctx.fillStyle = C.line; ctx.fillRect(70, y + h - 1, CW - 102, 2);
          if (e.callable) hit(0, y, CW, h, function () { dial(Ap.callBack(e.n)); }, true);
          return h;
        });
      });
    }
    rows.forEach((r,i) => { r.col = i < nContacts ? 0 : 1; });
    list("calls", rows);
  }

  /* THE GANG'S CHAT (city/gangchat.js has the words): its name and how many people, what they wrote and what you did, "Come to me",
     and the line you write in. The name opens the list of who is in it: tap one and you ring him; tap the name there and it is
     called something else. */
  function chatHead(title, sub, back, tap) {
    header(title, back); font(21, "500"); ctx.fillStyle = C.dim; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(sub, CW / 2, 117);
    if (tap) hit(120, 56, CW - 240, 74, tap, false, title);
  }
  // a pin as the map has it
  function mapPin(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y - r * 0.35, r * 0.72, Math.PI * 0.86, Math.PI * 2.14); ctx.lineTo(x, y + r * 1.05); ctx.closePath(); ctx.fill(); ctx.fillStyle = C.bg || "#0d121b"; ctx.beginPath(); ctx.arc(x, y - r * 0.35, r * 0.28, 0, 6.2832); ctx.fill(); }
  function drawChat() {
    const GC = CBZ.gangChat; if (!GC || !GC.has()) { goHome(); drawHome(); return; }
    GC.read();
    chatHead(GC.name(), GC.size() + " people", function () { stopType(); setApp("threads"); }, function () { stopType(); ST.app = "gang"; ST.scroll.gang = 0; ST.dirty = true; });
    const L = GC.list(), Q = GC.asked(), rows = [], top = 138, foot = WIDE ? WB : BAR_Y - 148, W = CW - 130; let day = null;
    L.forEach(function (e, i) {
      const me = e.f === "me", first = !i || L[i - 1].f !== e.f || L[i - 1].d !== e.d;
      if (e.d !== day) { day = e.d; const t = "Day " + (e.d + 1); rows.push(function (y) { font(20, "600"); ctx.fillStyle = C.dim; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(t, CW / 2, y + 12); return 44; }); }
      if (!e.f) { rows.push(function (y) { font(21, "500"); ctx.fillStyle = C.dim; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(lines(e.t, CW - 60, 1)[0] || "", CW / 2, y + 8); return 40; }); return; }
      rows.push(function (y) {
        font(26, "500");
        const T = lines(e.t, W - 40, Infinity).concat(e.at ? lines(e.at.n || "Location", W - 80, 1) : []), w = Math.max.apply(null, T.map(function (l) { return ctx.measureText(l).width; })) + 40, h = T.length * 33 + 20, x = me ? CW - 24 - w : 24;
        let o = 6;
        if (first && !me) { font(20, "700"); ctx.fillStyle = C.dim; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(lines(e.f, W, 1)[0] || "", 36, y + 8); o = 35; }
        ctx.fillStyle = me ? C.blue : "#2a3242"; rr(x, y + o, w, h, 22); ctx.fill();
        font(26, "500"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
        T.forEach(function (l, k) { const at = e.at && k === T.length - 1; if (at) { mapPin(x + 30, y + o + 27 + k * 33, 11, me ? "#fff" : C.red); font(24, "700"); } ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(l, x + (at ? 48 : 20), y + o + 13 + k * 33); });
        if (e.at) hit(x, y + o, w, h, function () { const r = A() && A().gps(e.at.x, e.at.z, e.at.n || "Meeting"); if (r && r.msg) showToast(r.msg, r.ok); }, true, "Location");
        o += h;
        if (Q && Q.e === e) {
          let bx = 24;
          Q.set.forEach(function (c) {
            font(25, "700"); const bw = ctx.measureText(c.label).width + 44;
            ctx.strokeStyle = C.blue; ctx.lineWidth = 3; rr(bx, y + o + 10, bw, 52, 26); ctx.stroke();
            ctx.fillStyle = C.blue; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(c.label, bx + bw / 2, y + o + 37);
            hit(bx, y + o + 6, bw, 60, function () { GC.post("me", c.label); GC.answer(c.id); ST.dirty = true; }, true, c.label);
            bx += bw + 14;
          });
          o += 70;
        }
        return o + 4;
      });
    });
    if (!rows.length) rows.push(emptyRow("Nothing yet."));
    rows.forEach(function (r) { r.col = 0; });
    // the newest line is at the bottom, and stays there when one comes in
    if (ST.chatN !== GC.changed()) {
      ST.chatN = GC.changed(); let h = 8; const c0 = _clipTop, c1 = _clipBot;
      _clipTop = 0; _clipBot = 0; rows.forEach(function (r) { h += r(-1e5); }); _clipTop = c0; _clipBot = c1;
      ST.scroll.chat = Math.max(0, h - (foot - top) + (WIDE ? 12 : 20));
    }
    listIn("chat", top, rows, foot);
    right(function () {
      const y0 = WIDE ? WT + 20 : foot + 10, y1 = y0 + 66;
      if (GC.yours()) {
        font(25, "700"); const w = ctx.measureText("Come to me").width + 44;
        ctx.strokeStyle = C.blue; ctx.lineWidth = 3; rr(24, y0, w, 52, 26); ctx.stroke();
        ctx.fillStyle = C.blue; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("Come to me", 24 + w / 2, y0 + 27);
        hit(20, y0 - 4, w + 8, 60, function () { GC.say("Come to me"); ST.dirty = true; }, false, "Come to me");
      }
      { const x = GC.yours() ? 38 + ctx.measureText("Come to me").width + 44 : 24, w = ctx.measureText("Meet").width + 78; font(25, "700"); ctx.strokeStyle = C.blue; ctx.lineWidth = 3; rr(x, y0, w, 52, 26); ctx.stroke(); mapPin(x + 32, y0 + 25, 12, C.blue); ctx.fillStyle = C.blue; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText("Meet", x + 52, y0 + 27); hit(x - 4, y0 - 4, w + 8, 60, function () { stopType(); if (CBZ.phoneMeet) CBZ.phoneMeet.pick("gang", GC.name(), {}); }, false, "Meet"); }
      ctx.fillStyle = "#1d2533"; rr(24, y1, CW - 48, 60, 30); ctx.fill();
      font(26, "500"); ctx.textAlign = "left"; ctx.textBaseline = "middle";
      let t = TYPE ? TYPE.value : ""; ctx.fillStyle = TYPE ? C.text : C.dim;
      while (t && ctx.measureText(t).width > CW - 110) t = t.slice(1);
      ctx.fillText(TYPE ? t + ((ST.clock || 0) % 1 < 0.5 ? "|" : "") : "Message", 48, y1 + 31);
      hit(24, y1 - 2, CW - 48, 66, function () { startType({ key: "chat", ph: "Message", max: 200, send: GC.say }); }, false, "Message");
    });
  }
  function drawGang() {
    const GC = CBZ.gangChat; if (!GC || !GC.has()) { goHome(); drawHome(); return; }
    const nm = typed("gangname"); chatHead(nm.on ? nm.v + ((ST.clock || 0) % 1 < 0.5 ? "|" : " ") : GC.name(), GC.yours() ? "Rename" : GC.size() + " people", function () { stopType(); setApp("chat"); }, GC.yours() ? function () { GC.ask(); ST.dirty = true; } : null);
    const rows = GC.members().map(function (m) {
      return function (y) {
        const h = 84, act = m.ask ? m.where === "Asked" ? "" : "Add" : m.ped ? "Call" : "", sub = [m.rank, m.where].filter(Boolean).join(" · ");
        avatar(60, y + h / 2, 27, m.name, m.you ? "#2f9e5b" : m.peer || m.ask ? "#2d6cdf" : "#d68910");
        font(27, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(lines(m.name, CW - 200, 1)[0] || m.name, 102, y + h / 2 - (sub ? 15 : 0));
        if (sub) { font(21, "500"); ctx.fillStyle = C.dim; ctx.fillText(lines(sub, CW - 190, 1)[0] || "", 102, y + h / 2 + 18); }
        if (act) {
          font(24, "800"); ctx.fillStyle = C.blue; ctx.textAlign = "right"; ctx.fillText(act, CW - 28, y + h / 2);
          hit(0, y, CW, h, function () { if (m.ask) GC.invite(m.ask); else { const r = A() && A().call(m.id); if (r && r.dialing) dialTone(); } ST.dirty = true; }, true, act + " " + m.name);
        }
        ctx.fillStyle = C.line; ctx.fillRect(102, y + h - 1, CW - 130, 2); return h;
      };
    });
    if (!GC.yours()) rows.push(directoryRow("Leave", [], "", function () { GC.leave(); setApp("threads"); }, true));
    listIn("gang", 138, rows);
  }
  /* WRITING. The letters go into a real text field, so a telephone shows its keyboard and every language works; on a big screen the field
     itself is not seen, its words stand on the glass. o: { key, ph, max, value, send(text), input(text), once }. What was begun and not
     sent is still there when one comes back to it. */
  let TYPE = null; const DRAFT = {};
  function startType(o) {
    // (fill: words put there for him, to change or to send)
    if (o.fill != null) { DRAFT[o.key] = o.fill; if (TYPE && TYPE.o.key === o.key) TYPE.value = o.fill; }
    if (TYPE && TYPE.o.key === o.key) { TYPE.focus(); ST.dirty = true; return; } stopType();
    const i = document.createElement("input"); i.type = "text"; i.maxLength = o.max || 200; i.autocomplete = "off"; i.id = "phoneType"; i.placeholder = o.ph || ""; i.setAttribute("enterkeyhint", o.live ? "search" : "send"); i.value = o.value != null ? o.value : DRAFT[o.key] || ""; i.o = o;
    i.style.cssText = "position:fixed;z-index:9999;left:50%;top:max(8px,env(safe-area-inset-top));transform:translateX(-50%);width:min(560px,72vw);font:16px sans-serif;padding:10px 16px;border-radius:22px;border:0;background:#1d2533;color:#eef2f7;outline:0" + (CBZ.touchMode ? "" : ";opacity:0;pointer-events:none");
    for (const k of ["keyup", "keypress"]) i.addEventListener(k, function (e) { e.stopPropagation(); });
    i.addEventListener("input", function () { ST.dirty = true; if (o.input) o.input(i.value); });
    i.addEventListener("keydown", function (e) {
      e.stopPropagation(); ST.dirty = true;
      if (e.key === "Escape") stopType();
      else if (e.key === "Enter" && !e.isComposing) { const t = i.value.trim(); if (o.live) { o.send(t); return; } if (!o.keep) i.value = ""; if (t) o.send(t); if (!t || o.once) stopType(); }
    });
    i.addEventListener("blur", function () { if (CBZ.touchMode) stopType(); });
    document.body.appendChild(i); TYPE = i; i.focus({ preventScroll: true }); if (o.value) i.select(); ST.dirty = true;
  }
  function stopType() { const i = TYPE; if (!i) return; TYPE = null; if (i.o.value == null) DRAFT[i.o.key] = i.value; i.blur(); if (i.parentNode) i.parentNode.removeChild(i); ST.dirty = true; }
  // what stands in that line: { on: he is writing it now, v }
  function typed(key) { return TYPE && TYPE.o.key === key ? { on: true, v: TYPE.value } : { on: false, v: DRAFT[key] || "" }; }
  CBZ.phoneType = function (o) { if (!ST.open) return false; startType(Object.assign({ key: "gangname", once: true }, o)); return true; };

  /* HOLLER draws itself (city/holler_screen.js): this is what it gets of the
     telephone, its canvas, its letters, its touch and its live picture. */
  const UI = {
    get ctx() { return ctx; }, font: font, rr: rr, lines: lines, hit: hit, VP: CAM_VP,
    get wide() { return WIDE; }, right: right, T: WT, B: WB,
    // cols(i): which column a row of a page on its side stands in
    list: function (top, rows, cols) { if (cols) rows.forEach(function (r, i) { r.col = cols(i); }); listIn("social", top, rows, WIDE ? WB - 72 : 0); }, scrollY: function () { return ST.scroll.social; }, scrollTo: function (y) { ST.scroll.social = y; ST.dirty = true; },
    clock: function () { return ST.clock || 0; }, home: function () { stopType(); goHome(); }, status: function () { statusBar(); }, feed: function (cam) { syncCamFeed(cam); },
    // and what city/messages_screen.js needs besides
    C: C, BAR: BAR_Y, header: header, badge: badge, avatar: avatar, empty: emptyRow, page: listIn, type: startType, typed: typed, stop: stopType, toast: showToast, ring: function (r) { if (r && r.dialing) dialTone(); ST.dirty = true; },
    go: function (app, id) { if (app === "thread") { ST.thread = id; ST.app = app; ST.toast = null; ST.dirty = true; if (CBZ.messagesScreen) CBZ.messagesScreen.clear(); if (!CBZ.touchMode) ST.typeSoon = true; } else { setApp(app); if (app === "newmsg" && !CBZ.touchMode) ST.typeSoon = true; } },
    holler: function (page, id) { setApp("social"); if (CBZ.hollerScreen) CBZ.hollerScreen.open(page, id); },
    // the line to write on: the letters stand on the glass, the field itself is the browser's (startType)
    field: function (x, y, w, o) {
      const t = typed(o.key), h = 60; ctx.fillStyle = "#1d2533"; rr(x, y, w, h, 30); ctx.fill(); font(26, "500"); let s = t.v || (t.on ? "" : o.ph); if (t.v) while (s && ctx.measureText(s).width > w - 50) s = s.slice(1);
      ctx.fillStyle = t.on || t.v ? C.text : C.dim; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(s + (t.on && (ST.clock || 0) % 1 < 0.5 ? "|" : ""), x + 24, y + 31); hit(x, y - 4, w, h + 8, function () { startType(o); }, false, "Write");
    },
    soon: function () { if (!CBZ.touchMode) ST.typeSoon = true; }, drop: function (key) { delete DRAFT[key]; if (TYPE && TYPE.o.key === key) TYPE.value = ""; },
    // the end of it stays in sight
    bottom: function (app, top, rows, foot) { let h = 8; const c0 = _clipTop, c1 = _clipBot; _clipTop = _clipBot = 0; rows.forEach(function (r) { h += r(-1e5); }); _clipTop = c0; _clipBot = c1; ST.scroll[app] = Math.max(0, h - (foot - top) + (WIDE ? 12 : 20)); },
  };
  /* ON A CALL, laid out like a real phone: who (name, title) and the timer
     at the top, his answers as the phone's own buttons in the middle, and
     the red hang-up ALONE at the bottom. The answers used to stack down from
     y 640 in 100 px rows, so a General with four of them ran straight over
     the hang-up (and the hang-up's hit box, pushed last, won the tap). Now
     the answer band is a fixed window that ends well above the hang-up and
     the rows shrink to fit it. */
  const TALL = { top: 400, bottom: 800, hang: 900, hangR: 46 }, SIDE = { top: WT + 14, bottom: WB - 10, hang: SHIFT + 424, hangR: 46 };
  function drawCall(c) {
    // SAY ANYTHING to him (city/sayline.js): the line to write on stands under what the phone offers; T, or a tap
    const free = !!(c.state === "talk" && !c.dialing && CBZ.sayLine && CBZ.sayLine.phone && CBZ.sayLine.phone());
    const Ap = A(), B0 = WIDE ? SIDE : TALL, CALL = free ? Object.assign({}, B0, { bottom: B0.bottom - 74 }) : B0;
    ctx.save(); if (WIDE) ctx.translate(0, -26);
    face(CW / 2, 149, 48, c.id, c.name, c.incoming ? C.green : "#2d6cdf");
    font(32, "800"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(lines(c.name, CW - 60, 1)[0] || "", CW / 2, 206);
    font(21, "500"); ctx.fillStyle = C.dim;
    if (c.role) ctx.fillText(lines(c.role, CW - 60, 1)[0] || "", CW / 2, 245);
    const s = Math.floor(c.since || 0);
    if (c.dialing) ctx.fillText("Ringing", CW / 2, 270);
    else ctx.fillText(c.state === "done" ? "Call ended" : (Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60)), CW / 2, 270);
    font(23, "600"); ctx.fillStyle = C.text;
    lines(c.reply || c.line, CW - 52, 3).forEach(function (l, i) { ctx.fillText(l, CW / 2, 303 + i * 27); });
    ctx.restore();
    const ch = c.choices || [];
    // MORE THAN FIVE ARE A LIST (names to choose from): it scrolls between the clock and the hang-up. It used to be three
    // names a page and a button "More names"
    const key = ch.length > 5 ? c.id + "|" + ch.length + "|" + ch[0].id : ""; if (key !== ST.callList) { ST.callList = key; ST.scroll.call = 0; }
    if (key) listIn("call", CALL.top, ch.map(function (o) { const row = function (y) {
      font(28, "700"); ctx.fillStyle = o.label === "Threaten" ? "#ff938c" : C.text; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(lines(o.label, CW - 110, 1)[0] || "", 56, y + 38);
      ctx.fillStyle = C.line; ctx.fillRect(56, y + 75, CW - 112, 2); hit(40, y, CW - 80, 76, function () { Ap.choose(o.id); ST.dirty = true; }, true, o.label); return 76; }; row.col = 1; return row; }), CALL.bottom);
    else if (ch.length) right(function () {
      const GAP = 16, band = CALL.bottom - CALL.top;
      const bh = Math.min(80, Math.floor((band - GAP * (ch.length - 1)) / ch.length));
      let y = CALL.top + Math.max(0, Math.floor((band - (bh * ch.length + GAP * (ch.length - 1))) / 2));
      ch.forEach(function (o) {
        ctx.fillStyle = o.label === "Threaten" ? "rgba(254,82,72,.23)" : "rgba(255,255,255,.13)"; rr(48, y, CW - 96, bh, bh / 2); ctx.fill();
        font(bh < 64 ? 26 : 30, "700"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(lines(o.label, CW - 140, 1)[0] || "", CW / 2, y + bh / 2 + 1);
        const yy = y;
        hit(48, yy, CW - 96, bh, function () { Ap.choose(o.id); ST.dirty = true; }, false, o.label);
        y += bh + GAP;
      });
    });
    if (free) right(function () {
      const y = CALL.bottom + 14, h = 58; ctx.fillStyle = "#1d2533"; rr(48, y, CW - 96, h, h / 2); ctx.fill();
      font(26, "500"); ctx.fillStyle = C.dim; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText("Say anything", 76, y + h / 2 + 1);
      if (!CBZ.touchMode) { ctx.strokeStyle = C.dim; ctx.lineWidth = 2; rr(CW - 106, y + 13, 32, 32, 7); ctx.stroke(); font(20, "700"); ctx.textAlign = "center"; ctx.fillText("T", CW - 90, y + h / 2 + 1); }
      hit(48, y, CW - 96, h, function () { CBZ.sayLine.open(); }, false, "Say anything");
    });
    // hang up, alone at the bottom
    ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(CW / 2, CALL.hang, CALL.hangR, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(CW / 2, CALL.hang); ctx.rotate(Math.PI * 0.75);
    ctx.fillStyle = "#fff"; rr(-26, -6, 52, 12, 5); ctx.fill(); rr(-28, -6, 12, 18, 5); ctx.fill(); rr(16, -6, 12, 18, 5); ctx.fill();
    ctx.restore();
    hit(CW / 2 - 70, CALL.hang - 62, 140, 124, function () { Ap.hangup(); ST.dirty = true; }, false, "Hang up");
  }
  function drawIncoming(r) {
    const Ap = A();
    ctx.save(); if (WIDE) ctx.translate(0, -56);
    const pulse = 0.5 + 0.5 * Math.sin((ST.clock || 0) * 6);
    ctx.fillStyle = "rgba(51,196,107," + (0.15 + 0.2 * pulse).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(CW / 2, 300, 120 + 10 * pulse, 0, Math.PI * 2); ctx.fill();
    face(CW / 2, 300, 96, r.id, r.name, C.green);
    font(40, "800"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "top";
    lines(r.name, CW - 60, 2).forEach(function (l, i) { ctx.fillText(l, CW / 2, 430 + i * 46); });
    font(26, "500"); ctx.fillStyle = C.dim;
    if (r.role) ctx.fillText(lines(r.role, CW - 60, 1)[0] || "", CW / 2, 530);
    ctx.restore();
    // decline (left), answer (right)
    const by = WIDE ? SHIFT + 256 : 860;
    const btn = function (x, col, ang, fn, label) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, by, 52, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(x, by); ctx.rotate(ang);
      ctx.fillStyle = "#fff"; rr(-28, -6, 56, 12, 5); ctx.fill(); rr(-30, -6, 13, 19, 5); ctx.fill(); rr(17, -6, 13, 19, 5); ctx.fill();
      ctx.restore();
      hit(x - 70, by - 70, 140, 140, fn, false, label);
    };
    right(function () {
      btn(140, C.red, Math.PI * 0.75, function () { Ap.decline(); ST.dirty = true; }, "Decline");
      btn(CW - 140, C.green, -0.6, function () { Ap.answer(); ST.dirty = true; }, "Answer");
    });
  }

  // ---- ZILLOW & CARVANA SHARED UI HELPERS ----
  // Mobile-safe bounded LRU thumbnail cache:
  //   - 0 KB loaded at boot (images are ONLY fetched when Zillow/Carvana cards are on screen)
  //   - At most THUMB_MAX (10) decoded Image objects retained in memory at once
  //   - Graceful fallback on missing images (zero console errors, clean vector placeholder)
  const THUMB_MAX = 10;
  const thumbCache = new Map();       // url -> { url, img, state: "loading"|"ok" }
  const thumbFailed = new Set();      // urls that 404'd / failed so we never re-fetch in a loop
  function releaseThumbEntry(entry) {
    if (!entry || !entry.img) return;
    try {
      entry.img.onload = null;
      entry.img.onerror = null;
      entry.img.src = "";
    } catch (e) {}
    entry.img = null;
  }
  let nearestX = Infinity, nearestZ = Infinity;                       // where the housing list was last sorted by distance
  function clearThumbCache() {
    thumbCache.forEach(function (entry) { releaseThumbEntry(entry); });
    thumbCache.clear();
  }
  function requestThumb(url, fallbackUrl) {
    if (!url || thumbFailed.has(url)) return null;
    const hitEntry = thumbCache.get(url);
    if (hitEntry) {
      // Refresh LRU recency
      thumbCache.delete(url);
      thumbCache.set(url, hitEntry);
      return hitEntry;
    }
    if (typeof Image !== "function") return null;
    while (thumbCache.size >= THUMB_MAX) {
      const oldestKey = thumbCache.keys().next().value;
      const oldest = thumbCache.get(oldestKey);
      thumbCache.delete(oldestKey);
      releaseThumbEntry(oldest);
    }
    const img = new Image();
    const entry = { url: url, img: img, state: "loading" };
    thumbCache.set(url, entry);
    try { img.decoding = "async"; } catch (e) {}
    img.onload = function () {
      if (thumbCache.get(url) !== entry) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        entry.state = "ok";
      } else {
        thumbCache.delete(url);
        releaseThumbEntry(entry);
        if (thumbFailed.size < 256) thumbFailed.add(url);
        if (fallbackUrl && fallbackUrl !== url) requestThumb(fallbackUrl);
      }
      ST.dirty = true;
    };
    img.onerror = function () {
      if (thumbCache.get(url) === entry) thumbCache.delete(url);
      releaseThumbEntry(entry);
      if (thumbFailed.size < 256) thumbFailed.add(url);
      if (fallbackUrl && fallbackUrl !== url) requestThumb(fallbackUrl);
      ST.dirty = true;
    };
    try { img.src = url; } catch (e) {
      thumbCache.delete(url);
      releaseThumbEntry(entry);
      if (thumbFailed.size < 256) thumbFailed.add(url);
      return null;
    }
    return entry;
  }
  function drawThumbPlaceholderIcon(x, y, w, h, b) {
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const s = Math.min(w, h) * 0.36;
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = Math.max(2, s * 0.08);
    if (b === "HOME") {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.72);
      ctx.lineTo(cx + s * 0.85, cy - s * 0.04);
      ctx.lineTo(cx + s * 0.65, cy - s * 0.04);
      ctx.lineTo(cx + s * 0.65, cy + s * 0.68);
      ctx.lineTo(cx - s * 0.65, cy + s * 0.68);
      ctx.lineTo(cx - s * 0.65, cy - s * 0.04);
      ctx.lineTo(cx - s * 0.85, cy - s * 0.04);
      ctx.closePath(); ctx.fill();
    } else if (b === "HANGAR" || b === "GARAGE" || b === "VAULT") {
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.16, s * 0.78, Math.PI, 0);
      ctx.lineTo(cx + s * 0.78, cy + s * 0.68);
      ctx.lineTo(cx - s * 0.78, cy + s * 0.68);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(13,17,23,0.45)";
      ctx.fillRect(cx - s * 0.42, cy + s * 0.14, s * 0.84, s * 0.54);
    } else if (b === "LAND") {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.95, cy + s * 0.55);
      ctx.lineTo(cx - s * 0.28, cy - s * 0.30);
      ctx.lineTo(cx + s * 0.18, cy + s * 0.14);
      ctx.lineTo(cx + s * 0.52, cy - s * 0.14);
      ctx.lineTo(cx + s * 0.95, cy + s * 0.55);
      ctx.closePath(); ctx.fill();
    } else if (b === "BIZ" || b === "OPS") {
      ctx.fillRect(cx - s * 0.56, cy - s * 0.68, s * 0.62, s * 1.36);
      ctx.fillRect(cx + s * 0.12, cy - s * 0.30, s * 0.48, s * 0.98);
    } else if (b === "AIR" || b === "MIL AIR") {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.80);
      ctx.lineTo(cx + s * 0.18, cy - s * 0.14);
      ctx.lineTo(cx + s * 0.92, cy + s * 0.20);
      ctx.lineTo(cx + s * 0.92, cy + s * 0.38);
      ctx.lineTo(cx + s * 0.16, cy + s * 0.22);
      ctx.lineTo(cx + s * 0.12, cy + s * 0.62);
      ctx.lineTo(cx + s * 0.38, cy + s * 0.76);
      ctx.lineTo(cx - s * 0.38, cy + s * 0.76);
      ctx.lineTo(cx - s * 0.12, cy + s * 0.62);
      ctx.lineTo(cx - s * 0.16, cy + s * 0.22);
      ctx.lineTo(cx - s * 0.92, cy + s * 0.38);
      ctx.lineTo(cx - s * 0.92, cy + s * 0.20);
      ctx.lineTo(cx - s * 0.18, cy - s * 0.14);
      ctx.closePath(); ctx.fill();
    } else if (b === "BOAT") {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.92, cy + s * 0.12);
      ctx.lineTo(cx + s * 0.95, cy + s * 0.12);
      ctx.lineTo(cx + s * 0.62, cy + s * 0.56);
      ctx.lineTo(cx - s * 0.72, cy + s * 0.56);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - s * 0.38, cy - s * 0.24, s * 0.66, s * 0.32);
    } else if (b === "TANK" || b === "MIL") {
      rr(cx - s * 0.86, cy + s * 0.04, s * 1.72, s * 0.46, s * 0.18); ctx.fill();
      rr(cx - s * 0.42, cy - s * 0.32, s * 0.76, s * 0.36, s * 0.10); ctx.fill();
      ctx.fillRect(cx + s * 0.26, cy - s * 0.20, s * 0.76, s * 0.12);
    } else {
      // Sleek vehicle silhouette
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.88, cy + s * 0.34);
      ctx.lineTo(cx - s * 0.76, cy - s * 0.04);
      ctx.lineTo(cx - s * 0.40, cy - s * 0.38);
      ctx.lineTo(cx + s * 0.36, cy - s * 0.38);
      ctx.lineTo(cx + s * 0.74, cy - s * 0.04);
      ctx.lineTo(cx + s * 0.90, cy + s * 0.14);
      ctx.lineTo(cx + s * 0.90, cy + s * 0.36);
      ctx.lineTo(cx - s * 0.88, cy + s * 0.36);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // A listing's picture is the place's own photograph (city/homephoto.js): the filed one's url, or the one just taken.
  function propertyPhoto(item) {
    const lot = item.rec && item.rec.lot, HP = CBZ.homePhoto;
    if (!lot || !HP) return item.photo;
    if (!lot.building || item.cleared) return HP.file(lot) || item.photo;
    const url = HP.file(lot); if (url) return url;
    const got = HP.held(lot); if (got) return got;
    if (!shooting.has(lot)) { shooting.add(lot); HP.get(lot, function (img) { if (img) shooting.delete(lot); ST.dirty = true; }); }   // (one that cannot be taken is not asked for again)
    return null;
  }
  const shooting = new Set();
  function drawThumbBox(x, y, w, h, r, url, fallbackUrl, b, isHero) {
    ctx.save();
    rr(x, y, w, h, r);
    ctx.clip();
    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    if (bg && bg.addColorStop) {
      bg.addColorStop(0, "#1d293a");
      bg.addColorStop(1, "#0f151f");
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = "#16202e";
    }
    ctx.fillRect(x, y, w, h);

    let entry = url && (url.getContext || url.naturalWidth) ? { state: "ok", img: url } : url ? requestThumb(url, fallbackUrl) : null;
    if ((!entry || (entry.state !== "ok" && entry.state !== "loading")) && fallbackUrl && fallbackUrl !== url) {
      entry = requestThumb(fallbackUrl);
    }
    // While primary url is in flight, show cached fallback immediately if already decoded
    if (entry && entry.state === "loading" && fallbackUrl && fallbackUrl !== url) {
      const fbHit = thumbCache.get(fallbackUrl);
      if (fbHit && fbHit.state === "ok") entry = fbHit;
    }
    if (entry && entry.state === "ok" && entry.img) {
      const im = entry.img;
      const iw = im.naturalWidth || im.width || 1;
      const ih = im.naturalHeight || im.height || 1;
      const srcA = iw / ih;
      const dstA = w / h;
      let sx = 0, sy = 0, sw = iw, sh = ih;
      if (srcA > dstA) { sw = ih * dstA; sx = (iw - sw) * 0.5; }
      else { sh = iw / dstA; sy = (ih - sh) * 0.5; }
      ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
      if (isHero) {
        const vg = ctx.createLinearGradient(x, y + h * 0.52, x, y + h);
        if (vg && vg.addColorStop) {
          vg.addColorStop(0, "rgba(8,12,18,0)");
          vg.addColorStop(1, "rgba(8,12,18,0.74)");
          ctx.fillStyle = vg;
          ctx.fillRect(x, y + h * 0.52, w, h * 0.48);
        }
      }
    } else {
      // Sleek badge-tinted gradient wash + crisp icon while loading or if missing
      const col = badgeColor(b);
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      drawThumbPlaceholderIcon(x, y, w, h, b);
    }
    ctx.restore();

    // Subtle crisp inner border
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1.5;
    rr(x + 0.75, y + 0.75, w - 1.5, h - 1.5, Math.max(2, r - 0.5));
    ctx.stroke();
  }
  function drawMicroTag(x, y, text, bg) {
    font(14, "800");
    const tw = Math.max(46, ctx.measureText(text).width + 12);
    ctx.fillStyle = bg;
    rr(x, y, tw, 21, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + tw / 2, y + 11);
    return tw;
  }
  function badgeColor(b) {
    if (b === "HANGAR" || b === "AIR" || b === "MIL AIR") return "#00a8c6";
    if (b === "GARAGE" || b === "HEAVY" || b === "VAULT") return "#e69a1f";
    if (b === "LAND") return "#2bb673";
    if (b === "HOME") return "#2d7dff";
    if (b === "TANK" || b === "MIL" || b === "OPS") return "#d94343";
    if (b === "BOAT") return "#1b87d6";
    return "#7a63e6";
  }
  function drawPill(x, y, text, bg, fg) {
    font(17, "800");
    const w = Math.max(54, ctx.measureText(text).width + 18);
    ctx.fillStyle = bg; rr(x, y, w, 28, 8); ctx.fill();
    ctx.fillStyle = fg || "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, x + w / 2, y + 14.5);
    return w;
  }
  function drawTabs(tabs, cur, accent, onPick) {
    const pad = 16, gap = 6, n = tabs.length;
    const tw = Math.floor((CW - pad * 2 - gap * (n - 1)) / n);
    const y = 168, h = 42;
    for (let i = 0; i < n; i++) {
      const t = tabs[i], x = pad + i * (tw + gap), active = t.id === cur;
      ctx.fillStyle = active ? accent : "rgba(255,255,255,.08)";
      rr(x, y, tw, h, 14); ctx.fill();
      font(17, "800"); ctx.fillStyle = active ? "#fff" : "#b8c3d4";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(t.label, x + tw / 2, y + h / 2 + 1);
      hit(x, y, tw, h, function () { onPick(t.id); });
    }
  }
  function drawSortBar(cur, accent, onPick, distance) {
    const pad = 16, gap = 8, y = 216, h = 34;
    const opts = distance ? [
      { id: "desc", label: "Price ↓" },
      { id: "asc", label: "Price ↑" },
      { id: "nearest", label: "Nearest" },
    ] : [
      { id: "desc", label: "Most Expensive ↓" },
      { id: "asc", label: "Least Expensive ↑" },
    ];
    const bw = Math.floor((CW - pad * 2 - gap * (opts.length - 1)) / opts.length);
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i], x = pad + i * (bw + gap), active = cur === o.id;
      ctx.fillStyle = active ? "rgba(255,255,255,.15)" : "rgba(255,255,255,.045)";
      rr(x, y, bw, h, 11); ctx.fill();
      ctx.strokeStyle = active ? accent : "rgba(255,255,255,.10)";
      ctx.lineWidth = active ? 2.2 : 1.2;
      rr(x, y, bw, h, 11); ctx.stroke();
      font(16, "800"); ctx.fillStyle = active ? "#fff" : "#9aa7ba";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(o.label, x + bw / 2, y + h / 2 + 0.5);
      hit(x, y, bw, h, function () { onPick(o.id); });
    }
  }
  function drawWalletStrip(leftText, rightText, accent) {
    ctx.fillStyle = "rgba(255,255,255,.05)"; rr(16, 120, CW - 32, 40, 12); ctx.fill();
    font(20, "800"); ctx.fillStyle = accent || "#7fe0a5"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(leftText, 30, 140);
    font(18, "600"); ctx.fillStyle = C.dim; ctx.textAlign = "right";
    ctx.fillText(rightText, CW - 30, 140);
  }
  function drawToastBanner(y) {
    if (!ST.toast || (ST.clock || 0) >= ST.toastUntil) return 0;
    const bg = ST.toastOk ? "rgba(43,182,115,.22)" : "rgba(255,79,74,.22)";
    const bd = ST.toastOk ? "rgba(43,182,115,.7)" : "rgba(255,79,74,.7)";
    font(21, "700");
    const L = lines(ST.toast, CW - 76, 2);
    const h = 22 + L.length * 26;
    ctx.fillStyle = bg; rr(20, y, CW - 40, h, 14); ctx.fill();
    ctx.strokeStyle = bd; ctx.lineWidth = 2; rr(20, y, CW - 40, h, 14); ctx.stroke();
    ctx.fillStyle = ST.toastOk ? "#b8f7d6" : "#ffd0ce"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    L.forEach(function (l, i) { ctx.fillText(l, 36, y + 11 + i * 26); });
    return h + 12;
  }
  function drawActionBtn(y, label, bg, fg, fn, clip) {
    const h = 64;
    ctx.fillStyle = bg; rr(24, y, CW - 48, h, 18); ctx.fill();
    font(24, "800"); ctx.fillStyle = fg || "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(lines(label, CW - 84, 1)[0] || label, CW / 2, y + h / 2 + 1);
    hit(24, y, CW - 48, h, fn, !!clip);
    return h + 12;
  }

  // ---- ZILLOW APP ----
  const Z_TABS = [
    { id: "all", label: "All" }, { id: "land", label: "Land" }, { id: "hangars", label: "Hangars" },
    { id: "homes", label: "Homes" }, { id: "biz", label: "Biz" }, { id: "owned", label: "Mine" },
  ];
  // The exchange shares the phone's surface, drag gestures and back stack.
  // A wide handset pins the chart beside the list or order ticket.
  const UP = "#59e7b0", DOWN = "#ff8179", INK = "#eaf1fc", MUTED = "#a4b6c9", AQUA = "#85dcff";
  const usd = (n, cents) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  const pct = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) + "%";
  const direction = n => n < 0 ? DOWN : n > 0 ? UP : AQUA;
  function txt(str, x, y, size, color, al, w, max) {
    ctx.textAlign = al || "left"; ctx.textBaseline = "alphabetic"; font(size, w || "600"); ctx.fillStyle = color;
    let q = String(str);
    if (max && ctx.measureText(q).width > max) {
      while (q.length > 1 && ctx.measureText(q + "…").width > max) q = q.slice(0, -1);
      q = q.trimEnd() + "…";
    }
    ctx.fillText(q, x, y);
  }
  function marketLine(y) { ctx.fillStyle = "#2b384a"; ctx.fillRect(26, y, CW - 52, 1.5); }
  function curve(a, x, y, w, h, col, deep, index) {
    const lo = Math.min(...a), hi = Math.max(...a), span = hi - lo, n = a.length;
    const Y = v => span > 1e-9 ? y + h - h * (v - lo) / span : y + h / 2;
    const path = function () {
      ctx.beginPath(); ctx.moveTo(x, Y(a[0]));
      if (n === 1) ctx.lineTo(x + w, Y(a[0]));
      for (let i = 1; i < n; i++) ctx.lineTo(x + w * i / (n - 1), Y(a[i]));
    };
    if (deep) {
      ctx.fillStyle = "#ffffff10";
      for (let i = 0; i < 4; i++) ctx.fillRect(x, y + h * i / 3, w, 1.5);
      path(); ctx.lineTo(x + w, y + h + 14); ctx.lineTo(x, y + h + 14); ctx.closePath();
      const gr = ctx.createLinearGradient(0, y, 0, y + h + 14); gr.addColorStop(0, col + "59"); gr.addColorStop(1, col + "00"); ctx.fillStyle = gr; ctx.fill();
      ctx.strokeStyle = "#ffffff55"; ctx.lineWidth = 2; if (ctx.setLineDash) ctx.setLineDash([3, 8]);
      ctx.beginPath(); ctx.moveTo(x, Y(a[0])); ctx.lineTo(x + w, Y(a[0])); ctx.stroke(); if (ctx.setLineDash) ctx.setLineDash([]);
    }
    ctx.strokeStyle = col; ctx.lineWidth = deep ? 4.5 : 3; ctx.lineJoin = ctx.lineCap = "round"; path(); ctx.stroke();
    if (deep) {
      const end = Y(a[n - 1]);
      for (const r of [13, 6]) { ctx.fillStyle = r === 13 ? col + "33" : col; ctx.beginPath(); ctx.arc(x + w, end, r, 0, Math.PI * 2); ctx.fill(); }
      const label = v => index ? v.toFixed(2) : usd(v, v < 10000);
      txt(n > 1 ? "From " + label(a[0]) : "First quote", x, y + h + 40, 21, MUTED, "left", "600", 216);
      txt("Now " + label(a[n - 1]), x + w, y + h + 40, 21, MUTED, "right", "600", 216);
    }
  }
  function marketHome() {
    ST.sSel = null; ST.sPicker = false; ST.scroll.stocks = ST.sReturn; ST.toast = null; ST.dirty = true;
  }
  function marketSelect(id) {
    ST.sReturn = ST.scroll.stocks; ST.sSel = id; ST.tradeQty = 1; ST.scroll.stocks = 0; ST.toast = null; ST.dirty = true;
  }
  CBZ.cityOpenStock = function (id) {
    const back = [ST.sSel, ST.sPicker, ST.sReturn, ST.scroll.stocks, ST.sFilter, ST.sIndustry, ST.tradeQty, ST.toast];
    ST.sSel = id || null; ST.sPicker = false; ST.sReturn = ST.scroll.stocks = 0;
    ST.toast = null; ST.tradeQty = 1; ST.sIndustry = ""; ST.sFilter = id && CBZ.businessDirectory?.byId(id)?.public === false ? "Private" : "Public";
    if (!open("stocks")) {
      [ST.sSel, ST.sPicker, ST.sReturn, ST.scroll.stocks, ST.sFilter, ST.sIndustry, ST.tradeQty, ST.toast] = back;
      return false;
    }
    return true;
  };
  // straight to one listing (the agent's cards, city/realtor_office.js): an id as zillowGet takes it
  CBZ.cityOpenListing = function (id) {
    if (!open("zillow")) return false;
    ST.zSel = id; ST.scroll.zillow = 0; ST.dirty = true;
    return true;
  };
  // Restrict painting and hit tests to rows actually on the glass. Private
  // firms can number in the hundreds, especially in a fully streamed city.
  function marketList(top, content) {
    const bottom = WIDE ? WB : BAR_Y, prevTop = _clipTop, prevBot = _clipBot;
    _clipTop = top; _clipBot = bottom;
    let y = top - ST.scroll.stocks;
    ctx.save(); ctx.beginPath(); ctx.rect(0, top, CW, bottom - top); ctx.clip();
    const row = (height, paintRow, item) => {
      if (y + height > top && y < bottom) paintRow(y, item);
      y += height;
    };
    content(row);
    ST.maxScroll.stocks = Math.max(0, y + ST.scroll.stocks - bottom + 18);
    ST.scroll.stocks = Math.min(ST.scroll.stocks, ST.maxScroll.stocks);
    if (ST.maxScroll.stocks > 0) {
      const h = bottom - top, thumb = Math.max(32, h * h / (h + ST.maxScroll.stocks));
      ctx.fillStyle = "#ffffff42"; ctx.fillRect(CW - 7, top + ST.scroll.stocks / ST.maxScroll.stocks * (h - thumb), 4, thumb);
    }
    ctx.restore(); _clipTop = prevTop; _clipBot = prevBot;
  }
  function siteCount(b) {
    if (b.properties != null) return b.properties.toLocaleString("en-US") + " properties managed";
    return b.count > 1 ? "Chain · " + b.count.toLocaleString("en-US") + " locations" : b.count === 1 ? "Independent · 1 location" : "No local branches";
  }
  function marketHeading(y, name, count) {
    ctx.fillStyle = "#1c2b3c"; ctx.fillRect(0, y, CW, 51);
    txt(name, 26, y + 34, 23, AQUA, "left", "700", 376);
    txt(count, CW - 26, y + 34, 22, MUTED, "right");
  }
  function quoteRow(y, b) {
    const q = b.quote, col = q ? direction(q.change) : MUTED;
    txt(b.name, 26, y + 34, 26, INK, "left", "700", q ? 290 : 402);
    if (q) {
      txt(usd(q.price, true), 486, y + 34, 25, INK, "right", "700", 161);
      txt(pct(q.change), 486, y + 68, 22, col, "right", "700", 119);
      curve(q.history.length ? q.history : [q.price], 293, y + 47, 69, 21, col);
      let note = "";
      if (b.held) note = b.held.toLocaleString("en-US") + (b.held === 1 ? " share" : " shares");
      else if (b.properties != null) note = b.properties + " properties";
      else if (b.count) note = b.count > 1 ? "Chain × " + b.count : "Independent";
      txt(q.sym + (note ? "  ·  " + note : ""), 26, y + 68, 21, MUTED, "left", "600", 258);
    } else {
      txt(siteCount(b), 26, y + 68, 22, MUTED, "left", "500", 400);
      txt("›", 478, y + 56, 37, AQUA, "right");
    }
    marketLine(y + 87);
    hit(0, y, CW, 88, () => marketSelect(b.key || b.id), true, b.name);
  }
  function marketSummary(y, entries, cash) {
    const owned = entries.filter(b => b.held), pool = owned.length ? owned : entries.filter(b => b.quote);
    if (!pool.length) return;
    // A constant basket of today's positions, or an equal-weight index rebased
    // to 100. Align samples at their newest observation, including new IPOs.
    const n = Math.max(1, ...pool.map(b => b.quote.history.length)), a = new Array(n).fill(0);
    for (const b of pool) {
      const q = b.quote, p = q.history, weight = b.held || 100 / (p[0] || q.price) / pool.length;
      for (let i = 0; i < n; i++) a[i] += weight * (p[Math.max(0, p.length - n + i)] || q.price);
    }
    const value = a[n - 1], delta = a[0] ? 100 * (value / a[0] - 1) : 0;
    txt(owned.length ? "Portfolio value" : "Market basket", 26, y + 35, 23, MUTED);
    txt(usd(cash) + " cash", 486, y + 35, 22, MUTED, "right", "600", 240);
    txt(owned.length ? usd(value, value < 100) : value.toFixed(2), 24, y + 97, 53, INK, "left", "800", 308);
    txt(pct(delta), 486, y + 92, 29, direction(delta), "right", "700", 150);
    curve(a, 28, y + 128, 450, WIDE ? 166 : 92, direction(delta), true, !owned.length);
    if (WIDE) {
      const prices = pool.map(b => b.quote.change), nUp = prices.filter(v => v > 0).length, nDown = prices.filter(v => v < 0).length;
      txt(nUp + " rising", 26, y + 387, 23, UP); txt(nDown + " falling", 486, y + 387, 23, DOWN, "right");
      ctx.fillStyle = "#435264"; ctx.fillRect(26, y + 350, 460, 7);
      ctx.fillStyle = UP; ctx.fillRect(26, y + 350, 460 * nUp / pool.length, 7);
      ctx.fillStyle = DOWN; ctx.fillRect(486 - 460 * nDown / pool.length, y + 350, 460 * nDown / pool.length, 7);
    }
  }
  function drawStocks() {
    const M = CBZ.stocks, quotes = M?.tape?.() || [], directory = CBZ.businessDirectory;
    const entries = quotes.map(q => {
      const b = directory?.forSymbol(q.sym);
      return { ...b, name: b?.name || q.name, key: q.sym, industry: b?.industry || "Other", quote: q, held: M.position(q.sym).qty };
    });
    const cash = g.cash || 0;
    if (ST.sSel) {
      const one = entries.find(b => b.key === ST.sSel || b.id === ST.sSel) || directory?.byId(ST.sSel);
      if (one && (one.quote || !one.public)) { drawStock(M, one, cash); return; }
      marketHome();
    }
    header("Stocks", () => { if (ST.sPicker) marketHome(); else goHome(); });
    if (WIDE) {
      ctx.fillStyle = C.line; ctx.fillRect(CW - 1, WT, 2, WB - WT);
      marketSummary(HEAD_Y, entries, cash);
    }
    const groups = new Map();
    const privateList = ST.sFilter === "Private";
    for (const b of privateList ? directory?.all() || [] : entries) {
      if ((privateList && b.public) || (ST.sFilter === "Portfolio" && !b.held)) continue;
      if (!groups.has(b.industry)) groups.set(b.industry, []);
      groups.get(b.industry).push(b);
    }
    const industries = [...groups.keys()].sort((a, b) => a.localeCompare(b));
    if (!groups.has(ST.sIndustry)) ST.sIndustry = "";
    const choose = name => { ST.sIndustry = name; ST.sPicker = false; ST.scroll.stocks = 0; ST.dirty = true; };
    right(function () {
      const y = WIDE ? WT + 10 : HEAD_Y;
      ["Public", "Private", "Portfolio"].forEach((name, i) => {
        const x = i * 162 + 13, selected = ST.sFilter === name;
        txt(name, x + 81, y + 39, 25, selected ? INK : MUTED, "center", "700");
        if (selected) { ctx.fillStyle = AQUA; rr(x + 16, y + 54, 130, 5, 2); ctx.fill(); }
        hit(x, y, 162, 60, () => { ST.sFilter = name; choose(""); }, false, name);
      });
      const more = ST.sPicker;
      txt(more ? "Choose industry" : ST.sIndustry || "All industries", 26, y + 103, 24, AQUA, "left", "700", 408);
      ctx.strokeStyle = AQUA; ctx.lineWidth = 3; ctx.beginPath();
      ctx.moveTo(456, y + (more ? 97 : 87)); ctx.lineTo(468, y + (more ? 86 : 98)); ctx.lineTo(480, y + (more ? 97 : 87)); ctx.stroke();
      hit(10, y + 60, 492, 62, () => {
        if (ST.sPicker) marketHome();
        else { ST.sReturn = ST.scroll.stocks; ST.sPicker = true; ST.scroll.stocks = 0; ST.dirty = true; }
      }, false, "Industries");
      marketList(y + 123, row => {
        if (more) {
          for (const name of ["", ...industries]) row(68, y => {
            txt(name || "All industries", 26, y + 44, 25, name === ST.sIndustry ? AQUA : INK, "left", "600", 387);
            if (name) txt(groups.get(name).length, 486, y + 44, 23, MUTED, "right");
            marketLine(y + 67); hit(0, y, CW, 68, () => choose(name), true, name || "All industries");
          });
          return;
        }
        if (!industries.length) {
          row(100, y => txt(ST.sFilter === "Portfolio" ? "No shares held" : "No companies available", 256, y + 75, 26, MUTED, "center"));
          return;
        }
        if (!WIDE && ST.sFilter !== "Private" && !ST.sIndustry) row(284, y => marketSummary(y, entries, cash));
        for (const name of industries) {
          if (ST.sIndustry && ST.sIndustry !== name) continue;
          const grp = groups.get(name);
          row(51, y => marketHeading(y, name, grp.length));
          for (const b of grp) row(88, quoteRow, b);
        }
      });
    });
  }
  function orderTicket(M, q, cash, y) {
    const pos = M.position(q.sym), cents = v => Math.round(v * 100) / 100;
    const total = (n, buy) => {
      const gross = cents(q.price * n);
      return cents(gross + (buy ? 1 : -1) * cents(gross * 0.005));
    };
    // Match the exchange's rounding at the last affordable share.
    let can = Math.max(0, Math.floor(cash / (q.price * 1.005)));
    if (can && total(can, true) > cash) can--;
    if (total(can + 1, true) <= cash) can++;
    const qty = ST.tradeQty === "max" ? 0 : ST.tradeQty;
    marketLine(y);
    txt("Cash", 26, y + 36, 23, MUTED);
    txt(usd(cash, true), 486, y + 36, 25, INK, "right", "700", 320);
    txt(pos.qty.toLocaleString("en-US") + (pos.qty === 1 ? " share" : " shares"), 26, y + 75, 23, MUTED, "left", "600", 213);
    txt(usd(pos.value || 0, true), 486, y + 75, 25, INK, "right", "700", 244);
    if (pos.qty) {
      txt("Profit / loss", 26, y + 114, 23, MUTED);
      txt((pos.pnl < 0 ? "−" : "+") + usd(Math.abs(pos.pnl), true), 486, y + 114, 24, direction(pos.pnl), "right", "700", 275);
    }
    const top = y + (pos.qty ? 136 : 97);
    [1, 10, 100, "max"].forEach((k, i) => {
      const x = 24 + i * 118, active = ST.tradeQty === k;
      ctx.fillStyle = active ? INK : "#223044"; rr(x, top, 110, 62, 16); ctx.fill();
      txt(k === "max" ? "Max" : k, x + 55, top + 40, 25, active ? "#10151d" : INK, "center", "700");
      hit(x, top, 110, 62, () => { ST.tradeQty = k; ST.dirty = true; }, true, String(k));
    });
    const action = (buy, n) => {
      const on = n > 0 && (!buy || n <= can), x = buy ? 24 : 262, t = top + 78;
      const label = buy ? "Buy" : "Sell", fg = on ? "#0a1821" : MUTED;
      ctx.fillStyle = on ? (buy ? UP : DOWN) : "#202a39"; rr(x, t, 226, 94, 21); ctx.fill();
      txt(label + (n ? " " + n.toLocaleString("en-US") : ""), x + 113, t + 39, 27, fg, "center", "800", 208);
      txt(n ? usd(total(n, buy), true) : buy ? "No cash" : "None held", x + 113, t + 72, 22, fg, "center", "600", 206);
      if (on) hit(x, t, 226, 94, () => {
        const result = buy ? M.buy(q.sym, n) : M.sell(q.sym, n);
        showToast(result.ok ? (buy ? "Bought " : "Sold ") + n.toLocaleString("en-US") + " for " + usd(buy ? result.total : result.proceeds, true)
          : result.reason === "cash" ? "Not enough cash" : "Order declined", result.ok);
      }, true, label);
    };
    action(true, qty || can); action(false, Math.min(qty || pos.qty, pos.qty));
    if (!drawToastBanner(top + 187)) txt("Totals include a 0.5% trading fee", 256, top + 210, 21, MUTED, "center");
  }
  function drawStock(M, b, cash) {
    const q = b.quote, places = b.locations || [];
    header(q ? q.sym : "Private company", marketHome);
    function overview(y) {
      txt(b.name, 26, y + 36, 31, INK, "left", "800", 460);
      txt(b.industry, 26, y + 71, 24, AQUA, "left", "600", 460);
      txt((q ? "Public" : "Private") + "  ·  " + siteCount(b), 26, y + 105, 22, MUTED, "left", "600", 460);
      if (q) {
        txt(usd(q.price, true), 24, y + 170, 52, INK, "left", "800", 301);
        txt(pct(q.change), 486, y + 164, 29, direction(q.change), "right", "700", 157);
        curve(q.history.length ? q.history : [q.price], 28, y + 202, 450, WIDE ? 158 : 117, direction(q.change), true);
      } else {
        marketLine(y + 136);
        txt("Shares unavailable", 26, y + 186, 27, INK, "left", "700");
        txt("This business is privately held.", 26, y + 224, 23, MUTED);
      }
    }
    if (WIDE) {
      ctx.fillStyle = C.line; ctx.fillRect(CW - 1, WT, 2, WB - WT);
      overview(HEAD_Y);
    }
    right(() => marketList(WIDE ? WT : HEAD_Y, row => {
      if (!WIDE) row(q ? 385 : 260, overview);
      if (q) {
        row(b.held ? 410 : 371, y => orderTicket(M, q, cash, y));
        if (q.event) row(57, y => {
          txt(q.event.reason, 26, y + 34, 23, INK, "left", "600", 321);
          txt(pct(q.event.pct), 486, y + 34, 23, direction(q.event.pct), "right");
        });
        if (q.ceo) row(51, y => {
          txt("CEO", 26, y + 33, 22, MUTED);
          txt(q.ceo, 486, y + 33, 23, INK, "right", "600", 381);
        });
      }
      if (places.length) row(51, y => marketHeading(y, b.properties != null ? "Headquarters" : "Locations", places.length));
      for (const place of places) row(89, y => {
        txt(place.name, 26, y + 34, 25, INK, "left", "700", 345);
        txt([place.address, place.district].filter(Boolean).join(" · "), 26, y + 68, 22, MUTED, "left", "500", 345);
        if (CBZ.fullMap?.setWaypoint && Number.isFinite(place.x) && Number.isFinite(place.z)) {
          txt("Route", 486, y + 52, 24, AQUA, "right", "700");
          hit(0, y, CW, 89, () => {
            CBZ.fullMap.setWaypoint(place.x, place.z, place.name, { exact: true });
            close(true);
          }, true, "Route");
        }
        marketLine(y + 88);
      });
    }));
  }

  let photoBook = false;
  function drawZillow() {
    const Ap = A();
    if (!photoBook && CBZ.homePhoto) { photoBook = true; CBZ.homePhoto.ask(function () { ST.dirty = true; }); }   // (which places have a filed picture)
    const fmt = (Ap && Ap.fmtMoney) || function (n) { return "$" + Math.round(n || 0); };
    const w = (Ap && Ap.zillowWallet) ? Ap.zillowWallet() : { total: 0, ownedCount: 0, hangarCount: 0, garageCount: 0 };

    if (ST.zSel && Ap && (Ap.zillowGet || Ap.zillowList)) {
      header("Zillow", function () { ST.zSel = null; ST.scroll.zillow = 0; ST.dirty = true; });
      drawWalletStrip("Funds " + fmt(w.total), w.ownedCount + " Owned · " + w.hangarCount + " Hangars", "#7fe0a5");
      let item = Ap.zillowGet ? Ap.zillowGet(ST.zSel) : null;
      if (!item && Ap.zillowList) {
        const all = Ap.zillowList(ST.zTab, ST.zSort).concat(Ap.zillowList("all", ST.zSort));
        for (let i = 0; i < all.length; i++) if (all[i].id === ST.zSel) { item = all[i]; break; }
      }
      if (!item) { ST.zSel = null; ST.dirty = true; return; }

      const rows = [];
      rows.push(function (y) {
        let h = 6;
        h += drawToastBanner(y + h);
        // Hero listing photo with crisp rounded corners & overlaid status pills
        const heroY = y + h, heroH = 256;
        if (heroY + heroH >= _clipTop && heroY <= _clipBot + 20) {
          drawThumbBox(24, heroY, CW - 48, heroH, 18, propertyPhoto(item), item.photoFallback, item.badge, true);
        }
        let px = 38;
        if (item.badge !== "HOME") {
          px += drawPill(px, heroY + heroH - 40, item.badge, badgeColor(item.badge)) + 8;
        }
        if (item.owned) drawPill(px, heroY + heroH - 40, item.isHome ? "YOUR HOME" : "OWNED", "#2bb673");
        else if (item.cleared) drawPill(px, heroY + heroH - 40, "BUILD READY", "#1f7a52");
        h += heroH + 16;
        font(31, "800"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
        lines(item.name, CW - 48, 2).forEach(function (l) { ctx.fillText(l, 24, y + h); h += 38; });
        font(22, "500"); ctx.fillStyle = C.dim;
        ctx.fillText(lines(item.subtitle + "  ·  " + item.dist + "m away", CW - 48, 1)[0] || "", 24, y + h); h += 34;
        font(34, "800"); ctx.fillStyle = item.owned ? "#7fe0a5" : "#4da3ff";
        ctx.fillText(item.owned ? "Owned · Value " + fmt(item.price) : fmt(item.price), 24, y + h); h += 46;
        font(22, "500"); ctx.fillStyle = "#cfd8e6";
        lines(item.blurb, CW - 48, 4).forEach(function (l) { ctx.fillText(l, 24, y + h); h += 30; });
        return h;
      });
      rows.push(function (y) {
        let h = 14;
        if (!item.owned && item.canBuy) {
          h += drawActionBtn(y + h, (item.takeOver ? "Take Over  " : "Buy Cash  ") + fmt(item.price), "#1f9d55", "#fff", function () {
            const r = Ap.zillowBuy(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        if (!item.owned && item.canFinance) {
          h += drawActionBtn(y + h, "Finance (20% Down " + fmt(item.financeDown) + ")", "#0f62fe", "#fff", function () {
            const r = Ap.zillowFinance(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        // by the week: whoever lets it waits at its street door (city/landlady.js)
        if (!item.owned && item.week != null && CBZ.landlady) {
          h += drawActionBtn(y + h, "Rent, " + fmt(item.week) + " a week", "#2c5ea8", "#fff", function () {
            const o = CBZ.landlady.offer(item.lot, true); if (o) Ap.zillowGps(item.id);
            showToast(o ? o.name + " has the key. She is at the door, eight to nine." : "Not to let.", !!o);
          }, true);
        }
        if (item.owned && item.canBuildHangar) {
          h += drawActionBtn(y + h, "Build Aircraft Hangar ($180K)", "#008fb3", "#fff", function () {
            const r = Ap.zillowBuildHangar(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        if (item.owned && item.canBuildGarage) {
          h += drawActionBtn(y + h, "Build Lockup Garage ($28K)", "#c97a10", "#fff", function () {
            const r = Ap.zillowBuildGarage(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        // the deed's own actions (an owned Frontier survey lot: its buildings)
        if (item.owned && item.actions) item.actions.forEach(function (a) {
          h += drawActionBtn(y + h, a.label, "#2f6b4f", "#fff", function () {
            const r = a.run() || { ok: false, msg: "" };
            showToast(r.msg, r.ok);
          }, true);
        });
        if (item.owned && item.hasHangar) {
          ctx.fillStyle = "rgba(0,168,198,.18)"; rr(24, y + h, CW - 48, 52, 14); ctx.fill();
          font(20, "700"); ctx.fillStyle = "#7be8ff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText("Hangar Built · Park Planes, Tanks & Cars Here", CW / 2, y + h + 26);
          h += 64;
        }
        if (item.owned && item.canDemolish) {
          h += drawActionBtn(y + h, "Demolish Building (" + fmt(item.demoCost) + ") to Clear Land", "#7a2a2a", "#ffd4d4", function () {
            const r = Ap.zillowDemolish(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        if (item.owned && item.badge === "HOME" && !item.isHome) {
          h += drawActionBtn(y + h, "Set As Main Home", "#2c5ea8", "#fff", function () {
            const r = Ap.zillowSetHome(item.id);
            showToast(r.msg, r.ok);
          }, true);
        }
        h += drawActionBtn(y + h, "Set GPS Waypoint (" + item.dist + "m)", "rgba(255,255,255,.12)", "#eef2f7", function () {
          const r = Ap.zillowGps(item.id);
          showToast(r.msg, r.ok);
        }, true);
        if (item.owned && item.source === "zillow") {
          h += drawActionBtn(y + h, "Sell Property", "rgba(255,79,74,.20)", "#ff9c99", function () {
            const r = Ap.zillowSell(item.id);
            showToast(r.msg, r.ok);
            if (r.ok) ST.zSel = null;
          }, true);
        }
        return h + 16;
      });
      listIn("zillow", 168, rows);
      return;
    }

    header("Zillow");
    drawWalletStrip("Funds " + fmt(w.total), w.ownedCount + " Owned · " + w.hangarCount + " Hangars", "#7fe0a5");
    drawTabs(Z_TABS, ST.zTab, "#0f62fe", function (id) { ST.zTab = id; ST.scroll.zillow = 0; ST.dirty = true; });
    drawSortBar(ST.zSort, "#0f62fe", function (mode) { ST.zSort = mode; ST.scroll.zillow = 0; ST.dirty = true; }, true);
    if (ST.zSort === "nearest" && CBZ.player && CBZ.player.pos) {
      nearestX = CBZ.player.pos.x;
      nearestZ = CBZ.player.pos.z;
    }
    const items = (Ap && Ap.zillowList) ? Ap.zillowList(ST.zTab, ST.zSort) : [];
    const rows = [];
    if (ST.toast && (ST.clock || 0) < ST.toastUntil) {
      rows.push(function (y) { return drawToastBanner(y + 4) + 4; });
    }
    if (!items.length) rows.push(emptyRow(ST.zTab === "owned" ? "No properties" : "No listings"));
    items.forEach(function (it) {
      rows.push(function (y) {
        const h = 124;
        // Skip offscreen rows so we never churn the 10-slot LRU thumbnail cache
        if (y + h < _clipTop - 12 || y > _clipBot + 14) return h;
        ctx.fillStyle = "rgba(255,255,255,.055)"; rr(18, y + 6, CW - 36, h - 12, 16); ctx.fill();
        ctx.strokeStyle = it.owned ? "rgba(43,182,115,.45)" : "rgba(255,255,255,.08)";
        ctx.lineWidth = 2; rr(18, y + 6, CW - 36, h - 12, 16); ctx.stroke();
        // Crisp left thumbnail photo
        const tx = 28, ty = y + 15, tw = 148, th = 94;
        drawThumbBox(tx, ty, tw, th, 11, propertyPhoto(it), it.photoFallback, it.badge, false);
        if (it.owned) drawMicroTag(tx + 6, ty + th - 26, it.isHome ? "YOUR HOME" : "OWNED", "rgba(43,182,115,0.92)");
        else if (it.canBuildHangar) drawMicroTag(tx + 6, ty + th - 26, "HANGAR OK", "rgba(0,143,179,0.92)");
        // Right text column
        const rx = tx + tw + 14, rw = CW - 30 - rx;
        const details = ST.zSort === "nearest" ? it.dist + "m · " + it.subtitle : it.subtitle + " · " + it.dist + "m";
        if (it.badge === "HOME") {
          // Real Zillow residential card: lead with bold Price, then Street Address, then bd · sqft (NO redundant HOME pill!)
          font(25, "800"); ctx.fillStyle = it.owned ? "#7fe0a5" : "#7cc0ff"; ctx.textAlign = "left"; ctx.textBaseline = "top";
          ctx.fillText(fmt(it.price), rx, y + 16);
          font(21, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
          ctx.fillText(lines(it.name, rw, 1)[0] || "", rx, y + 50);
          font(17, "500"); ctx.fillStyle = C.dim;
          ctx.fillText(lines(details, rw, 1)[0] || "", rx, y + 81);
        } else {
          drawPill(rx, y + 16, it.badge, badgeColor(it.badge));
          font(22, "800"); ctx.fillStyle = it.owned ? "#7fe0a5" : "#7cc0ff"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
          ctx.fillText(fmt(it.price), CW - 30, y + 30);
          font(22, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
          ctx.fillText(lines(it.name, rw, 1)[0] || "", rx, y + 52);
          font(17, "500"); ctx.fillStyle = C.dim;
          ctx.fillText(lines(details, rw, 1)[0] || "", rx, y + 83);
        }
        hit(18, y + 6, CW - 36, h - 12, function () { ST.zSel = it.id; ST.scroll.zillow = 0; ST.dirty = true; }, true);
        return h;
      });
    });
    listIn("zillow", 256, rows);
  }

  // ---- CARVANA APP ----
  const C_TABS = [
    { id: "cars", label: "Cars" }, { id: "pro", label: "Pro" }, { id: "military", label: "Armor" },
    { id: "air", label: "Air" }, { id: "boats", label: "Boats" }, { id: "mine", label: "Mine" },
  ];
  function drawCarvana() {
    const Ap = A();
    const fmt = (Ap && Ap.fmtMoney) || function (n) { return "$" + Math.round(n || 0); };
    const w = (Ap && Ap.zillowWallet) ? Ap.zillowWallet() : { total: 0, hangarCount: 0, garageCount: 0 };
    const pl = (Ap && Ap.carvanaPlaces) ? Ap.carvanaPlaces() : { garages: [], hangars: [] };

    if (ST.cSel && Ap && Ap.carvanaList) {
      header("Carvana", function () { ST.cSel = null; ST.scroll.carvana = 0; ST.dirty = true; });
      drawWalletStrip("Funds " + fmt(w.total), pl.garages.length + " Garages · " + pl.hangars.length + " Hangars", "#6be6ff");
      const all = Ap.carvanaList("all").concat(Ap.carvanaList("mine").filter(function (x) { return x.horse; }));
      let item = null;
      for (let i = 0; i < all.length; i++) if (all[i].id === ST.cSel) { item = all[i]; break; }
      if (!item) { ST.cSel = null; ST.dirty = true; return; }

      const rows = [];
      rows.push(function (y) {
        let h = 6;
        h += drawToastBanner(y + h);
        // Hero studio vehicle photo with crisp rounded corners & overlaid pills
        const heroY = y + h, heroH = 256;
        if (heroY + heroH >= _clipTop && heroY <= _clipBot + 20) {
          drawThumbBox(24, heroY, CW - 48, heroH, 18, item.photo, item.photoFallback, item.badge, true);
        }
        const bw = drawPill(38, heroY + heroH - 40, item.badge, badgeColor(item.badge));
        if (item.owned) drawPill(46 + bw, heroY + heroH - 40, "OWNED", "#2bb673");
        h += heroH + 16;
        font(32, "800"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
        lines(item.name, CW - 48, 2).forEach(function (l) { ctx.fillText(l, 24, y + h); h += 38; });
        font(22, "500"); ctx.fillStyle = C.dim;
        lines(item.sub, CW - 48, 2).forEach(function (l) { ctx.fillText(l, 24, y + h); h += 30; });
        h += 8;
        font(36, "800"); ctx.fillStyle = "#6be6ff";
        ctx.fillText(fmt(item.price), 24, y + h); h += 52;

        return h;
      });
      rows.push(function (y) {
        let h = 0;
        if (item.horse) {
          h += drawActionBtn(y + h, "Bring " + item.him + " here  " + fmt(CBZ.stable.HAUL), "#1f9d55", "#fff", function () { const r = Ap.carvanaSummon(item); showToast(r.msg, r.ok); }, true);
          if (item.at) h += drawActionBtn(y + h, "Show the stable", "#0f62fe", "#fff", function () { const r = Ap.gps(item.at.x, item.at.z, item.at.name); showToast(r && r.msg || item.at.name, true); }, true);
        } else if (item.kind === "boat") {
          h += drawActionBtn(y + h, (item.owned ? "Locate At Berth" : "Buy & Berth at Marina  " + fmt(item.price)), "#00a8c6", "#fff", function () {
            const r = Ap.carvanaBuy(item.id, "here");
            showToast(r.msg, r.ok);
          }, true);
        } else {
          // a car is driven to the kerb near you or onto your drive; a
          // helicopter flown to the nearest pad; armour left round the corner;
          // a plane only goes to a hangar (the button below)
          const heli = item.kind === "air" && Ap.carvanaIsHeli && Ap.carvanaIsHeli(item);
          const hereLabel = item.kind === "car" ? "Deliver to me  " : heli ? "Fly it to the nearest pad  " : item.kind === "armor" ? "Leave it near me  " : null;
          if (hereLabel) h += drawActionBtn(y + h, hereLabel + fmt(item.price), "#1f9d55", "#fff", function () {
            const r = Ap.carvanaBuy(item.id, "here");
            showToast(r.msg, r.ok);
          }, true);
          const drive = item.kind === "car" && Ap.carvanaHomeDrive ? Ap.carvanaHomeDrive() : null;
          if (drive) h += drawActionBtn(y + h, "Deliver home  " + fmt(item.price), "#2f9e5b", "#fff", function () {
            const r = Ap.carvanaBuy(item.id, "home");
            showToast(r.msg, r.ok);
          }, true);
          const hasDest = item.kind === "air" ? pl.hangars.length > 0 : (pl.garages.length > 0 || pl.hangars.length > 0);
          const destName = item.kind === "air"
            ? (pl.hangars[0] ? pl.hangars[0].name : "Need Hangar (Zillow)")
            : (item.kind === "armor"
              ? ((pl.hangars[0] || pl.garages[0]) ? (pl.hangars[0] || pl.garages[0]).name : "Need Hangar/Garage")
              : ((pl.garages[0] || pl.hangars[0]) ? (pl.garages[0] || pl.hangars[0]).name : "Need Garage/Hangar"));
          h += drawActionBtn(y + h, hasDest ? ("Deliver → " + destName) : destName, hasDest ? "#0f62fe" : "rgba(255,255,255,.10)", hasDest ? "#fff" : C.dim, function () {
            const r = Ap.carvanaBuy(item.id, "storage");
            showToast(r.msg, r.ok);
          }, true);
        }
        return h + 16;
      });
      listIn("carvana", 168, rows);
      return;
    }

    header("Carvana");
    drawWalletStrip("Funds " + fmt(w.total), pl.garages.length + " Garages · " + pl.hangars.length + " Hangars", "#6be6ff");
    drawTabs(C_TABS, ST.cTab, "#00a8c6", function (id) { ST.cTab = id; ST.scroll.carvana = 0; ST.dirty = true; });
    drawSortBar(ST.cSort, "#00a8c6", function (mode) { ST.cSort = mode; ST.scroll.carvana = 0; ST.dirty = true; });
    const items = (Ap && Ap.carvanaList) ? Ap.carvanaList(ST.cTab, ST.cSort) : [];
    const rows = [];
    if (ST.toast && (ST.clock || 0) < ST.toastUntil) {
      rows.push(function (y) { return drawToastBanner(y + 4) + 4; });
    }
    if (!items.length) rows.push(emptyRow(ST.cTab === "mine" ? "No stored vehicles" : "No vehicles"));
    items.forEach(function (it) {
      rows.push(function (y) {
        const h = 120;
        // Skip offscreen rows so we never churn the 10-slot LRU thumbnail cache
        if (y + h < _clipTop - 12 || y > _clipBot + 14) return h;
        ctx.fillStyle = "rgba(255,255,255,.055)"; rr(18, y + 6, CW - 36, h - 12, 16); ctx.fill();
        ctx.strokeStyle = it.owned ? "rgba(0,168,198,.45)" : "rgba(255,255,255,.08)";
        ctx.lineWidth = 2; rr(18, y + 6, CW - 36, h - 12, 16); ctx.stroke();
        // Crisp left studio vehicle thumbnail
        const tx = 28, ty = y + 14, tw = 148, th = 92;
        drawThumbBox(tx, ty, tw, th, 11, it.photo, it.photoFallback, it.badge, false);
        if (it.kind === "stored") drawMicroTag(tx + 6, ty + th - 26, it.tag || "STORED", "rgba(0,168,198,0.92)");
        else if (it.owned) drawMicroTag(tx + 6, ty + th - 26, "OWNED", "rgba(43,182,115,0.92)");
        // Right text column
        const rx = tx + tw + 14, rw = CW - 30 - rx;
        drawPill(rx, y + 15, it.badge, badgeColor(it.badge));
        font(22, "800"); ctx.fillStyle = it.owned ? "#7fe0a5" : "#6be6ff"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(it.kind === "stored" ? (it.price > 0 ? fmt(it.price) : "STORED") : fmt(it.price), CW - 30, y + 29);
        font(23, "700"); ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.textBaseline = "top";
        const name = lines(it.name, rw, 2);
        name.forEach((l, i) => ctx.fillText(l, rx, y + (name.length === 1 ? 62 : 49) + i * 26));
        hit(18, y + 6, CW - 36, h - 12, function () {
          if (it.kind === "stored" && !it.horse) {
            const r = Ap.carvanaSummon(it);
            showToast(r.msg, r.ok);
          } else {
            ST.cSel = it.id; ST.scroll.carvana = 0; ST.dirty = true;
          }
        }, true);
        return h;
      });
    });
    listIn("carvana", 256, rows);
  }

  function camBadgeCol(b) {
    if (b === "HOME") return "#2f9e5b";
    if (b === "BIZ" || b === "BANK") return "#0f62fe";
    if (b === "HANGAR" || b === "GARAGE" || b === "VAULT") return "#d68910";
    if (b === "TURF" || b === "OPS") return "#b3261e";
    if (b === "SEC" || b === "PD") return "#2d6cdf";
    if (b === "LAND") return "#16a085";
    return "#4f6275";
  }

  function drawCams() {
    header("Security Cams");
    // Top-right LIVE pill
    ctx.fillStyle = "#2b1216"; rr(CW - 122, 82, 98, 34, 17); ctx.fill();
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(CW - 102, 99, 6, 0, Math.PI * 2); ctx.fill();
    font(19, "800"); ctx.fillStyle = "#fca5a5"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("LIVE", CW - 88, 99);

    const Ap = A();
    const ownedCams = Ap && Ap.camsList ? Ap.camsList("owned") : [];
    const cityCams = Ap && Ap.camsList ? Ap.camsList("city") : [];
    const tab = ST.camTab === "city" ? "city" : "owned";
    const cams = tab === "city" ? cityCams : ownedCams;

    // Tab pills: My Places | City Cams
    const tabs = [
      { id: "owned", label: "My Places (" + ownedCams.length + ")" },
      { id: "city", label: "City Cams (" + cityCams.length + ")" },
    ];
    const tw = (CW - 58) / 2;
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i], tx = 24 + i * (tw + 10), ty = 136, active = tab === t.id;
      ctx.fillStyle = active ? "#1b7a58" : "#1c222b";
      rr(tx, ty, tw, 38, 12); ctx.fill();
      font(20, "700"); ctx.fillStyle = active ? "#ffffff" : C.dim;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(t.label, tx + tw / 2, ty + 19);
      hit(tx, ty, tw, 38, function () {
        if (ST.camTab !== t.id) { ST.camTab = t.id; ST.camId = null; ST.scroll.cams = 0; }
      });
    }

    if (!cams.length) {
      syncCamFeed(null);
      ctx.fillStyle = "#121821"; rr(24, 196, CW - 48, 340, 20); ctx.fill();
      ctx.strokeStyle = "#263242"; ctx.lineWidth = 2; rr(24, 196, CW - 48, 340, 20); ctx.stroke();
      iconCams(CW / 2 - 52, 224, 104);
      font(28, "700"); ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(tab === "owned" ? "No Owned Properties Yet" : "No Cameras Online", CW / 2, 342);
      font(21, "500"); ctx.fillStyle = C.dim;
      const msg = tab === "owned"
        ? "Buy a home, business, hangar, or compound on Zillow to monitor its live CCTV feeds here."
        : "City security cameras are offline.";
      const ml = lines(msg, CW - 104, 3);
      for (let i = 0; i < ml.length; i++) ctx.fillText(ml[i], CW / 2, 384 + i * 28);
      if (tab === "owned") {
        // Open Zillow button
        ctx.fillStyle = "#0f62fe"; rr(48, 474, 198, 46, 12); ctx.fill();
        font(21, "700"); ctx.fillStyle = "#fff"; ctx.textBaseline = "middle";
        ctx.fillText("Open Zillow", 147, 497);
        hit(48, 474, 198, 46, function () { setApp("zillow"); });
        // Preview City Cams button
        ctx.fillStyle = "#263547"; rr(266, 474, 198, 46, 12); ctx.fill();
        ctx.fillStyle = "#dbe7f5";
        ctx.fillText("City Cams", 365, 497);
        hit(266, 474, 198, 46, function () { ST.camTab = "city"; ST.camId = null; ST.scroll.cams = 0; });
      }
      return;
    }

    // Active camera selection
    let selIdx = 0;
    if (ST.camId) {
      for (let i = 0; i < cams.length; i++) if (cams[i].id === ST.camId) { selIdx = i; break; }
    }
    const sel = cams[selIdx];
    ST.camId = sel.id;
    syncCamFeed(sel);

    // Monitor outer frame + top OSD status strip (above CAM_VP so live GPU texture never covers text!)
    ctx.fillStyle = "#0a0e14"; rr(20, 182, CW - 40, 310, 14); ctx.fill();
    ctx.strokeStyle = "#2a3b4d"; ctx.lineWidth = 2; rr(20, 182, CW - 40, 310, 14); ctx.stroke();
    // Top OSD header bar (y = 184..214)
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(38, 199, 5.5, 0, Math.PI * 2); ctx.fill();
    font(17, "800"); ctx.fillStyle = "#e6f2ed"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(sel.channelCode + "  ·  " + sel.camLabel.toUpperCase(), 50, 199);
    font(17, "600"); ctx.fillStyle = "#89a3b8"; ctx.textAlign = "right";
    ctx.fillText(clockText() + "  " + (selIdx + 1) + "/" + cams.length, CW - 32, 199);
    // Dark inner glass backing under live GPU camFeed quad
    ctx.fillStyle = "#080c10"; ctx.fillRect(CAM_VP.x, CAM_VP.y, CAM_VP.w, CAM_VP.h);

    // Bottom control bar (y = 500..554): < Prev | Name & Distance | Next > | GPS
    const cy = 500;
    ctx.fillStyle = "#1c2530"; rr(22, cy, 56, 52, 12); ctx.fill();
    font(28, "700"); ctx.fillStyle = "#e8f0f8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("‹", 50, cy + 25);
    hit(22, cy, 56, 52, function () {
      const next = (selIdx - 1 + cams.length) % cams.length;
      ST.camId = cams[next].id;
      if (CBZ.cctvPhoneFeed) { try { CBZ.cctvPhoneFeed.renderNow(cams[next]); } catch (e) {} }
    });

    // Selected camera title + sub
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    font(22, "700"); ctx.fillStyle = C.text;
    const tName = lines(sel.propName, 250, 1)[0] || sel.propName;
    ctx.fillText(tName, 88, cy + 2);
    font(18, "600"); ctx.fillStyle = "#7fe0a5";
    ctx.fillText(sel.camLabel + " · " + sel.dist + " m", 88, cy + 29);

    // Next >
    ctx.fillStyle = "#1c2530"; rr(346, cy, 56, 52, 12); ctx.fill();
    font(28, "700"); ctx.fillStyle = "#e8f0f8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("›", 374, cy + 25);
    hit(346, cy, 56, 52, function () {
      const next = (selIdx + 1) % cams.length;
      ST.camId = cams[next].id;
      if (CBZ.cctvPhoneFeed) { try { CBZ.cctvPhoneFeed.renderNow(cams[next]); } catch (e) {} }
    });

    // GPS button
    ctx.fillStyle = "#1d7a52"; rr(410, cy, 80, 52, 12); ctx.fill();
    font(20, "800"); ctx.fillStyle = "#ffffff";
    ctx.fillText("GPS", 450, cy + 26);
    hit(410, cy, 80, 52, function () {
      if (Ap && Ap.camsGps) {
        const res = Ap.camsGps(sel);
        showToast(res && res.msg ? res.msg : ("GPS set to " + sel.propName), !!(res && res.ok));
      }
    });

    if (ST.toast && !WIDE) {
      ctx.fillStyle = ST.toastOk ? "#15472d" : "#5c1c1c";
      rr(24, 558, CW - 48, 34, 10); ctx.fill();
      font(18, "700"); ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ST.toast, CW / 2, 575);
    }

    // Scrollable camera list
    const listTop = ST.toast ? 598 : 562;
    const rows = cams.map(function (c) {
      return function (y) {
        const h = 82, active = c.id === sel.id;
        ctx.fillStyle = active ? "#152a24" : "#151a22";
        rr(22, y + 4, CW - 44, h - 8, 14); ctx.fill();
        ctx.strokeStyle = active ? "#2dd48f" : "#242c38";
        ctx.lineWidth = active ? 2.5 : 1.5;
        rr(22, y + 4, CW - 44, h - 8, 14); ctx.stroke();

        // Badge pill
        ctx.fillStyle = camBadgeCol(c.propBadge);
        rr(34, y + 16, 74, 24, 6); ctx.fill();
        font(15, "800"); ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(c.propBadge, 71, y + 28);

        // Channel code under badge
        font(15, "700"); ctx.fillStyle = active ? "#7fe0a5" : C.dim;
        ctx.fillText(c.channelCode, 71, y + 58);

        // Property name & angle
        ctx.textAlign = "left"; ctx.textBaseline = "top";
        font(22, "700"); ctx.fillStyle = C.text;
        const rn = lines(c.propName, 265, 1)[0] || c.propName;
        ctx.fillText(rn, 120, y + 14);
        font(18, "500"); ctx.fillStyle = active ? "#a7f3d0" : C.dim;
        ctx.fillText(c.camLabel + "  ·  " + c.dist + " m", 120, y + 44);

        // Right-side status
        if (active) {
          ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(CW - 92, y + 41, 5, 0, Math.PI * 2); ctx.fill();
          font(16, "800"); ctx.fillStyle = "#fca5a5"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
          ctx.fillText("LIVE", CW - 82, y + 41);
        } else {
          font(18, "700"); ctx.fillStyle = "#6b7d91"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
          ctx.fillText("VIEW ›", CW - 36, y + 41);
        }

        hit(22, y + 4, CW - 44, h - 8, function () {
          ST.camId = c.id;
          if (CBZ.cctvPhoneFeed) { try { CBZ.cctvPhoneFeed.renderNow(c); } catch (e) {} }
        }, true);
        return h;
      };
    });
    if (WIDE) { if (ST.toast) rows.unshift(function (y) { return drawToastBanner(y + 4) + 4; }); rows.forEach(function (r) { r.col = 1; }); }
    listIn("cams", listTop, rows);
  }

  function paint() {
    if (!ST.open) return;
    if (!ensureCanvas()) return;
    if (ctx.setTransform) ctx.setTransform(cvScale, 0, 0, cvScale, 0, 0);
    ST.hits.length = 0;
    lastClock = clockText();
    const gr = ctx.createLinearGradient(0, 0, 0, CH);
    gr.addColorStop(0, C.bg1); gr.addColorStop(1, C.bg0);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, CH, CH);
    if (WIDE) ctx.translate(0, -SHIFT);
    statusBar();
    const Ap = A();
    const conv = Ap ? Ap.conv() : null;
    const ring = Ap ? Ap.ringing() : null;
    lastCall = conv?.state;
    if (!conv) ST.callList = "";
    if (conv) { syncCamFeed(null); drawCall(conv); }
    else if (ring) { syncCamFeed(null); drawIncoming(ring); }
    else if (ST.app === "news") { syncCamFeed(null); drawNews(); }
    else if (ST.app === "calls") { syncCamFeed(null); drawCalls(); }
    else if (/^(?:threads|thread|newmsg)$/.test(ST.app) && CBZ.messagesScreen && CBZ.messages) { syncCamFeed(null); CBZ.messagesScreen.draw(UI, ST.app, ST.thread); toastOver(); }
    else if (ST.app === "chat") { syncCamFeed(null); drawChat(); }
    else if (ST.app === "gang") { syncCamFeed(null); drawGang(); }
    else if (ST.app === "arrests") { syncCamFeed(null); drawDirectory(); }
    else if (ST.app === "social" && CBZ.hollerScreen) CBZ.hollerScreen.draw(UI);
    else if (ST.app === "stocks") { syncCamFeed(null); drawStocks(); }
    else if (ST.app === "rounds") { syncCamFeed(null); drawRounds(); }
    else if (ST.app === "zillow") { syncCamFeed(null); drawZillow(); }
    else if (ST.app === "carvana") { syncCamFeed(null); drawCarvana(); }
    else if (ST.app === "cams") drawCams();
    else { syncCamFeed(null); drawHome(); }
    homeBar();
    // the corners of the glass are round like the case's
    if (ctx.setTransform) ctx.setTransform(cvScale, 0, 0, cvScale, 0, 0);
    const gw = WIDE ? CH : CW, gh = WIDE ? CW : CH, R = 46; ctx.fillStyle = "#0b0c0f";
    for (const c of [[0, 0, 1, 1], [gw, 0, -1, 1], [0, gh, 1, -1], [gw, gh, -1, -1]]) { ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + c[2] * R, c[1]); ctx.quadraticCurveTo(c[0] + c[2] * R * 0.2, c[1] + c[3] * R * 0.2, c[0], c[1] + c[3] * R); ctx.closePath(); ctx.fill(); }
    tex.needsUpdate = true;
    ST.dirty = false; ST.paintT = 0;
  }

  // ---------------------------------------------------------------- where the handset sits
  // Camera space, one layout for both views: a phone held up at reading
  // distance, right of centre on a wide screen, centred on a tall one.
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
  // the bar along the bottom (systems/inventory.js #hotbar): the handset stands
  // ABOVE it, never over it. Its top as a fraction of the view, re-read twice
  // a second (it grows and shrinks with what you carry).
  let barTop = 1, barReadT = 0;
  function readBar() {
    barTop = 1;
    const hb = typeof document !== "undefined" && document.getElementById ? document.getElementById("hotbar") : null;
    if (!hb || !hb.getBoundingClientRect || hb.style.display === "none") return;
    const r = hb.getBoundingClientRect(), cr = canvasRect();
    if (r.height > 0 && cr.height > 0) barTop = Math.max(0.5, Math.min(1, (r.top - cr.top) / cr.height));
  }
  let _ins = null, _insT = 0;                      // (the notch moves when the phone is turned, and not in every frame)
  function insets() { const t = Date.now(); if (t - _insT > 900) { _insT = t; try { _ins = CBZ.touchMode && CBZ.safeInsets ? CBZ.safeInsets() : null; } catch (e) { _ins = null; } } return _ins; }
  function layout() {
    const cam = lens();
    const fov = (cam && cam.fov) || 62, aspect = (cam && cam.aspect) || 1.6;
    /* (before the near plane, wherever that is. In the air the camera's near plane is at 4 m, systems/camera.js, and a
       handset half a metre off was cut away whole: the phone was out, the HUD had stood down for it, and there was no phone) */
    const d = Math.max(0.5, ((cam && cam.near) || 0) * 1.25);
    const halfH = d * Math.tan(fov * Math.PI / 360), halfW = halfH * aspect;
    // vertical window, as fractions of the view from the top: a margin under
    // the top edge, and the bottom a little clear of the hotbar
    // (its head under the notch, and on a phone held upright as high as there is room: 0.80 of it left the tabs 20 px)
    const up = aspect < 0.75, sf = insets(), ih = (typeof innerHeight === "number" && innerHeight) || 720;
    const topMin = Math.max(0.04, sf && sf.top ? (sf.top + 6) / ih : 0), botMax = Math.min(0.97, barTop - 0.015);
    let hf = Math.min(up ? 0.90 : 0.80, botMax - topMin);
    setWide(!!CBZ.touchMode && aspect > 1.15 && ih < 500);
    if (WIDE) {                                      // turned: BODY.w is its height
      const top = Math.max(0.03, topMin - 0.01); hf = Math.min(botMax - top, 1.8 * halfW * BODY.w / BODY.h / (2 * halfH));
      const s = 2 * halfH * hf / BODY.w / (1 + halfH * hf * BODY.d / BODY.w / d); return { x: 0, y: halfH * (1 - 2 * (top + (botMax - top) / 2)), z: -d, s: s, w: s * BODY.w, h: s * BODY.h, halfW: halfW, halfH: halfH };
    }
    let H = 2 * halfH * hf;
    const Wd = H * BODY.w / BODY.h;
    if (Wd > 2 * halfW * 0.86) { H = 2 * halfW * 0.86 * BODY.h / BODY.w; hf = H / (2 * halfH); }
    const w = H * BODY.w / BODY.h;
    const x = aspect > 1.15 ? Math.min(halfW * 0.42, halfW - w * 0.62) : 0;
    const cf = Math.max(topMin + hf / 2, Math.min(0.515, botMax - hf / 2));          // centre, fraction from the top
    return { x: x, y: halfH * (1 - 2 * cf), z: -d, s: H / BODY.h, w: w, h: H, halfW: halfW, halfH: halfH };
  }
  /* WHERE THE HANDSET IS ON SCREEN, in client pixels (the whole body, not just
     the glass). speech.js puts the voice on the line beside it, and the frame
     below keeps every HUD control off it. */
  let RECT = null;
  function screenRect() {
    if (!ST.open || !VIEW || !VIEW.visible) return null;
    const L = layout(), cr = canvasRect();
    const fx = function (x) { return cr.left + (0.5 + x / (2 * L.halfW)) * cr.width; };
    const fy = function (y) { return cr.top + (0.5 - y / (2 * L.halfH)) * cr.height; };
    const w = WIDE ? L.h : L.w, h = WIDE ? L.w : L.h;
    return { left: fx(L.x - w / 2), right: fx(L.x + w / 2), top: fy(L.y + h / 2), bottom: fy(L.y - h / 2) };
  }
  CBZ.phoneScreenRect = function () { return ST.open ? RECT : null; };

  /* NOTHING FROM THE WORLD'S HUD ON THE GLASS (owner, iPad: "when you're on
     the phone, the buttons to interact overlap with the hang-up button").
     The handset sits right of centre at 80% of the view's height, and the
     touch cluster (FIRE, JUMP, the verb dock left of it), the verb chips and
     the wheel all live in that same lower right. They stayed up while the
     phone was out, drew over the call screen, and, being DOM above the
     canvas, took the finger before the glass ever saw it. So while the phone
     is up, any of them whose box crosses the handset's box is hidden and
     untouchable (body.city-phone-up + .phone-covered), and given back the
     moment it is put away. Taps then reach the glass first (this file's
     capture listeners), and only off the glass the world. */
  // (and the lines of words: who shot whom, what you picked up, the way arrow, the cargo bar were drawn across the call)
  // Cover the whole bomb selector, including its status overlay. Its cells aren't .tvbtn controls.
  const HUD_SEL = "#tbtns > *, #tveh > canvas, #tveh .tvbtn, #tvStores, #tstick, #interact, #survVerbs, #hotbar, .tpill, #cRadar, #minimap, #hudPauseBtn, #cTopRight, #cObj, #cityKillFeed, #pickupFeed, #waypointGuide, #cityGigBar, #cityLauncherHud, #citySwimPrompt, #cityFlightHud, #snowboard-hud, #cCluster, #liftPanel, .dz-btn, .hm-verb";
  let covered = [], coverT = 0, styled = false;
  function coverStyle() {
    if (styled || !document.head || !document.createElement) return;
    styled = true;
    const st = document.createElement("style");
    st.textContent = ".phone-covered{visibility:hidden!important;pointer-events:none!important}";
    try { document.head.appendChild(st); } catch (e) {}
  }
  function uncoverAll() {
    for (let i = 0; i < covered.length; i++) { try { covered[i].classList.remove("phone-covered"); } catch (e) {} }
    covered = [];
  }
  function coverHud(r) {
    if (!r || !document.querySelectorAll) return;
    coverStyle();
    let els = [];
    try { els = document.querySelectorAll(HUD_SEL); } catch (e) { els = []; }
    const now = [];
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const b = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!b || !(b.width > 0 && b.height > 0)) continue;
      // (visibility never moves a box, so a covered one measures true)
      if (b.right > r.left - 4 && b.left < r.right + 4 && b.bottom > r.top - 4 && b.top < r.bottom + 4) {
        el.classList.add("phone-covered"); now.push(el);
      }
    }
    for (let i = 0; i < covered.length; i++) if (now.indexOf(covered[i]) < 0) { try { covered[i].classList.remove("phone-covered"); } catch (e) {} }
    covered = now;
  }
  // the handset where the eye reads it; the hand under it is laid on this too
  function seatView() {
    const v = view(), L = layout();
    v.position.set(L.x, L.y, L.z);
    v.rotation.set(WIDE ? -0.012 : -0.05, L.x > 0 ? -0.07 : 0, WIDE ? Math.PI / 2 : 0);
    v.scale.setScalar(L.s);
    return L;
  }
  function placeView() {
    const L = seatView(), v = VIEW;
    // first person: the hand is in the same late pass and occludes the glass
    // where it should; third person: drawn over the world, nothing in front
    const fp = fpActive() && ST.fpFrame >= ST.frame - 2;
    v.traverse(function (o) { if (o.material && o.material.depthTest !== fp) { o.material.depthTest = fp; o.material.needsUpdate = true; } });
    v.visible = true;
    return L;
  }

  /* helditems.js calls this from fpsmode's viewmodel pass while the phone is
     the held thing: pose the right wrist under the handset (vm space). */
  /* THE HAND THAT HOLDS IT (first person): the palm and the fingers flat on
     its back, the thumb round the right edge (fphands.js slabHold). It was
     laid out by eye from the glass's corner with the pose of a hand closed
     round a 34 mm pipe, whatever the phone's size and the hand's: the fingers
     curled up through the case and four tips lay on the text. The hand is set
     ON the handset now: its frame is the handset's (VIEW, its tilt and all),
     its back plane on the case's back, its edge on the case's edge, in the
     hand's own size, so a small hand and the big phone of a small screen fit
     each other as well. `hand`: the hand's mesh (fpsmode.js scales it). */
  const _hq = new THREE.Quaternion(), _hm = new THREE.Matrix4(), _hs = new THREE.Vector3();
  const HAND_ON_BACK = new THREE.Quaternion();              // palm to you, fingers up: the hand's X, Y, Z in the handset's frame
  if (_hm.makeBasis) HAND_ON_BACK.setFromRotationMatrix(_hm.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)));
  const WRIST_BELOW = 0.026;                                // the case's foot stands this far up the palm from the wrist (hand metres)
  CBZ.phoneFpHold = function (vm, T, hand) {
    const FPH = CBZ.fpHands;
    if (!ST.open || !vm || !T || !FPH || !FPH.slabHold) return false;
    ST.fpFrame = ST.frame;
    const L = seatView(), v = VIEW;
    vm.updateMatrix();
    vm.matrix.decompose(_v, _hq, _hs);
    const S = (hand ? hand.scale.x : 1.9) * _hs.x;          // camera units to one hand metre
    const h = FPH.slabHold(BODY.d * L.s / S);
    // the wrist, in the handset's own frame (camera units), then camera, then vm
    _v.set(L.w / 2 + S * h.edge, -L.h / 2 - S * WRIST_BELOW, -L.s * BODY.d / 2 + S * h.back);
    _v.applyQuaternion(v.quaternion).add(v.position);
    _m.copy(vm.matrix).invert();
    _v.applyMatrix4(_m);
    T.vis = true; T.hook = 0; T.curl = h.pose;
    T.x = _v.x; T.y = _v.y; T.z = _v.z; T.roll = 0.6; T.bend = 0.2;
    if (!T.handQ) T.handQ = new THREE.Quaternion();
    T.handQ.copy(_hq).invert().multiply(v.quaternion).multiply(HAND_ON_BACK);
    T.handW = 1;
    return true;
  };

  // ---------------------------------------------------------------- input: the glass
  const ray = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  function canvasRect() {
    const el = (CBZ.renderer && CBZ.renderer.domElement) || CBZ.canvas;
    return el && el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  }
  // -> {u, v, px, py} on the glass, {body:true} on the handset, or null
  function pick(cx, cy) {
    if (!VIEW || !VIEW.visible || !CBZ.camera) return null;
    const r = canvasRect();
    _ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    VIEW.updateMatrixWorld(true);
    ray.setFromCamera(_ndc, lens());
    const gl = ray.intersectObject(VIEW.userData.glass, false);
    if (gl.length && gl[0].uv) return { u: gl[0].uv.x, v: gl[0].uv.y, px: gl[0].uv.x * (WIDE ? CH : CW), py: (1 - gl[0].uv.y) * (WIDE ? CW : CH) };
    const bd = ray.intersectObject(VIEW.userData.body, false);
    return bd.length ? { body: true } : null;
  }
  /* A FINGER ON A GLASS THIS SMALL. The handset stands 290 px wide on a phone, so a pixel of its glass is half a real one: a
     tab was 20 px high, Buy and Sell 25, and one that landed beside it did nothing. `near` (in the glass's own pixels, worked
     out where the finger came down): the nearest button within that means it. */
  const FINGER = 13;                               // CSS pixels
  function tapAt(px, py, near) {
    ST.taps++; if (WIDE) py += SHIFT;               // (the page's own coordinates)
    let q = null, qd = near > 0 ? near : -1;
    for (let i = ST.hits.length - 1; i >= 0; i--) {
      const h = ST.hits[i];
      if (h.clip && (py < (h.clipTop || HEAD_Y) || py > h.clipBot)) continue;
      const d = Math.hypot(Math.max(h.x - px, 0, px - h.x - h.w), Math.max(h.y - py, 0, py - h.y - h.h));
      if (d === 0) { q = h; break; }
      if (d < qd) { qd = d; q = h; }
    }
    if (q) {
      const h = q;
      {
        try { h.fn(); } catch (e) {}
        if (CBZ.sfx) { try { CBZ.sfx("switch", { volume: 0.12, pitch: 2 }); } catch (e) {} }
        if (ST.open) paint();
        return true;
      }
    }
    return false;
  }
  function scrollBy(dy) {
    const a = ST.callList ? "call" : ST.app;
    if (!(a in ST.scroll)) return;
    ST.scroll[a] = Math.max(0, Math.min(ST.maxScroll[a] || 0, ST.scroll[a] + dy));
    ST.dirty = true;
  }
  let swallowClickUntil = 0;
  function down(cx, cy, id) {
    const p = pick(cx, cy);
    if (!p) return false;
    ST.drag = { id: id, x: cx, y: cy, py: p.px != null ? p.py : null, moved: 0, last: p.py };
    return true;
  }
  function move(cx, cy, id) {
    const D = ST.drag;
    if (!D || D.id !== id) return false;
    D.moved = Math.max(D.moved, Math.hypot(cx - D.x, cy - D.y));
    const p = pick(cx, cy);
    if (p && p.py != null && D.last != null) { scrollBy(D.last - p.py); D.last = p.py; }
    return true;
  }
  function up(cx, cy, id) {
    const D = ST.drag;
    if (!D || D.id !== id) return false;
    ST.drag = null;
    if (D.moved < 12 && D.py != null) {
      const p = pick(cx, cy);
      if (p && p.px != null) { const r = CBZ.touchMode ? RECT || screenRect() : null; tapAt(p.px, p.py, r && r.right > r.left ? FINGER * CW / ((WIDE ? r.bottom - r.top : r.right - r.left) * GLASS.w / BODY.w) : 0); }
    }
    return true;
  }
  // the game's own surface (the WebGL canvas): DOM panels above it keep their clicks
  function onGame(e) {
    const el = (CBZ.renderer && CBZ.renderer.domElement) || CBZ.canvas;
    return !e.target || e.target === el || e.target === document.body || e.target === document.documentElement;
  }
  addEventListener("mousedown", function (e) {
    if (!ST.open || !onGame(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    swallowClickUntil = performance.now() + 400;
    if (!down(e.clientX, e.clientY, "m")) close();     // a click off the phone puts it away
  }, true);
  addEventListener("mousemove", function (e) { if (ST.open && ST.drag) move(e.clientX, e.clientY, "m"); }, true);
  addEventListener("mouseup", function (e) {
    if (!ST.open && !ST.drag) return;
    if (ST.drag) { e.preventDefault(); e.stopImmediatePropagation(); up(e.clientX, e.clientY, "m"); }
  }, true);
  addEventListener("click", function (e) {
    if ((ST.open || performance.now() < swallowClickUntil) && onGame(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  addEventListener("wheel", function (e) {
    if (!ST.open) return;
    if (pick(e.clientX, e.clientY)) { e.preventDefault(); e.stopImmediatePropagation(); scrollBy(e.deltaY * 1.4); }
  }, { capture: true, passive: false });
  // touch: a finger on the glass is the phone's; anywhere else still walks and looks
  addEventListener("touchstart", function (e) {
    if (!ST.open || !onGame(e)) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (down(t.clientX, t.clientY, "t" + t.identifier)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }
  }, { capture: true, passive: false });
  addEventListener("touchmove", function (e) {
    if (!ST.open || !ST.drag) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (move(t.clientX, t.clientY, "t" + t.identifier)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }
  }, { capture: true, passive: false });
  const touchEnd = function (e) {
    if (!ST.drag) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (up(t.clientX, t.clientY, "t" + t.identifier)) { e.preventDefault(); e.stopImmediatePropagation(); swallowClickUntil = performance.now() + 400; }
    }
  };
  addEventListener("touchend", touchEnd, { capture: true, passive: false });
  addEventListener("touchcancel", function () { ST.drag = null; }, { capture: true });

  addEventListener("keydown", function (e) {
    if (g.mode !== "city" || g.state !== "playing") return;
    if (campaignLive()) return;                       // the story's own handset owns P
    const k = (e.key || "").toLowerCase();
    if (TYPE && e.target === TYPE) return;            // (he is writing: city/gangchat.js)
    if (ST.open) {
      if (k === "p" || k === "escape" || k === "backspace") {
        e.preventDefault(); e.stopImmediatePropagation();
        const Ap = A();
        if (k === "p") close();
        else if (Ap && Ap.conv() && Ap.conv().state === "talk") { Ap.hangup(); paint(); }
        else if (ST.app === "arrests") { jailBack(); paint(); }
        else if (ST.app === "chat" || ST.app === "thread" || ST.app === "newmsg") { stopType(); setApp("threads"); paint(); }
        else if (ST.app === "gang") { setApp("chat"); paint(); }
        else if (ST.app === "zillow" && ST.zSel) { ST.zSel = null; paint(); }
        else if (ST.app === "carvana" && ST.cSel) { ST.cSel = null; paint(); }
        else if (ST.app === "stocks" && (ST.sSel || ST.sPicker)) { marketHome(); paint(); }
        else if (ST.app === "social" && CBZ.hollerScreen && CBZ.hollerScreen.back()) paint();
        else if (ST.app !== "home") { goHome(); paint(); }
        else close();
      }
      return;
    }
    if (k === "p" && !e.repeat && !CBZ.cityMenuOpen) { e.preventDefault(); open(); }
  }, true);

  // ---------------------------------------------------------------- ringing
  // A short ringback on the phone speaker. Stop on connection or hang-up.
  let dialGain = null;
  function dialTone() {
    const ac = CBZ.getAudioCtx?.();
    if (ac?.state !== "running" || !CBZ.audioSfxBus) return;
    dialGain?.disconnect();
    const now = ac.currentTime, gain = dialGain = ac.createGain();
    gain.connect(CBZ.audioSfxBus());
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(.023, now + .04);
    gain.gain.setValueAtTime(.023, now + .92);
    gain.gain.linearRampToValueAtTime(0, now + 1);
    for (const f of [440, 480]) {
      const o = ac.createOscillator();
      o.frequency.value = f; o.connect(gain); o.start(now); o.stop(now + 1);
    }
  }

  function ringTone() {
    const actx = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
    if (!actx || actx.state !== "running") return;
    try {
      const t = actx.currentTime + 0.02;
      // The small handset speaker rolls off low end and adds a little edge.
      const speaker = actx.createBiquadFilter();
      speaker.type = "bandpass"; speaker.frequency.value = 1620; speaker.Q.value = .76;
      speaker.connect(CBZ.audioSfxBus());
      const notes = [988, 1319, 988, 1319];
      notes.forEach(function (f, i) {
        const o = actx.createOscillator(), gn = actx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(f, t + i * 0.16);
        gn.gain.setValueAtTime(0.0001, t + i * 0.16);
        gn.gain.exponentialRampToValueAtTime(0.05, t + i * 0.16 + 0.02);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.15);
        o.connect(gn); gn.connect(speaker);
        o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.17);
      });
    } catch (e) {}
  }

  // ---------------------------------------------------------------- the frame
  let wasRinging = false, lastCall;
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    ST.frame++;
    ST.clock = (ST.clock || 0) + dt;
    if (dialGain && !A()?.conv()?.dialing) { dialGain.disconnect(); dialGain = null; }
    if (g.mode !== "city") {
      if (ST.open) close(false);
      if (VIEW) VIEW.visible = false;
      return;
    }
    const Ap = A();
    const ring = Ap ? Ap.ringing() : null;
    if (ring) {
      ST.ringT -= dt;
      if (ST.ringT <= 0) { ST.ringT = 3; ringTone(); ST.buzzUntil = Date.now() + 900; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
      if (ST.open && !wasRinging) ST.dirty = true;
    } else ST.ringT = 0;
    if (!!ring !== wasRinging) { wasRinging = !!ring; ST.dirty = true; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
    if (!ST.open) { if (VIEW) VIEW.visible = false; return; }
    const P = CBZ.player;
    if (!P || P.dead || g.busted) { close(false); return; }
    // a gun came up, cuffs went on: it went back in the pocket
    const H = CBZ.heldItem;
    if (H && H.current && !P.driving) {
      if (H.current() === "phone") ST.inHand = true;
      else if (ST.inHand) { close(false); return; }
      else {                                         // opened behind the wheel, now on foot
        let ok = false;
        try { ok = !!H.select("phone"); } catch (e) { ok = false; }
        if (!ok) { close(false); return; }
        ST.inHand = true;
      }
    }
    barReadT -= dt;
    if (barReadT <= 0) { barReadT = 0.5; readBar(); }
    placeView();
    RECT = screenRect();
    coverT -= dt;
    if (coverT <= 0) { coverT = 0.2; coverHud(RECT); }
    // Refresh distance ordering while moving, without repeatedly scanning
    // the entire housing market when the player stands still.
    const pos = CBZ.player && CBZ.player.pos;
    const moved = ST.app === "zillow" && ST.zSort === "nearest" && !ST.zSel && pos &&
      Math.hypot(pos.x - nearestX, pos.z - nearestZ) >= 1;
    ST.paintT += dt;
    if (ST.app === "calls" && ST.paintT > 1) ST.dirty = true;
    if (ST.app === "chat" && CBZ.gangChat && (CBZ.gangChat.changed() !== ST.chatN || TYPE && ST.paintT > 0.45) || ST.app === "gang" && ST.paintT > 1) ST.dirty = true;
    if ((ring || /^(?:news|calls|threads|thread|newmsg)$/.test(ST.app) || ST.app !== "social" && Ap && Ap.conv()) && CBZ.hollerScreen && CBZ.hollerScreen.work(dt)) ST.dirty = true;
    // (the field of the page that has just come: its key is only known when it stands on the glass)
    if (ST.typeSoon && !ST.dirty) { ST.typeSoon = false; const h = ST.hits.find(function (q) { return q.word === "Write"; }); if (h) h.fn(); }
    if (/^(?:threads|thread|newmsg)$/.test(ST.app) && CBZ.messagesScreen) { const n = CBZ.messagesScreen.changed(), w = ST.app === "thread" && CBZ.messages.thread(ST.thread).writing; if (n !== ST.msgN || (TYPE || w) && ST.paintT > (w ? 0.12 : 0.45) || ST.toast && ST.paintT > 0.4) { ST.msgN = n; ST.dirty = true; } }
    if (ST.app === "social" && TYPE && ST.paintT > 0.45) ST.dirty = true;
    if (ST.app === "social" && CBZ.hollerScreen) { const HS = CBZ.hollerScreen, n = CBZ.holler ? CBZ.holler.changed() : 0; if (HS.work(dt) || n !== ST.hollerN || ST.paintT > 1 / HS.busy()) { ST.hollerN = n; ST.dirty = true; } }
    const conv = Ap?.conv();
    if (conv?.state !== lastCall) ST.dirty = true;
    const live = !!(ST.app === "stocks" || ST.app === "rounds" || moved || ring || conv);
    const toastDone = !!(ST.toast && (ST.clock || 0) >= ST.toastUntil);
    if (toastDone) { ST.toast = null; ST.dirty = true; }
    if (ST.dirty || (live ? ST.paintT > 0.25 : (ST.paintT > 1.0 && clockText() !== lastClock))) paint();
  }
  if (CBZ.onAlways) CBZ.onAlways(52.2, tick);

  CBZ.phoneAudit = function () {
    return {
      open: ST.open, app: ST.app, hits: ST.hits.length, opens: ST.opens, taps: ST.taps,
      view: !!(VIEW && VIEW.visible), rect: RECT, covered: covered.length, fp: ST.fpFrame >= ST.frame - 2, wide: WIDE, canvas: cv ? (WIDE ? CH + "x" + CW : CW + "x" + CH) : null,
      thumbs: thumbCache.size, thumbMax: THUMB_MAX,
      chip: CBZ.cityPhoneChip(), apps: A() ? A().audit() : null,
    };
  };
  // tests: tap a canvas pixel directly, read the hit list, set tab/sort
  CBZ._phoneTap = function (px, py) { if (ST.open) { paint(); return tapAt(px, py); } return false; };
  CBZ._phoneHits = function () { return ST.hits.map(function (h) { return { x: h.x, y: h.y - (WIDE ? SHIFT : 0), w: h.w, h: h.h, word: h.word }; }); };
  CBZ._phoneState = function () { return { app: ST.app, sSel: ST.sSel, sFilter: ST.sFilter, sIndustry: ST.sIndustry, zTab: ST.zTab, zSort: ST.zSort, zSel: ST.zSel, cTab: ST.cTab, cSort: ST.cSort, cSel: ST.cSel, camTab: ST.camTab, camId: ST.camId }; };
  CBZ._phoneView = function (opts) {
    opts = opts || {};
    if (opts.app != null) { ST.app = opts.app; }
    if (opts.zTab != null) { ST.zTab = opts.zTab; ST.zSel = null; ST.scroll.zillow = 0; }
    if (opts.zSort != null) { ST.zSort = opts.zSort; ST.scroll.zillow = 0; }
    if (opts.cTab != null) { ST.cTab = opts.cTab; ST.cSel = null; ST.scroll.carvana = 0; }
    if (opts.cSort != null) { ST.cSort = opts.cSort; ST.scroll.carvana = 0; }
    if (opts.camTab != null) { ST.camTab = opts.camTab; ST.camId = null; ST.scroll.cams = 0; }
    if (opts.camId != null) { ST.camId = opts.camId; }
    ST.dirty = true;
    if (ST.open) paint();
    return CBZ._phoneState();
  };
})();
