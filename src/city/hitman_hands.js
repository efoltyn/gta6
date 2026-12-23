/* ============================================================
   city/hitman_hands.js — WHAT THE HITMAN DOES WITH HIS HANDS AND EYES.

   OWNER (2026-09-27): "Stop breaking the fourth wall." No panels that name
   systems, no "press X to read" menus. So the verbs of the hitman's life are
   physical, and this file is the small kit every other hitman file uses:

     CBZ.hmHold       hold a paper up to your eyes (a folder, a newspaper, a
                      cable). A real plane in front of the camera; you can
                      still walk and look while you read it.
     CBZ.hmVerbs      the ONLY prompt: one verb for the thing in front of you,
                      "E  Answer". No title, no card. A tappable pill on touch.
     CBZ.hmInspect    lean in and look at a thing (the corkboard, the open gun
                      case, the TV): the camera eases in through CBZ.cineCam.
     CBZ.hmSay/hmCall a line said by someone: over his head, or by your hand
                      on the phone (CBZ.speech). Never a subtitle box.
     CBZ.hmBinoculars AIM with empty hands: binoculars. First person, a long
                      lens, a two-circle mask. Scouting is looking.

   ONLY WITH A HIT IN HAND (owner, Dec 23: "wtf are the binocular things and
   why can't I exit them"): anybody with empty hands who touched AIM had the
   whole glass blacked out, the button that ends it too. Without a job there
   are none, and while they are up "Put them down" stands on the glass.
   Binoculars are a CONTEXT, not a button (owner: "the binoculars button is
   dumb"): hold AIM (right mouse; the touch AIM control) with no gun out and
   the glasses come up; let go and they come down. Armed, AIM still aims the
   gun. Option/Alt stays as a desktop alias (the one key nothing else binds).
   No rangefinder readout: the lens and the mask are the whole picture.
   Zero per-frame cost when nothing is held, inspected or offered.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.game || typeof document === "undefined") return;
  const g = CBZ.game;

  function playing() { return g.mode === "city" && g.state === "playing"; }
  function touch() { return !!CBZ.touchMode; }
  function P() { return CBZ.player || null; }
  // hands cuffed behind your back: no paper held up, no glasses, no hand verbs
  function cuffed() { return !!(CBZ.arrest && CBZ.arrest.playerCuffed && CBZ.arrest.playerCuffed()); }
  function now() { return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000; }
  function clean(s) { return String(s == null ? "" : s).replace(/[—–]/g, ", ").replace(/[·•]/g, ","); }

  /* ---------------- one stylesheet ---------------- */
  const CSS = [
    ".hm-verb{position:fixed;left:50%;bottom:calc(19vh + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:48;",
    "display:none;align-items:center;gap:10px;padding:6px 14px 6px 8px;color:#f3efe6;font:500 17px/1.2 'Helvetica Neue',Helvetica,Arial,sans-serif;",
    "letter-spacing:.02em;text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 12px rgba(0,0,0,.6);pointer-events:none;white-space:nowrap;}",
    ".hm-verb.hm-on{display:flex;}",
    ".hm-key{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 6px;box-sizing:border-box;",
    "border:1.5px solid rgba(243,239,230,.85);border-radius:5px;font:700 14px/1 'Helvetica Neue',Helvetica,Arial,sans-serif;text-shadow:none;",
    "background:rgba(0,0,0,.35);}",
    ".hm-verb.hm-touch{pointer-events:auto;cursor:pointer;background:rgba(10,10,12,.55);border-radius:22px;padding:10px 20px;min-height:44px;box-sizing:border-box;",
    "-webkit-tap-highlight-color:transparent;touch-action:manipulation;}",
    ".hm-verb.hm-touch .hm-key{display:none;}",
    ".hm-bino{position:fixed;inset:0;z-index:46;pointer-events:none;display:none;}",
    ".hm-bino.hm-on{display:block;}",
    ".hm-bino b{display:none;position:absolute;right:calc(env(safe-area-inset-right,0px) + 20px);bottom:calc(env(safe-area-inset-bottom,0px) + 22px);z-index:2;pointer-events:auto;",
    "padding:0 22px;height:52px;line-height:52px;border-radius:26px;background:rgba(243,239,230,.92);color:#14161a;font:700 17px/52px 'Helvetica Neue',Helvetica,Arial,sans-serif;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}",
    "body.touch .hm-bino b{display:block;}",
    ".hm-bino i{position:absolute;inset:0;background:#030303;",
    "-webkit-mask-image:radial-gradient(circle at 37% 50%,transparent 0 23.5vmin,#000 25.5vmin),radial-gradient(circle at 63% 50%,transparent 0 23.5vmin,#000 25.5vmin);",
    "mask-image:radial-gradient(circle at 37% 50%,transparent 0 23.5vmin,#000 25.5vmin),radial-gradient(circle at 63% 50%,transparent 0 23.5vmin,#000 25.5vmin);",
    "-webkit-mask-composite:source-in;mask-composite:intersect;}",
    // (held upright they were a quarter of the picture's height: the two rings nearer each other, as wide as the screen)
    "@media (orientation:portrait){.hm-bino i{-webkit-mask-image:radial-gradient(circle at 45% 50%,transparent 0 42.5vmin,#000 45vmin),radial-gradient(circle at 55% 50%,transparent 0 42.5vmin,#000 45vmin);",
    "mask-image:radial-gradient(circle at 45% 50%,transparent 0 42.5vmin,#000 45vmin),radial-gradient(circle at 55% 50%,transparent 0 42.5vmin,#000 45vmin);}}",
    ".hm-fade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:69;transition:opacity .6s ease;}",
  ].join("");
  let dom = null;
  function ensureDom() {
    if (dom) return dom;
    if (!document.body) return null;
    const st = document.createElement("style"); st.id = "hitmanHandsCss"; st.textContent = CSS;
    (document.head || document.body).appendChild(st);
    dom = {};
    dom.verb = document.createElement("div"); dom.verb.className = "hm-verb";
    dom.key = document.createElement("span"); dom.key.className = "hm-key";
    dom.vtext = document.createElement("span");
    dom.verb.appendChild(dom.key); dom.verb.appendChild(dom.vtext);
    const tapVerb = function (e) { e.preventDefault(); e.stopPropagation(); useVerb(); };
    dom.verb.addEventListener("touchend", tapVerb, { passive: false });
    dom.verb.addEventListener("click", tapVerb);
    document.body.appendChild(dom.verb);
    dom.bino = document.createElement("div"); dom.bino.className = "hm-bino";
    dom.bino.appendChild(document.createElement("i"));
    const down = document.createElement("b"); down.textContent = "Put them down"; down.setAttribute("role", "button");
    const lower = function (e) { e.preventDefault(); e.stopPropagation(); aim.rmb = false; if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); bino.toggle(false); };
    down.addEventListener("touchstart", lower, { passive: false }); down.addEventListener("mousedown", lower);
    dom.bino.appendChild(down);
    document.body.appendChild(dom.bino);
    dom.fade = document.createElement("div"); dom.fade.className = "hm-fade";
    document.body.appendChild(dom.fade);
    return dom;
  }

  /* ================================================================
     HOLD — a paper in front of your eyes
     ================================================================ */
  const H = { mesh: null, tex: null, canvas: null, kind: null, onClose: null, t: 0, out: false, openedAt: 0 };
  function texFor(c) {
    c._cbzRead = "held";                          // (it fills the screen and is read: core/texfree.js)
    const t = new THREE.CanvasTexture(c);
    const R = CBZ.renderer;
    if (R && R.outputColorSpace === THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    try { t.anisotropy = R && R.capabilities ? Math.min(8, R.capabilities.getMaxAnisotropy()) : 4; } catch (e) {}
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    return t;
  }
  function ensureMesh() {
    if (H.mesh) return H.mesh;
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
    m.toneMapped = false;
    H.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    H.mesh.renderOrder = 9990;
    H.mesh.frustumCulled = false;
    H.mesh.visible = false;
    return H.mesh;
  }
  function hold(canvas, opts) {
    opts = opts || {};
    if (!canvas || !CBZ.camera || cuffed()) return false;
    const cam = CBZ.camera;
    if (!cam.parent && CBZ.scene) CBZ.scene.add(cam);
    const m = ensureMesh();
    if (m.parent !== cam) cam.add(m);
    if (H.canvas && H.canvas !== canvas && H.onClose) { const f = H.onClose; H.onClose = null; try { f(); } catch (e) {} }
    if (H.tex && H.canvas !== canvas) { H.tex.dispose(); H.tex = null; }
    if (!H.tex) H.tex = texFor(canvas);
    H.tex.needsUpdate = true;
    m.material.map = H.tex; m.material.needsUpdate = true;
    H.canvas = canvas; H.kind = opts.kind || "paper"; H.onClose = opts.onClose || null;
    // A SHEET MAY DECLARE ITS OWN TAP TARGETS (city/paper.js: a line you sign,
    // a row you mark). opts.onTap(u, v): a tap that lands ON the sheet, u, v
    // 0..1 across its canvas (v down); true = it hit a target, the sheet stays
    // up. opts.sticky: a tap elsewhere does not lower it either (you can tap
    // the person you are dealing with while you hold it). Neither given: any
    // tap lowers the paper, as before.
    H.onTap = typeof opts.onTap === "function" ? opts.onTap : null; H.sticky = !!opts.sticky;
    H.out = false; H.t = 0; H.openedAt = now();
    m.visible = true;
    bino.toggle(false);
    placeHeld(0);
    if (CBZ.sfx) { try { CBZ.sfx("pickup"); } catch (e) {} }
    return true;
  }
  function holdUpdate(canvas) {
    if (!H.mesh || !H.mesh.visible) return;
    if (canvas && canvas !== H.canvas) { hold(canvas, { kind: H.kind, onClose: H.onClose }); return; }
    if (H.tex) H.tex.needsUpdate = true;
  }
  function holdClose() {
    if (!H.mesh || !H.mesh.visible || H.out) return;
    H.out = true; H.t = 0;
  }
  function holdFinish() {
    if (H.mesh) H.mesh.visible = false;
    const f = H.onClose; H.onClose = null; H.canvas = null; H.out = false; H.onTap = null; H.sticky = false;
    if (f) { try { f(); } catch (e) {} }
  }
  function placeHeld(k) {
    // size the sheet to fit the view at distance d, whatever the fov / aspect
    const cam = CBZ.camera; const m = H.mesh; if (!cam || !m || !H.canvas) return;
    const d = 0.45;                          // (through the held things' own lens, city/mode.js: the world's near plane does not matter)
    const vh = 2 * d * Math.tan((cam.fov || 60) * Math.PI / 360);
    const vw = vh * (cam.aspect || 1.6);
    const ar = H.canvas.width / H.canvas.height;
    const fill = H.kind === "folder" ? 0.96 : 0.9;
    let w = vw * fill, h = w / ar;
    if (h > vh * fill) { h = vh * fill; w = h * ar; }
    m.scale.set(w, h, 1);
    // ease up from below, a breath of sway, a slight tilt like held paper
    const e = 1 - Math.pow(1 - Math.min(1, k), 3);
    const t = now();
    const sway = 0.004 * vh;
    m.position.set(Math.sin(t * 0.9) * sway, -vh * (1 - e) * 1.1 + Math.sin(t * 1.3) * sway * 0.7 - vh * 0.01, -d);
    m.rotation.set(-0.06 * (1 - e) - 0.02, 0, Math.sin(t * 0.7) * 0.006 + (H.kind === "news" ? -0.012 : 0.004));
  }
  // where on the held sheet a client point lands: { u, v } 0..1 across its
  // canvas (v down), or null when the point is off the sheet
  function heldUV(cx, cy) {
    const cam = CBZ.camera, m = H.mesh, R = CBZ.renderer;
    if (!cam || !m || !m.visible || !R || !R.domElement) return null;
    const rect = R.domElement.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    const nx = ((cx - rect.left) / rect.width) * 2 - 1, ny = -((cy - rect.top) / rect.height) * 2 + 1;
    const d = -m.position.z;
    if (!(d > 0)) return null;
    const hh = d * Math.tan((cam.fov || 60) * Math.PI / 360), hw = hh * (cam.aspect || 1.6);
    const px = nx * hw - m.position.x, py = ny * hh - m.position.y;       // the point on the sheet's plane, from its centre
    const u = px / m.scale.x + 0.5, v = 0.5 - py / m.scale.y;
    return (u >= 0 && u <= 1 && v >= 0 && v <= 1) ? { u: u, v: v } : null;
  }
  function tickHold(dt) {
    if (!H.mesh || !H.mesh.visible) return;
    if (!playing() || (P() && P().dead)) { holdFinish(); return; }
    if (cuffed() && !H.out) { H.out = true; H.t = 0; }       // the cuffs take the paper out of your hands
    H.t += dt;
    if (H.out) {
      const k = 1 - Math.min(1, H.t / 0.22);
      placeHeld(k);
      if (H.t >= 0.22) holdFinish();
      return;
    }
    placeHeld(Math.min(1, H.t / 0.32));
  }
  CBZ.hmHold = {
    open: hold, update: holdUpdate, close: holdClose,
    isOpen: function () { return !!(H.mesh && H.mesh.visible && !H.out); },
    kind: function () { return H.mesh && H.mesh.visible ? H.kind : null; },
    canvas: function () { return H.canvas; },
    // does a tap at this client point belong to the held sheet? (systems/touch.js
    // asks before it treats the tap as a tap on the world behind the paper)
    tapClaims: function (x, y) { return !!(H.mesh && H.mesh.visible && !H.out && (H.onTap || H.sticky) && heldUV(x, y)); },
  };

  /* ================================================================
     VERBS — the only prompt
     ================================================================ */
  /* THE VERBS ON THINGS ARE THE CITY'S VERBS. hmVerbs was a second registry:
     its own look test, its own caption and its own E listener, and on touch
     only that caption was a button. Each verb is now a zone in the one
     interaction registry (city/interactions.js), so E, Q and a tap on the
     thing all reach it, and nothing else fights for the key. The caption
     below is only the inspect view's (a modal camera, its own verb). */
  const V = { defs: new Map(), pending: [], text: "" };
  function busy() {
    const pl = P();
    return !playing() || !pl || !pl.pos || pl.dead || pl.driving || (CBZ.fullMap && CBZ.fullMap.active) ||
      CBZ.hmHold.isOpen() || I.active || bino.on || (CBZ.cineBusy && CBZ.cineBusy());
  }
  function wireDef(def) {
    const II = CBZ.interactions;
    if (!II || !II.registerZone) return false;
    const w = { x: null, z: null, pos: null, tok: null };      // one stable target per verb
    def._zone = II.registerZone({
      id: "hm-" + def.id, kind: "hm", thumb: "armed", prio: 10 + (def.prio || 0),
      find: function (px, pz, ctx) {
        if (busy()) return null;
        let tok = null;
        try { tok = def.find(px, pz, P()); } catch (e) { tok = null; }
        if (!tok) return null;
        if (tok.x != null) {
          const pl = P(), d = Math.hypot(tok.x - pl.pos.x, tok.z - pl.pos.z);
          if (d > 1.1 && !II.aimed(ctx, tok.x, tok.z, 0.35)) return null;
          w.x = tok.x; w.z = tok.z;
          w.pos = tok.y != null ? tok : null;
        } else { w.x = px; w.z = pz; w.pos = null; }
        w.tok = tok;
        return w;
      },
      options: [{
        id: "hm-" + def.id + "-use", slot: "e", prio: 5, campaignSafe: true, forceYes: true,
        label: function (t) { try { return typeof def.verb === "function" ? def.verb(t.tok) : def.verb; } catch (e) { return ""; } },
        canShow: function (t) { let v = ""; try { v = typeof def.verb === "function" ? def.verb(t.tok) : def.verb; } catch (e) {} return !!v; },
        onSelect: function (t) { try { def.onUse(t.tok); } catch (e) { if (window.console) console.error("[hmVerbs]", e); } },
      }],
    });
    return true;
  }
  function addVerb(def) {
    if (!def || !def.id) return;
    removeVerb(def.id);
    V.defs.set(def.id, def);
    if (!wireDef(def)) V.pending.push(def);
  }
  function removeVerb(id) {
    const d = V.defs.get(id);
    if (!d) return;
    V.defs.delete(id);
    const i = V.pending.indexOf(d); if (i >= 0) V.pending.splice(i, 1);
    if (d._zone && CBZ.interactions) CBZ.interactions.unregister(d._zone);
  }
  function flushPending() {
    while (V.pending.length && CBZ.interactions && CBZ.interactions.registerZone) wireDef(V.pending.shift());
  }
  function curHm() {
    const c = CBZ.interactions && CBZ.interactions.currentCand ? CBZ.interactions.currentCand() : null;
    return c && c.kind === "hm" ? c : null;
  }
  // the inspect view's caption (a modal camera; the world's verbs are the card's)
  function showVerb(text, key) {
    const D = ensureDom(); if (!D) return;
    text = clean(text || "");
    if (text === V.text && D.verb.classList.contains("hm-on") === !!text) return;
    V.text = text;
    if (!text) { D.verb.classList.remove("hm-on"); return; }
    D.key.textContent = key || "E";
    D.vtext.textContent = text;
    D.verb.classList.toggle("hm-touch", touch());
    D.verb.classList.add("hm-on");
  }
  function useVerb() {
    if (I.active) { inspectUse(); return true; }
    const c = curHm();
    if (!c || !c.zone || !c.zone.options) return false;
    return !!CBZ.interactions.fireOn(c, c.zone.options[0]);
  }
  CBZ.hmVerbs = { add: addVerb, remove: removeVerb,
    current: function () { const c = curHm(); if (!c) return null; const d = c.zone.options[0]; return { id: String(c.zone.id).replace(/^hm-/, ""), verb: typeof d.label === "function" ? d.label(c.t) : d.label }; },
    use: useVerb };

  /* ================================================================
     INSPECT — lean in and look
     ================================================================ */
  const I = { active: false, o: null, i: 0, prevRig: true, t: 0, swipe: null };
  function camChannel() { return CBZ.cineCam || null; }
  function inspectEnter(o) {
    const cc = camChannel();
    if (!cc || !o || I.active) return false;
    if (CBZ.cineBusy && CBZ.cineBusy()) return false;
    bino.toggle(false);
    if (CBZ.hmHold.isOpen()) holdClose();
    I.active = true; I.o = o; I.t = 0;
    I.i = Math.max(0, Math.min((o.stops || []).length - 1, o.index | 0));
    cc.active = true; cc.snap = false;
    aimStop();
    I.prevRig = !!(CBZ.playerChar && CBZ.playerChar.group && CBZ.playerChar.group.visible);
    showVerb("");
    return true;
  }
  function aimStop() {
    const cc = camChannel(); if (!cc || !I.o) return;
    const s = I.o.stops && I.o.stops.length ? I.o.stops[I.i] : I.o;
    const pos = s.pos || I.o.pos, look = s.look || I.o.look;
    if (!pos || !look) return;
    cc.x = pos.x; cc.y = pos.y; cc.z = pos.z; cc.lx = look.x; cc.ly = look.y; cc.lz = look.z;
    if (I.o.onStop && I.o.stops && I.o.stops.length) { try { I.o.onStop(I.i); } catch (e) {} }
    inspectVerbShow();
  }
  function inspectVerbShow() {
    const vs = I.o && I.o.verbs;
    let txt = "";
    if (vs && vs.length) { const v = vs[0]; try { txt = typeof v.verb === "function" ? v.verb(I.i) : v.verb; } catch (e) { txt = ""; } }
    I.verbText = txt;
    showVerb(txt, vs && vs[0] && vs[0].key);
  }
  function inspectStop(i) {
    if (!I.active || !I.o || !I.o.stops || !I.o.stops.length) return;
    const n = I.o.stops.length;
    I.i = ((i % n) + n) % n;
    aimStop();
    if (CBZ.sfx) { try { CBZ.sfx("pickup"); } catch (e) {} }
  }
  function inspectUse() {
    const vs = I.o && I.o.verbs;
    if (vs && vs.length && I.verbText) { try { vs[0].onUse(I.i); } catch (e) { if (window.console) console.error("[hmInspect]", e); } inspectVerbShow(); return; }
    inspectExit();
  }
  function inspectExit(silent) {
    if (!I.active) return;
    I.active = false;
    const cc = camChannel();
    if (cc && !(CBZ.cineBusy && CBZ.cineBusy())) cc.active = false;
    if (CBZ.playerChar && CBZ.playerChar.group && !(P() && P().dead)) CBZ.playerChar.group.visible = true;
    const o = I.o; I.o = null;
    showVerb("");
    if (!silent && o && o.onExit) { try { o.onExit(); } catch (e) {} }
  }
  function tickInspect(dt) {
    if (!I.active) return;
    const pl = P();
    if (!playing() || !pl || pl.dead) { inspectExit(); return; }
    if (CBZ.cineBusy && CBZ.cineBusy()) { I.active = false; I.o = null; showVerb(""); return; }
    const cc = camChannel(); if (cc && !cc.active) cc.active = true;
    I.t += dt;
    // the body would stand in the lens a foot from the cork: out of frame
    if (CBZ.playerChar && CBZ.playerChar.group && I.t > 0.15) CBZ.playerChar.group.visible = false;
  }
  CBZ.hmInspect = {
    enter: inspectEnter, exit: function () { inspectExit(); }, stop: inspectStop,
    active: function () { return I.active; }, index: function () { return I.i; },
    refreshVerb: function () { if (I.active) inspectVerbShow(); },
  };

  /* ================================================================
     SPOKEN LINES + CALLS
     No subtitle box. A line is said by someone: over his head when he is
     standing there (`by` = the ped), by your hand when he is on the phone
     (`by` = "phone"). Nobody to say it, nothing shown. Long authored lines
     are cut into breath-sized pieces (CBZ.speech keeps a line short and
     would otherwise drop the tail) and played one after another.
     ================================================================ */
  // the implementation lives in systems/speech.js (CBZ.speech.lines/pieces/then)
  function say(by, line) { return CBZ.speech ? CBZ.speech.lines([{ by: by, line: line }], null) : null; }
  function sayClear() { if (CBZ.speech) CBZ.speech.stopAll(); }
  function call(lines, onEnd) { return CBZ.speech ? CBZ.speech.lines(lines, onEnd) : (onEnd && onEnd(), null); }
  CBZ.hmSay = say; CBZ.hmSayClear = sayClear; CBZ.hmCall = call;
  CBZ.hmPieces = function (t) { return CBZ.speech ? CBZ.speech.pieces(t) : [String(t || "")]; };
  CBZ.sayLines = call; CBZ.speechPieces = CBZ.hmPieces;
  CBZ.sayThen = function (by, text, fn) { return CBZ.speech ? CBZ.speech.then(by, text, fn) : fn(text); };

  // a fade to black and back (sleep, a ride, a cut); cb runs while black
  CBZ.hmFade = function (cb, holdMs) {
    const D = ensureDom(); if (!D) { if (cb) cb(); return; }
    D.fade.style.opacity = "1";
    setTimeout(function () {
      try { if (cb) cb(); } catch (e) {}
      setTimeout(function () { D.fade.style.opacity = "0"; }, holdMs || 500);
    }, 620);
  };

  /* ================================================================
     BINOCULARS
     ================================================================ */
  const bino = {
    on: false, fov: 9, owned: true,
    toggle: function (on) {
      on = !!on;
      if (on === bino.on) return;
      const pl = P();
      if (on && (!playing() || !pl || pl.dead || pl.driving || CBZ.cityMenuOpen || I.active || !bino.owned)) return;
      bino.on = on;
      const D = ensureDom();
      if (on) {
        if (CBZ.hmHold.isOpen()) holdClose();
        // first person comes with them: binoculars up are an optic in your
        // hands (systems/fpsmode.js CBZ.viewForHands reads bino.on)
        bino.prevHolster = !!g.cityHolstered; g.cityHolstered = true;
        if (D) D.bino.classList.add("hm-on");
      } else {
        if (bino.prevHolster != null) g.cityHolstered = bino.prevHolster;
        bino.prevHolster = null;
        if (D) D.bino.classList.remove("hm-on");
      }
    },
  };
  function wrapScopeFov() {
    const orig = CBZ.cityScopeFov;
    if (orig && orig._hmBino) return;
    const w = function () { if (bino.on) return bino.fov; return orig ? orig.apply(this, arguments) : null; };
    w._hmBino = true;
    CBZ.cityScopeFov = w;
  }
  // AIM WITH EMPTY HANDS = GLASSES UP. Two sources of "aim held": our own
  // right-mouse (fpsmode only listens for it in first person / over a gun, so
  // a holstered third-person walker would never reach it) and fpsmode's aim
  // truth (CBZ.fpsAimHeld), which the touch AIM control writes. The glasses
  // rise on the PRESS only when nothing is in your hands, and fall on the
  // release, so aiming a gun and then holstering mid-aim never pops them.
  const aim = { rmb: false, was: false, byAim: false };
  // somebody to watch: a job he has taken (city/hitman.js). The President's walk (president_show.js) lifts them itself
  function wanted() { try { return bino.owned && !!(CBZ.hitmanJobs && CBZ.hitmanJobs.owns()); } catch (e) { return false; } }
  function emptyHanded() { return !(CBZ.playerArmed && CBZ.playerArmed()); }
  function tickBino() {
    const pl = P();
    let held = aim.rmb;
    if (!held && CBZ.fpsAimHeld) { try { held = !!CBZ.fpsAimHeld(); } catch (e) { held = false; } }
    if (held && !aim.was && !bino.on && wanted() && emptyHanded() && !cuffed()) { bino.toggle(true); aim.byAim = bino.on; }
    if (!held && aim.was && aim.byAim) bino.toggle(false);
    if (!bino.on) aim.byAim = false;
    aim.was = held;
    if (!bino.on) return;
    if (!playing() || !pl || pl.dead || pl.driving || cuffed()) bino.toggle(false);
  }
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 2 || !playing() || CBZ.cityMenuOpen) return;
    const t = e.target;
    if (t && t.closest && t.closest("button,a,input,textarea,.panel")) return;
    aim.rmb = true;
  });
  document.addEventListener("mouseup", function (e) { if (e.button === 2) aim.rmb = false; });
  // the context menu would otherwise eat the release on an unlocked pointer
  document.addEventListener("contextmenu", function (e) { if (playing() && aim.rmb) e.preventDefault(); });
  CBZ.hmBinoculars = {
    active: function () { return bino.on; }, wanted: wanted,
    toggle: function (on) { bino.toggle(on == null ? !bino.on : on); },
    range: function () { return 320; },
    setOwned: function (v) { bino.owned = v !== false; if (!bino.owned) bino.toggle(false); },
  };

  /* ================================================================
     INPUT — capture phase, so no other system reacts to our keys
     ================================================================ */
  function swallow(e) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  window.addEventListener("keydown", function (e) {
    if (!playing()) return;
    const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const k = (e.key || "").toLowerCase();
    if (e.key === "Alt" || e.code === "AltLeft" || e.code === "AltRight") {
      if (!e.repeat && !I.active && wanted()) bino.toggle(true);
      e.preventDefault();
      return;
    }
    if (I.active) {
      if (e.repeat) { swallow(e); return; }
      if (k === "a" || e.key === "ArrowLeft") { inspectStop(I.i - 1); swallow(e); return; }
      if (k === "d" || e.key === "ArrowRight") { inspectStop(I.i + 1); swallow(e); return; }
      if (k === "s" || e.key === "ArrowDown" || e.key === "Escape" || k === "w") { inspectExit(); swallow(e); return; }
      if (k === "e") { inspectUse(); swallow(e); return; }
      return;
    }
    if (CBZ.hmHold.isOpen()) {
      if (k === "e" || k === "j" || e.key === "Escape") {
        if (now() - H.openedAt > 0.2) holdClose();
        swallow(e); return;
      }
    }
  }, true);
  window.addEventListener("keyup", function (e) {
    if (e.key === "Alt" || e.code === "AltLeft" || e.code === "AltRight") { bino.toggle(false); e.preventDefault(); }
  }, true);
  window.addEventListener("blur", function () { aim.rmb = false; bino.toggle(false); });
  window.addEventListener("wheel", function (e) {
    if (!I.active || !I.o || !I.o.stops || I.o.stops.length < 2) return;
    inspectStop(I.i + (e.deltaY > 0 ? 1 : -1));
  }, { passive: true });
  // touch: a swipe moves between stops, a tap steps back; a tap on a held
  // paper puts it away. Only on the game canvas, never on HUD buttons.
  function onCanvas(e) { const R = CBZ.renderer; return !!(R && e.target === R.domElement); }
  window.addEventListener("touchstart", function (e) {
    if (!(I.active || CBZ.hmHold.isOpen()) || !onCanvas(e)) return;
    const t0 = e.changedTouches && e.changedTouches[0]; if (!t0) return;
    I.swipe = { x: t0.clientX, y: t0.clientY, t: now() };
  }, { capture: true, passive: true });
  window.addEventListener("touchend", function (e) {
    const s = I.swipe; I.swipe = null;
    if (!s || !onCanvas(e)) return;
    const t1 = e.changedTouches && e.changedTouches[0]; if (!t1) return;
    const dx = t1.clientX - s.x, dy = t1.clientY - s.y, dt = now() - s.t;
    if (I.active) {
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) inspectStop(I.i + (dx < 0 ? 1 : -1));
      else if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 0.35) inspectExit();
      else if (dy > 70) inspectExit();
      return;
    }
    if (CBZ.hmHold.isOpen() && Math.abs(dx) < 14 && Math.abs(dy) < 14 && dt < 0.35 && now() - H.openedAt > 0.3) {
      // a sheet with its own tap targets: a tap on one keeps it up; a sticky
      // sheet is not lowered by a tap at all
      if (H.onTap || H.sticky) {
        const uv = heldUV(t1.clientX, t1.clientY);
        if (uv && H.onTap) { let hit = false; try { hit = !!H.onTap(uv.u, uv.v); } catch (err) { hit = false; } if (hit) return; }
        if (H.sticky) return;
      }
      holdClose();
    }
  }, { capture: true, passive: true });

  /* ================================================================
     TICK
     ================================================================ */
  let lastT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(39.2, function (dt) {
    dt = dt || 0;
    wrapScopeFov();
    tickHold(dt);
    tickInspect(dt);
    tickBino();
    if (V.pending.length) flushPending();
    void lastT;
  });
})();
