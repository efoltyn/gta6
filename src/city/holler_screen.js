/* ============================================================
   city/holler_screen.js — HOLLER ON THE GLASS. The drawing half of
   city/holler.js: city/phone.js hands over its canvas, its touch and its
   keyboard (ui) and this file lays the app out on it.

     Home      what people write: All, or whom he follows
     a post    what it answers, the whole of it, who answered, and a line to
               answer in; the numbers under it are people, a tap lists them
     somebody  his face, where he lives, what he wrote: Follow, Message, Block
     Find      anybody by his name
     Post      his own words, and a photograph he takes himself. Who rules sees
               under it what his people will take it for, before he sends it
     Live      the real picture off his phone while the others write; a friend's
               is seen the same way, from where the friend stands
     Notices   (a message to one of them alone is in Messages)

   Every button is one or two words. The bar along the bottom is the app's own.

   PICTURES. Faces come out of the photo booth (city/mugshot.js), one at a time
   and only for whoever is on the glass. A picture somebody else took is drawn
   (city/aerial.js), once, a few strokes a frame. His own is a frame of the game
   itself, seen for that one frame from where he holds the phone, under the white
   of the flash (THE SHUTTER).

   PUBLIC: CBZ.hollerScreen = { draw(ui), back(), work(dt), busy(), open(page, id), page, photo, story,
             head(ui, x, y, r, account), pic(p) }   (city/messages_screen.js)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || CBZ.hollerScreen) return;
  const H = function () { return CBZ.holler; }, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const INK = "#f4f5f7", DIM = "#8d95a3", LINE = "rgba(255,255,255,.085)", ACC = "#ff5a36", RED = "#ff3b5c", BG = "#0d0f13", CARD = "#171a20", BLUE = "#3d8bff";
  const TOP = 118, W = 512; let NAV = 884;            // (on its side the bar stands under the left column)
  const S = { page: "home", id: null, tab: "all", stack: [], scroll: {}, say: "", sayT: 0, q: null, found: [] };
  let ui = null, c = null;

  // ---------------------------------------------------------------- pictures
  const FACES = new Map(), PICS = new Map(); let wantF = null, wantP = null, drawP = null, gapF = 0, gapP = 0, fresh = false;
  function faceOf(a) { const f = H().face(a); if (!f) return null; const e = FACES.get(f.id); if (e) { FACES.delete(f.id); FACES.set(f.id, e); return e.cv; } if (!wantF) wantF = f; return null; }
  function picOf(p) {
    if (!p) return null; if (p.k === "own") return p.cv; const key = p.x + "," + p.z + "," + p.a + "," + p.r, e = PICS.get(key); if (e) { PICS.delete(key); PICS.set(key, e); return e; } if (!wantP) wantP = { key: key, p: p }; return null;
  }
  const now = function () { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); };
  // between two frames: a face, or a few strokes of a drawing
  function work(dt) {
    gapF -= dt; gapP -= dt;
    if (wantF && gapF <= 0) { const f = wantF; wantF = null; gapF = 0.1; const cv = CBZ.cityMugshotSoon ? safe(function () { return CBZ.cityMugshotSoon(f.spec, f.wall ? { w: 224, h: 180, frame: "bust" } : { w: 128, h: 128, frame: "bust", clear: true }); }, null) : false; if (cv === null) { gapF = 0.05; wantF = f; return false; } FACES.set(f.id, { cv: cv || null }); if (FACES.size > 26) FACES.delete(FACES.keys().next().value); fresh = true; }
    else if (drawP) { const t0 = now(); let q = false; try { do q = drawP.it.next().done; while (!q && now() - t0 < 2.2); } catch (e) { q = true; } if (q) { PICS.set(drawP.key, drawP.cv); if (PICS.size > 8) PICS.delete(PICS.keys().next().value); drawP = null; gapP = 0.1; fresh = true; } }
    else if (wantP && gapP <= 0) {
      const q = wantP, p = q.p, cv = document.createElement("canvas"); wantP = null; cv.width = 448; cv.height = 268; if (!CBZ.aerial) return false;
      drawP = { key: q.key, cv: cv, it: CBZ.aerial.strokes(cv.getContext("2d"), 0, 0, 448, 268, { x: p.x, z: p.z, r: p.r, az: p.a, h: p.h, dist: p.d || undefined, light: 1 - p.n, t: 1, smoke: p.f ? [{ x: p.x, z: p.z, k: p.f }] : [] }) };
    }
    const r = fresh; fresh = false; return r;
  }
  /* THE SHUTTER. It drew the world a second time into a target and read it back: 2.7 s for
     the first press, 1.0 for the next (page, phone, r94). Into a target the card waits
     for every program the driver still has (three.r187 cbzDeferUnlinked holds for the
     screen alone, core/fxwarm.js), another lens is given the whole undivided city
     (core/drawpack.js begin), and the reading waits for all of it.
     Now nothing is drawn beside the game. For one frame the game's own camera stands
     where the telephone is (himself: at the length of his arm), so its culling, its
     packing and its programs are the ones of every frame; the white of the flash lies
     over the glass meanwhile; and before that frame is shown a piece of it is copied off
     the canvas. What is still with the driver is given a few frames more to come. */
  const PW = 448, PH = 336; let SHOT = null, veil = null;
  function white(on) {
    if (!veil) { if (!document.body) return; veil = document.createElement("div"); veil.style.cssText = "position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:2147483000"; document.body.appendChild(veil); }
    veil.style.transition = on ? "none" : "opacity .26s ease-out"; veil.style.opacity = on ? "1" : "0";
  }
  function shoot(self) {
    const R = CBZ.renderer, cam = CBZ.camera, P = CBZ.player; if (SHOT) return;
    if (!R || !R.domElement || !CBZ.scene || !cam || !P || !P.pos) { say("It didn't work."); return; }
    SHOT = { self: self, n: 0, t: now(), lens: null };
    if (CBZ.sfx) safe(function () { CBZ.sfx("switch", { volume: 0.4, pitch: 1.8 }); }, 0);
  }
  // the lens: kept as it was, then put where the telephone is
  function aim() {
    const cam = CBZ.camera, P = CBZ.player, ch = CBZ.playerChar, g0 = ch && ch.group, self = SHOT.self && g0 && !P.driving, a = cam.aspect || 1.6;
    SHOT.lens = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, near: cam.near }; cam.updateWorldMatrix(true, false);
    const at = new THREE.Vector3(), to = new THREE.Vector3(), eye = new THREE.Vector3(), D = cam.getWorldDirection(new THREE.Vector3());
    if (ch && ch.head) { ch.head.updateWorldMatrix(true, false); ch.head.getWorldPosition(at); } else at.set(P.pos.x, (P.pos.y || 0) + 1.6, P.pos.z);
    if (self) { const y = g0.rotation.y, fx = Math.sin(y), fz = Math.cos(y); eye.set(at.x + fx * 0.86 + fz * 0.26, at.y + 0.12, at.z + fz * 0.86 - fx * 0.26); to.set(at.x - fz * 0.1, at.y - 0.05, at.z + fx * 0.1); }
    else { D.y = Math.max(-0.25, Math.min(0.35, D.y)); D.normalize(); eye.set(at.x + D.x * 0.3, at.y + 0.02, at.z + D.z * 0.3); to.copy(eye).add(D); }
    if (cam.parent) { cam.parent.updateWorldMatrix(true, false); cam.parent.worldToLocal(eye); }
    cam.position.copy(eye); cam.lookAt(to);
    // (four by three out of the middle; a telephone held upright sees less, not a hundred and twenty degrees)
    const tall = Math.min(1, a * PH / PW), half = Math.tan((self ? 27 : 30) * Math.PI / 180) / tall; cam.fov = Math.min(86, 2 * Math.atan(half) * 180 / Math.PI); cam.near = Math.min(cam.near, 0.1);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  function putBack() { const cam = CBZ.camera, L = SHOT.lens; if (!L) return; cam.position.copy(L.p); cam.quaternion.copy(L.q); cam.fov = L.fov; cam.near = L.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); SHOT.lens = null; }
  // after the camera of this frame, before whatever asks where it stands
  function lens() { if (!SHOT) return; if (SHOT.lens) putBack(); if (!CBZ.renderer || !CBZ.player) { SHOT = null; white(false); return; } white(true); aim(); }
  // the last thing before the frame is drawn: neither the telephone nor his hands before the lens; and the picture as soon as it is drawn
  function press() {
    if (!SHOT || !SHOT.lens) return; const cam = CBZ.camera, R = CBZ.renderer, g0 = CBZ.playerChar && CBZ.playerChar.group, was = g0 ? g0.visible : null, hid = [], held = R.cbzDeferred | 0;
    for (const k of cam.children) if (k.visible) { k.visible = false; hid.push(k); }
    if (g0) g0.visible = !!SHOT.self && !CBZ.player.driving; const S = SHOT; S.n++;
    Promise.resolve().then(function () {                       // (this frame's own task: the canvas still has it)
      for (const k of hid) k.visible = true; if (g0) g0.visible = was;
      if (SHOT !== S) return; const late = (R.cbzDeferred | 0) - held; S.late = late;
      if (late > 0 && now() - S.t < 420) { putBack(); return; }
      const cv = safe(copy, null); putBack(); SHOT = null; white(false);
      STAT.frames = S.n; STAT.missing = late; STAT.ms = Math.round(now() - S.t); if (cv) H().picture(cv); else say("It didn't work."); fresh = true;
    });
  }
  const STAT = { frames: 0, missing: 0, ms: 0 };
  function copy() {
    const el = CBZ.renderer.domElement, w = Math.min(el.width, el.height * PW / PH), h = w * PH / PW, cv = document.createElement("canvas"), x = cv.getContext("2d"); if (!(w > 1)) return null; cv.width = PW; cv.height = PH;
    CBZ.renderer.showScreen?.(); x.imageSmoothingQuality = "medium"; x.drawImage(el, (el.width - w) / 2, (el.height - h) / 2, w, h, 0, 0, PW, PH);
    // a telephone's picture: a little darker at its edges
    const v = x.createRadialGradient(PW / 2, PH / 2, PH * 0.5, PW / 2, PH / 2, PW * 0.68); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.3)"); x.fillStyle = v; x.fillRect(0, 0, PW, PH);
    return cv;
  }
  if (CBZ.onAlways) { CBZ.onAlways(53.9, lens); CBZ.onAlways(99.95, press); }

  // ---------------------------------------------------------------- the parts
  const F = function (px, w) { ui.font(px, w); };
  function T(s, x, y, col, al, bl) { c.fillStyle = col || INK; c.textAlign = al || "left"; c.textBaseline = bl || "middle"; c.fillText(s, x, y); }
  function box(x, y, w, h, r, fill, st) { ui.rr(x, y, w, h, Math.min(r, h / 2, w / 2)); if (fill) { c.fillStyle = fill; c.fill(); } if (st) { c.strokeStyle = st; c.lineWidth = 2; c.stroke(); } }
  function num(n) { return n < 1000 ? String(n) : n < 1e4 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K" : n < 1e6 ? Math.round(n / 1000) + "K" : (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M"; }
  function head(x, y, r, a) {
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.clip(); c.fillStyle = a.col || "#445"; c.fillRect(x - r, y - r, r * 2, r * 2); const f = a.kind === "person" || a.kind === "you" || a.kind === "player" ? faceOf(a) : null;
    if (f) { const gr = c.createLinearGradient(0, y - r, 0, y + r); gr.addColorStop(0, "rgba(255,255,255,.22)"); gr.addColorStop(1, "rgba(0,0,0,.18)"); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); c.drawImage(f, x - r * 1.16, y - r * 0.98, r * 2.32, r * 2.32); }
    else { let ok = false; if (a.flag && CBZ.flags && CBZ.flags.paint) ok = safe(function () { c.save(); c.translate(x - r * 1.5, y - r); CBZ.flags.paint(c, CBZ.flags.designFor(a.flag), r * 3, r * 2, { grain: false }); c.restore(); return true; }, false); if (!ok) { F(Math.round(r * (a.mark && a.mark.length > 1 ? 0.8 : 1)), "800"); T(a.mark || a.name.charAt(0), x, y + 2, "#fff", "center"); } }
    c.restore();
  }
  // whoever speaks for an office
  function tick(x, y, a) { if (!/press|police|ruler/.test(a.kind) && !((a.net ? a.rules : a.id === "you" && H().you().ruler))) return 0; c.fillStyle = BLUE; c.beginPath(); c.arc(x + 10, y, 10, 0, 6.2832); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 3; c.lineCap = "round"; c.beginPath(); c.moveTo(x + 5.5, y + 0.5); c.lineTo(x + 9, y + 4); c.lineTo(x + 15, y - 4); c.stroke(); return 26; }
  const G = {
    heart: function (x, y, r, on) { c.beginPath(); c.moveTo(x, y + r * 0.86); c.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.86, y - r * 1.12, x, y - r * 0.36); c.bezierCurveTo(x + r * 0.86, y - r * 1.12, x + r * 1.5, y - r * 0.1, x, y + r * 0.86); c.closePath(); if (on) { c.fillStyle = RED; c.fill(); } else { c.strokeStyle = DIM; c.lineWidth = 2.6; c.stroke(); } },
    talk: function (x, y, r) { c.strokeStyle = DIM; c.lineWidth = 2.6; c.lineJoin = "round"; c.beginPath(); c.arc(x, y - r * 0.08, r * 0.86, 2.3, 7.95); c.lineTo(x - r * 0.72, y + r * 0.92); c.closePath(); c.stroke(); },
    // round and round: he repeats it
    rep: function (x, y, r, col) { c.strokeStyle = col || DIM; c.lineWidth = 2.6; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); c.moveTo(x - r, y + r * 0.1); c.lineTo(x - r, y - r * 0.5); c.lineTo(x + r * 0.5, y - r * 0.5); c.moveTo(x + r * 0.1, y - r * 0.92); c.lineTo(x + r * 0.55, y - r * 0.5); c.lineTo(x + r * 0.1, y - r * 0.08); c.moveTo(x + r, y - r * 0.1); c.lineTo(x + r, y + r * 0.5); c.lineTo(x - r * 0.5, y + r * 0.5); c.moveTo(x - r * 0.1, y + r * 0.08); c.lineTo(x - r * 0.55, y + r * 0.5); c.lineTo(x - r * 0.1, y + r * 0.92); c.stroke(); },
    eye: function (x, y, r) { c.strokeStyle = DIM; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - r, y); c.quadraticCurveTo(x, y - r * 1.15, x + r, y); c.quadraticCurveTo(x, y + r * 1.15, x - r, y); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.3, 0, 6.2832); c.stroke(); },
    find: function (x, y, r, col) { c.strokeStyle = col; c.lineWidth = 3.4; c.lineCap = "round"; c.beginPath(); c.arc(x - r * 0.15, y - r * 0.15, r * 0.66, 0, 6.2832); c.moveTo(x + r * 0.36, y + r * 0.36); c.lineTo(x + r * 0.9, y + r * 0.9); c.stroke(); },
    home: function (x, y, r, col) { c.strokeStyle = col; c.lineWidth = 3.4; c.lineJoin = "round"; c.beginPath(); c.moveTo(x - r, y - r * 0.05); c.lineTo(x, y - r * 0.95); c.lineTo(x + r, y - r * 0.05); c.lineTo(x + r * 0.8, y + r * 0.9); c.lineTo(x - r * 0.8, y + r * 0.9); c.closePath(); c.stroke(); },
    bell: function (x, y, r, col) { c.strokeStyle = col; c.lineWidth = 3.4; c.lineJoin = "round"; c.beginPath(); c.moveTo(x - r * 0.95, y + r * 0.55); c.quadraticCurveTo(x - r * 0.62, y + r * 0.2, x - r * 0.62, y - r * 0.25); c.arc(x, y - r * 0.3, r * 0.62, Math.PI, 0); c.quadraticCurveTo(x + r * 0.62, y + r * 0.2, x + r * 0.95, y + r * 0.55); c.closePath(); c.stroke(); c.beginPath(); c.arc(x, y + r * 0.66, r * 0.28, 0.2, Math.PI - 0.2); c.stroke(); },
  };
  // a row of buttons, each as wide as its word; it breaks where the glass ends. -> its height
  function pills(L, x0, y, w, o) {
    o = o || {}; let x = x0, yy = y; const h = o.h || 52, px = o.px || 23;
    for (const b of L) { F(px, "700"); const bw = Math.max(o.min || 0, c.measureText(b.label).width + 40); if (x + bw > x0 + w + 1 && x > x0) { x = x0; yy += h + 12; } const q = x, z = yy; box(q, z, bw, h, h / 2, b.off ? "rgba(255,255,255,.05)" : b.on ? ACC : b.red ? "rgba(255,59,92,.16)" : "rgba(255,255,255,.1)", b.red && !b.on ? "rgba(255,59,92,.5)" : null); T(b.label, q + bw / 2, z + h / 2 + 1, b.off ? DIM : b.red && !b.on ? "#ff8fa3" : "#fff", "center"); if (!b.off) ui.hit(q, z, bw, h, b.fn, o.clip, b.label); x += bw + 12; }
    return yy + h - y;
  }
  function go(page, id) { S.scroll[S.page + S.id] = ui.scrollY(); S.stack.push([S.page, S.id]); if (S.stack.length > 8) S.stack.shift(); show(page, id); }
  function show(page, id) { S.page = page; S.id = id || null; if (ui) ui.stop(); const h = H(); if (page === "new" || page === "find") ui && ui.soon(); if (page === "notes") h.seen("notes"); if (page === "home") h.seen("feed"); if (ui) ui.scrollTo(page === "home" ? S.scroll["homenull"] || 0 : 0); }
  function back() { const b = S.stack.pop(); if (!b) { if (S.page === "home") return false; show("home"); return true; } const y = S.scroll[b[0] + b[1]] || 0; show(b[0], b[1]); if (ui) ui.scrollTo(y); return true; }
  function say(s) { S.say = s; S.sayT = ui.clock() + 3.2; }
  function bar(title, right) {
    c.fillStyle = BG; c.fillRect(0, 56, W, TOP - 56); F(30, "800"); T(title, W / 2, 88, INK, "center"); c.strokeStyle = INK; c.lineWidth = 5; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); c.moveTo(46, 76); c.lineTo(32, 88); c.lineTo(46, 100); c.stroke(); ui.hit(0, 56, 110, 62, function () { if (!back()) ui.home(); });
    if (right) { F(23, "800"); const w = c.measureText(right.label).width + 40; box(W - w - 22, 66, w, 44, 22, right.off ? "rgba(255,255,255,.1)" : ACC); T(right.label, W - w / 2 - 22, 89, right.off ? DIM : "#fff", "center"); if (!right.off) ui.hit(W - w - 30, 58, w + 30, 60, right.fn, 0, right.label + "!"); }
  }
  function tabs() {
    c.fillStyle = BG; c.fillRect(0, NAV, W, 1024 - NAV); c.fillStyle = LINE; c.fillRect(0, NAV, W, 2); const u = H().unread(), y = NAV + 42, L = [["home", 56], ["find", 156], ["new", 256], ["notes", 356], ["me", 456]];
    for (const q of L) { const on = S.page === q[0], x = q[1], col = on ? INK : DIM; if (q[0] === "home") G.home(x, y, 17, col); else if (q[0] === "notes") G.bell(x, y, 19, col); else if (q[0] === "find") G.find(x, y, 20, col); else if (q[0] === "me") { head(x, y, 21, H().by("you")); if (on) { c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 23, 0, 6.2832); c.stroke(); } } else { box(x - 38, y - 26, 76, 52, 20, ACC); c.strokeStyle = "#fff"; c.lineWidth = 5; c.lineCap = "round"; c.beginPath(); c.moveTo(x - 12, y); c.lineTo(x + 12, y); c.moveTo(x, y - 12); c.lineTo(x, y + 12); c.stroke(); }
      const n = q[0] === "notes" ? u.notes : 0; if (n > 0) { c.fillStyle = RED; c.beginPath(); c.arc(x + 17, y - 17, 11, 0, 6.2832); c.fill(); F(15, "800"); T(n > 9 ? "9" : String(n), x + 17, y - 16, "#fff", "center"); } ui.hit(x - 48, NAV, 96, 82, function () { if (q[0] === "me") { if (S.page !== "who" || S.id !== "you") go("who", "you"); } else if (S.page === q[0]) ui.scrollTo(0); else { S.stack.length = 0; if (q[0] !== "home") S.stack.push(["home", null]); show(q[0]); } }, 0, "tab:" + q[0]); }
  }
  // ---- one post in a list: who, when, what, the picture, what others made of it
  function card(v, big) {
    return function (y) {
      const x = big ? 28 : 96, w = W - x - 26; let h = 18; const y00 = y; if (v.via) { G.rep(80, y + 24, 9); F(20, "600"); T(v.via.name + " repeated it", 98, y + 25, DIM); h += 26; }
      head(big ? 60 : 54, y + h + 30, 30, v.a); ui.hit(0, y + h - 18, 96, 84, function () { go("who", v.a.id); }, true);
      const nx = big ? 108 : 96; F(25, "800"); const nm = ui.lines(v.a.name, W - nx - 150, 1)[0] || ""; T(nm, nx, y + h + 13); let e = nx + c.measureText(nm).width + 8; e += tick(e, y + h + 13, v.a); F(21, "500"); if (!big && e < W - 90) T(v.when, e + 2, y + h + 14, DIM); if (big) T(v.a.handle, nx, y + h + 43, DIM); h += big ? 78 : 32;
      if (v.to && !big) { F(21, "500"); T("Answering " + (v.to.id === "you" ? "you" : v.to.name), x, y + h + 12, DIM); h += 28; }
      F(big ? 31 : 26, "500"); const L = ui.lines(v.x, w, big ? 9 : 6), lh = big ? 40 : 34; L.forEach(function (l, i) { T(l, x, y + h + lh / 2 + i * lh, INK); }); h += L.length * lh + 10;
      if (v.pic && (v.pic.k !== "own" || v.pic.cv)) { const ph = Math.round(w * (v.pic.k === "own" ? 0.72 : 0.6)), im = picOf(v.pic); c.save(); ui.rr(x, y + h, w, ph, 18); c.clip(); c.fillStyle = "#1d222b"; c.fillRect(x, y + h, w, ph); if (im) { const k = Math.max(w / im.width, ph / im.height), sw = w / k, sh = ph / k; c.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y + h, w, ph); } c.restore(); c.strokeStyle = LINE; c.lineWidth = 2; ui.rr(x, y + h, w, ph, 18); c.stroke(); h += ph + 12; }
      if (big) {
        // every number is people: a tap says who
        F(21, "500"); T(v.when === "now" ? "Just now" : /^Day/.test(v.when) ? v.when : v.when + " ago", x, y + h + 14, DIM); h += 36; let bx = x; for (const q of [["likes", v.likes, v.likes === 1 ? "like" : "likes"], ["reposts", v.reps, "repeated"], [null, v.views, "read it"]]) { F(24, "800"); const n = num(q[1]), nw = c.measureText(n).width; T(n, bx, y + h + 14); F(22, "500"); T(q[2], bx + nw + 7, y + h + 14, DIM); const tw = nw + 7 + c.measureText(q[2]).width; if (q[0] && q[1]) ui.hit(bx - 8, y + h - 10, tw + 16, 48, function () { go(q[0], v.id); }, true, q[2]); bx += tw + 24; } h += 40;
      } else {
        ui.hit(96, y00, W - 96, h - 4, function () { go("post", v.id); }, true); const ry = y + h + 14, on = v.rep ? "#33c46b" : DIM; F(21, "600"); G.talk(x + 11, ry, 11); T(v.answers ? num(v.answers) : "", x + 30, ry + 1, DIM); ui.hit(x - 12, y + h - 8, 92, 46, function () { go("post", v.id); ui.soon(); }, true); G.rep(x + 109, ry, 12, on); T(v.reps ? num(v.reps) : "", x + 130, ry + 1, on); ui.hit(x + 86, y + h - 10, 94, 50, function () { H().repost(v.id); }, true, "Repeat");
        G.heart(x + 206, ry, 12, v.like); T(v.likes ? num(v.likes) : "", x + 226, ry + 1, v.like ? RED : DIM); ui.hit(x + 184, y + h - 10, 94, 50, function () { H().like(v.id); }, true, "Like"); G.eye(x + 304, ry, 12); T(v.views ? num(v.views) : "", x + 323, ry + 1, DIM); h += 38;
      }
      c.fillStyle = LINE; c.fillRect(0, y + h + 6, W, 2); return h + 8;
    };
  }
  // one answer under a post; one more under it, if the two talk
  function answer(v, id, deep) {
    return function (y) { const x0 = deep ? 40 : 0, x = 92 + x0; head(54 + x0, y + 42, deep ? 20 : 24, v.a); ui.hit(0, y, x, 74, function () { go("who", v.a.id); }, true); F(22, "800"); const n = ui.lines(v.a.name, 250 - x0, 1)[0] || ""; T(n, x, y + 28); const e = x + c.measureText(n).width + 8, k = tick(e, y + 28, v.a); F(19, "500"); T(v.when, e + k + 4, y + 29, DIM); F(25, "500"); const L = ui.lines(v.x, W - x - 74, 6); L.forEach(function (l, i) { T(l, x, y + 60 + i * 32); }); const h = 58 + L.length * 32 + 12; G.heart(W - 40, y + 46, 10, v.like); if (v.likes) { F(18, "600"); T(num(v.likes), W - 40, y + 70, v.like ? RED : DIM, "center"); } ui.hit(W - 74, y + 16, 74, 70, function () { H().like(v.id); }, true); ui.hit(x, y, W - x - 76, h, function () { go("post", v.id); }, true); return h; };
  }
  // a row with somebody in it
  function person(q) { return function (y) { const a = q.a, h = 88; head(56, y + h / 2, 28, a); F(26, "700"); const n = ui.lines(a.name, 210, 1)[0] || ""; T(n, 100, y + 30); tick(100 + c.measureText(n).width + 8, y + 30, a); F(21, "500"); T(ui.lines(q.back ? "Follows you" : a.bio || a.town || a.handle, 250, 1)[0] || "", 100, y + 61, DIM); ui.hit(0, y, a.id === "you" ? W : W - 160, h, function () { go("who", a.id); }, true, a.name); if (a.id !== "you") { F(22, "700"); const t = q.follows ? "Following" : "Follow", w = c.measureText(t).width + 34; box(W - w - 20, y + 20, w, 48, 24, q.follows ? "rgba(255,255,255,.1)" : ACC); T(t, W - w / 2 - 20, y + 45, "#fff", "center"); ui.hit(W - w - 26, y + 14, w + 26, 60, function () { H().follow(a.id); }, true, t); } c.fillStyle = LINE; c.fillRect(100, y + h - 2, W - 126, 2); return h; }; }
  const pad = function (n) { return function () { return n; }; }, dead = function (t) { return function (y) { F(26, "600"); T(t, W / 2, y + 150, DIM, "center"); return 240; }; };

  // ---------------------------------------------------------------- the pages
  const PAGE = {
    home: function () {
      const h = H(), L = h.feed(S.tab), v = h.live(); ui.list(TOP + 50, (v.on ? [function (y) { box(20, y + 8, W - 40, 62, 18, "rgba(255,59,92,.18)", "rgba(255,59,92,.6)"); c.fillStyle = RED; c.beginPath(); c.arc(50, y + 39, 8, 0, 6.2832); c.fill(); F(25, "700"); T("You are live", 72, y + 40); T(num(v.v), W - 44, y + 40, INK, "right"); ui.hit(20, y + 8, W - 40, 62, function () { go("live"); }, true); return 80; }] : []).concat(lives().map(function (q) { return function (y) { box(20, y + 8, W - 40, 62, 18, "rgba(255,59,92,.12)", "rgba(255,59,92,.4)"); head(52, y + 39, 21, h.by("u:" + q.tag)); F(25, "700"); T(q.name + " is live", 86, y + 40); T(num(q.v), W - 44, y + 40, INK, "right"); ui.hit(20, y + 8, W - 40, 62, function () { go("live", q.tag); }, true, "Watch " + q.name); return 80; }; }), L.length ? L.map(function (p) { return card(p); }) : [dead(S.tab === "following" ? h.you().following ? "Nothing yet." : "You follow nobody." : "Nobody has written.")], [pad(100)]));
      c.fillStyle = BG; c.fillRect(0, 56, W, TOP - 6); F(38, "900"); T("holler", 28, 90, INK); const e = 28 + c.measureText("holler").width + 12; c.strokeStyle = ACC; c.lineWidth = 5; c.lineCap = "round"; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(e, 90, 8 + i * 9, -0.75, 0.75); c.stroke(); }
      // (back to the telephone)
      c.strokeStyle = DIM; c.lineWidth = 5; c.beginPath(); c.moveTo(W - 56, 78); c.lineTo(W - 34, 100); c.moveTo(W - 34, 78); c.lineTo(W - 56, 100); c.stroke(); ui.hit(W - 96, 56, 96, 62, function () { ui.home(); });
      ["all", "following"].forEach(function (t, i) { const on = S.tab === t, x = W / 4 + i * W / 2; F(24, on ? "800" : "600"); T(i ? "Following" : "All", x, TOP + 24, on ? INK : DIM, "center"); if (on) box(x - 34, TOP + 43, 68, 5, 3, ACC); ui.hit(i * W / 2, TOP, W / 2, 50, function () { S.tab = t; ui.scrollTo(0); }); }); c.fillStyle = LINE; c.fillRect(0, TOP + 48, W, 2); tabs();
    },
    post: function () {
      const h = H(), v = h.thread(S.id); if (!v) { ui.list(TOP, [dead("Deleted.")]); bar("Post"); tabs(); return; } const A = h.account(v.a.id), id = v.id;
      const B = v.mine ? [{ label: "Delete", red: 1, fn: function () { h.remove(id); back(); } }] : [{ label: "Like", on: v.like, fn: function () { h.like(id); } }, { label: "Repeat", on: v.rep, fn: function () { h.repost(id); } }, { label: A.follows ? "Following" : "Follow", on: false, fn: function () { h.follow(v.a.id); } }, { label: "Message", fn: function () { write(v.a.id); } }];
      const rows = v.up.map(function (q) { return card(q); }).concat([card(v, true), function (y) { return pills(B, 28, y + 14, W - 56, { clip: true, px: 22, h: 48 }) + 32; }, function (y) { c.fillStyle = LINE; c.fillRect(0, y, W, 2); return 6; }]), n0 = rows.length; for (const q of v.under) { rows.push(answer(q, id)); if (q.next) rows.push(answer(q.next, id, true)); } if (v.answers > v.under.length) rows.push(function (y) { F(22, "600"); T("and " + num(v.answers - v.under.length) + " more", 92, y + 26, DIM); return 60; }); rows.push(pad(190));
      ui.list(TOP, rows, ui.wide ? function (i) { return i < n0 ? 0 : 1; } : null); c.fillStyle = BG; c.fillRect(0, NAV - 80, W, 80); c.fillStyle = LINE; c.fillRect(0, NAV - 80, W, 2); ui.field(20, NAV - 70, W - 40, { key: "holler:" + id, ph: "Answer", max: 240, once: true, send: function (x) { const q = h.write(x, { re: id }); if (!q.ok && q.why) say(q.why); } }); bar("Post"); tabs();
    },
    likes: function () { list("likes", "Liked by"); }, reposts: function () { list("reposts", "Repeated by"); }, fans: function () { list("fans", "Followers"); }, following: function () { list("following", "Following"); },
    find: function () {
      const h = H(), q = ui.typed("holler:find").v.trim(); if (q !== S.q) { S.q = q; S.found = q.length > 1 ? h.find(q).map(function (z) { return z.a.id; }) : h.friends(); if (ui.scrollY()) ui.scrollTo(0); } const L = S.found.map(function (k) { const A = h.account(k); return person({ a: A.a, follows: A.follows, back: A.back }); });
      ui.list(TOP + 84, (L.length ? L : [dead(q.length > 1 ? "Nobody by that name." : "Anybody who lives here.")]).concat([pad(100)])); c.fillStyle = BG; c.fillRect(0, TOP, W, 84); ui.field(20, TOP + 10, W - 40, { key: "holler:find", ph: "Name", max: 40, live: true, send: function () { if (S.found[0]) { ui.stop(); go("who", S.found[0]); } } }); bar("Find"); tabs();
    },
    who: function () {
      const h = H(), A = h.account(S.id), a = A.a, me = a.id === "you", id = a.id;
      ui.list(56, [function (y) {
        // the country he lives in, over his head
        const q = a.town && CBZ.aerial ? CBZ.aerial.find(a.town) : null, p = me && CBZ.player && CBZ.player.pos ? { x: Math.round(CBZ.player.pos.x / 120) * 120, z: Math.round(CBZ.player.pos.z / 120) * 120 } : a.at || q, im = p ? picOf({ k: "air", x: Math.round(p.x), z: Math.round(p.z), r: 150, h: 70, a: 0.7, n: 0 }) : null; c.fillStyle = a.col || "#334"; c.fillRect(0, y, W, 156); if (im) c.drawImage(im, 0, (268 - 156 * 448 / W) / 2, 448, 156 * 448 / W, 0, y, W, 156); const gr = c.createLinearGradient(0, y, 0, y + 156); gr.addColorStop(0, "rgba(13,15,19,.55)"); gr.addColorStop(0.5, "rgba(13,15,19,.05)"); gr.addColorStop(1, "rgba(13,15,19,.5)"); c.fillStyle = gr; c.fillRect(0, y, W, 156);
        c.fillStyle = BG; c.beginPath(); c.arc(84, y + 160, 58, 0, 6.2832); c.fill(); head(84, y + 160, 52, a); F(33, "800"); const n = ui.lines(a.name, W - 110, 1)[0] || ""; T(n, 28, y + 244); tick(28 + c.measureText(n).width + 10, y + 244, a); F(22, "500"); T(a.handle + (a.town ? "   " + a.town : ""), 28, y + 280, DIM); let z = y + 304; const bio = me ? (h.you().ruler ? "Runs the place." : "") : a.bio || ""; if (bio) { F(25, "500"); ui.lines(bio, W - 56, 3).forEach(function (l) { T(l, 28, z + 16); z += 33; }); }
        z += 8; F(25, "800"); const f1 = num(A.following), f2 = num(A.followers), z0 = z; ui.hit(16, z0 - 10, 160, 50, function () { go("following", id); }, true, "following"); ui.hit(180, z0 - 10, 220, 50, function () { go("fans", id); }, true, "followers"); if (A.back) { F(20, "600"); T("Follows you", W - 28, z + 14, DIM, "right"); F(25, "800"); } T(f1, 28, z + 14); let e = 28 + c.measureText(f1).width + 8; F(23, "500"); T("following", e, z + 14, DIM); e += c.measureText("following").width + 26; F(25, "800"); T(f2, e, z + 14); e += c.measureText(f2).width + 8; F(23, "500"); T("followers", e, z + 14, DIM); z += 44;
        z += pills(me ? [{ label: "Post", on: 1, fn: function () { go("new"); } }, { label: "Go live", red: 1, fn: function () { live(); } }] : [{ label: A.follows ? "Unfollow" : "Follow", on: !A.follows, fn: function () { h.follow(id); } }, { label: "Message", fn: function () { write(id); } }, { label: A.blocked ? "Unblock" : "Block", red: 1, fn: function () { h.block(id); } }], 28, z, W - 56, { clip: true }) + 22; c.fillStyle = LINE; c.fillRect(0, z, W, 2); return z - y + 2;
      }].concat(A.posts.length ? A.posts.map(function (p) { return card(p); }) : [dead(A.blocked ? "Blocked." : A.alive === false ? "Is dead." : "Has not written anything.")], [pad(100)]));
      // (the arrow back stands on the picture)
      c.fillStyle = "rgba(13,15,19,.6)"; c.beginPath(); c.arc(46, 92, 25, 0, 6.2832); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 5; c.lineCap = "round"; c.beginPath(); c.moveTo(51, 81); c.lineTo(39, 92); c.lineTo(51, 103); c.stroke(); ui.hit(0, 58, 104, 70, function () { if (!back()) ui.home(); }); tabs();
    },
    new: function () {
      const h = H(), t = ui.typed("holler:new"), im = h.pic(), will = t.v.length > 3 ? h.preview(t.v) : ""; const send = function (x) { const q = h.write(x != null ? x : t.v); if (!q.ok) { if (q.why) say(q.why); return; } ui.drop("holler:new"); ui.stop(); S.stack.length = 0; S.tab = "all"; show("home"); ui.scrollTo(0); if (q.post) { S.stack.push(["home", null]); show("post", q.post.id); } };
      ui.list(TOP, [function (y) { head(58, y + 44, 28, h.by("you")); F(30, "500"); const s = t.v + (t.on && ui.clock() % 1 < 0.5 ? "|" : ""), L = s ? ui.lines(s, W - 134, 9) : []; if (!t.v) T("What is happening?", 104 + (t.on ? 6 : 0), y + 44, DIM); L.forEach(function (l, i) { T(l, 104, y + 44 + i * 40); }); const hh = Math.max(190, L.length * 40 + 60); ui.hit(88, y, W - 88, hh, function () { ui.type({ key: "holler:new", ph: "What is happening?", max: 280, send: send, keep: true }); }, true, "Write"); if (t.v.length > 200) { F(20, "600"); T(String(280 - t.v.length), W - 28, y + hh - 12, t.v.length > 270 ? RED : DIM, "right"); } return hh; },
        // an order, or a run for office: what comes of it when it is posted
        will ? function (y) { box(24, y, W - 48, 64, 16, "rgba(61,139,255,.16)", "rgba(61,139,255,.5)"); F(23, "700"); T(ui.lines(will, W - 90, 1)[0] || "", 44, y + 33); return 80; } : pad(0),
        t.v ? pad(0) : function (y) { const B = race(function (x) { ui.type({ key: "holler:new", ph: "What is happening?", max: 280, send: send, keep: true, fill: x }); }); return B.length ? pills(B, 24, y + 6, W - 48, { clip: true }) + 20 : 0; },
        im ? function (y) { const w = W - 48, ph = Math.round(w * 0.72); c.save(); ui.rr(24, y, w, ph, 20); c.clip(); const k = Math.max(w / im.width, ph / im.height), sw = w / k, sh = ph / k; c.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 24, y, w, ph); c.restore(); return ph + 14; } : pad(0),
        function (y) { return pills([{ label: "Take photo", fn: function () { shoot(false); } }, { label: "Take selfie", fn: function () { shoot(true); } }].concat(im ? [{ label: "Remove", fn: function () { h.picture(null); } }] : []), 24, y + 6, W - 48, { clip: true }) + 26; },
        function (y) { c.fillStyle = LINE; c.fillRect(0, y, W, 2); return pills([{ label: "Go live", red: 1, fn: function () { live(); } }], 24, y + 18, W - 48, { clip: true, min: W - 48, h: 58 }) + 40; }, pad(ui.wide ? 10 : 100)], ui.wide ? function (i) { return i < 4 ? 0 : 1; } : null);
      bar("New post", { label: "Post", off: !t.v.trim() && !im, fn: function () { send(); } }); tabs();
    },
    // ads for his campaign: as much as he wants to pay
    ads: function () {
      const R = CBZ.running, r = R && R.now(); if (!r) { ui.list(TOP, [dead("You're not running for anything.")]); bar("Ads"); tabs(); return; }
      const have = Math.floor(CBZ.game.cash || 0), t = ui.typed("holler:ads"), n = Math.round(+String(t.v).replace(/[^0-9.]/g, "") || 0), $ = function (v) { return "$" + Math.round(v).toLocaleString("en-US"); }, gain = n ? R.adPoints(n) : 0;
      const buy = function () { const o = R.advertise(n); if (!o.ok) { say(o.why); return; } ui.drop("holler:ads"); ui.stop(); say("Your ads are up. You're at " + o.pct + "%."); };
      const fact = function (a, b) { return function (y) { F(25, "600"); T(a, 28, y + 30, DIM); F(27, "800"); T(b, W - 28, y + 30, INK, "right"); return 58; }; };
      ui.list(TOP, [fact("Your vote right now", r.pct + "%"), fact("Votes are counted", r.when || "Soon"), fact("Spent on ads", $(R.spent())), fact("You have", $(have)),
        function (y) { ui.field(24, y + 10, W - 48, { key: "holler:ads", ph: "How much?", max: 12, keep: true, send: buy }); return 84; },
        function (y) { const L = [500, 5000, 50000].filter(function (v) { return v < have; }).concat(have > 0 ? [have] : []); return pills(L.map(function (v) { return { label: v === have ? "All of it" : $(v), on: n === v, fn: function () { ui.type({ key: "holler:ads", ph: "How much?", max: 12, keep: true, send: buy, fill: String(v) }); } }; }), 24, y + 4, W - 48, { clip: true }) + 22; },
        n ? function (y) { F(23, "600"); T(n > have ? "You don't have that much." : gain < 0.5 ? "Hardly anybody will see it." : "Worth about " + Math.round(gain) + (Math.round(gain) === 1 ? " point" : " points") + " in the vote.", 28, y + 24, n > have ? RED : INK); return 54; } : pad(0), pad(100)], null);
      bar("Ads", { label: "Buy", off: !n || n > have, fn: buy }); tabs();
    },
    // his own; or a friend's, by the name in S.id
    live: function () {
      const h = H(), q = S.id ? lives().find(function (z) { return z.tag === S.id; }) : null, v = S.id ? q && { on: true, v: q.v + 1, t: q.t, says: q.says.map(function (z) { return { a: h.by(z.a), x: z.x }; }) } : h.live(); if (!v || !v.on) { ui.feed(null); if (S.id) say("It is over."); show("home"); PAGE.home(); return; }
      if (q) { const R = CBZ.netRemoteActor && CBZ.netRemoteActor(q.id), at = R && (R.at || R.pos); if (at) { const yaw = R.group ? R.group.rotation.y : 0; ui.feed({ id: "holler-live", plain: true, pos: { x: at.x + Math.sin(yaw) * 0.6, y: (at.y || 0) + 1.62, z: at.z + Math.cos(yaw) * 0.6 }, aimYaw: yaw, aimPitch: 0, fov: 62 }); } }
      else { const P = CBZ.player, cam = CBZ.camera; if (P && P.pos && cam) { const d = new THREE.Vector3(); cam.getWorldDirection(d); const v0 = P.driving && P._vehicle ? 1.35 : 1.62; ui.feed({ id: "holler-live", plain: true, pos: { x: P.pos.x + d.x * 0.5, y: (P.pos.y || 0) + v0, z: P.pos.z + d.z * 0.5 }, aimYaw: Math.atan2(d.x, d.z), aimPitch: Math.max(-0.4, Math.min(0.4, Math.asin(d.y))), fov: 62 }); } }
      const y = ui.VP.y + ui.VP.h, L = v.says; c.fillStyle = "#000"; c.fillRect(0, TOP, W, y - TOP + 10); ui.right(function () { let z = (ui.wide ? ui.B : NAV) - 88; const lid = ui.wide ? ui.T : y; for (let i = L.length - 1; i >= 0 && z > lid + 40; i--) { F(24, "500"); const q = ui.lines(L[i].x, W - 130, 2), hh = 34 + q.length * 30; z -= hh; if (z < lid + 6) break; c.globalAlpha = 1 - (L.length - 1 - i) * 0.12; head(50, z + 26, 21, L[i].a); F(20, "700"); T(L[i].a.name, 86, z + 14, DIM); F(24, "500"); q.forEach(function (l, k) { T(l, 86, z + 42 + k * 30); }); c.globalAlpha = 1; } });
      ui.right(function () { const NAV = ui.wide ? ui.B : 884; if (q) { ui.field(24, NAV - 72, W - 48, { key: "live:" + q.tag, ph: "Say something", max: 120, send: function (x) { CBZ.netPhone.liveSay(q.tag, x); } }); return; } box(24, NAV - 70, W - 48, 58, 29, RED); F(26, "800"); T("End", W / 2, NAV - 40, "#fff", "center"); ui.hit(24, NAV - 76, W - 48, 70, function () { const n = h.stopLive(); ui.feed(null); S.stack.length = 0; show("home"); say(n + (n === 1 ? " person" : " people") + " watched."); }, 0, "End"); });
      bar(q ? q.name : "Live"); box(24, 128, 92, 40, 12, RED); F(21, "800"); T("LIVE", 70, 149, "#fff", "center"); box(126, 128, 100, 40, 12, "rgba(255,255,255,.14)"); T(num(v.v), 176, 149, INK, "center"); const s = Math.floor(v.t); F(21, "600"); T(Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + s % 60, W - 28, 149, DIM, "right"); tabs();
    },
    notes: function () {
      const L = H().notices(); ui.list(TOP, (L.length ? L.map(function (n) { return function (y) { if (n.a) head(56, y + 44, 27, n.a); else { c.fillStyle = RED; c.beginPath(); c.arc(56, y + 44, 12, 0, 6.2832); c.fill(); } F(24, "600"); const s = n.a ? n.a.name + (n.n > 0 ? " and " + num(n.n) + " more" : "") + " " + (n.n > 0 ? n.what.replace(/^follows/, "follow").replace(/^likes/, "like").replace(/^repeats/, "repeat") : n.what) : n.what, q = ui.lines(s, W - 128, 2); q.forEach(function (l, i) { T(l, 100, y + 30 + i * 30); }); let h = 30 + q.length * 30; if (n.x) { F(22, "500"); T(ui.lines(n.x, W - 130, 1)[0] || "", 100, y + h + 2, DIM); h += 30; } ui.hit(0, y, W, Math.max(84, h + 14), function () { if (n.pid && H().thread(n.pid)) go("post", n.pid); else if (n.a) go("who", n.a.id); }, true); h = Math.max(88, h + 16); c.fillStyle = LINE; c.fillRect(100, y + h - 2, W - 126, 2); return h; }; }) : [dead("Nothing yet.")]).concat([pad(100)])); bar("Notices"); tabs();
    },
  };
  // who they are, behind a number
  function list(what, title) { const L = H().people(what, S.id); ui.list(TOP, (L.length ? L.map(person) : [dead("Nobody.")]).concat([pad(100)])); bar(title); tabs(); }
  // the posts of somebody who runs for office, or could
  function race(fill) {
    const R = CBZ.running; if (!R || !R.announce) return []; const r = R.now(); if (r && !r.sitting) return [{ label: "Ask for votes", fn: function () { fill("Vote for me! "); } }, { label: "Buy ads", fn: function () { go("ads"); } }, { label: "Drop out", red: 1, fn: function () { fill("I'm dropping out of the race."); } }];
    return ["president", "governor", "mayor"].map(function (w) { const x = "I'm running for " + w + "."; const a = R.announce(x, false); return a && /^You run/.test(a.say) ? { label: "Run for " + w, fn: function () { fill(x); } } : null; }).filter(Boolean);
  }
  const lives = function () { return CBZ.netPhone && CBZ.netPhone.on() ? CBZ.netPhone.lives() : []; }, write = function (id) { ui.stop(); if (CBZ.messages) ui.go("thread", CBZ.messages.canon(id)); };
  function live() { if (H().live().on || H().goLive()) go("live"); else say("Not now."); }
  function draw(u) {
    ui = u; c = u.ctx; NAV = u.wide ? u.B - 68 : 884; c.fillStyle = BG; c.fillRect(0, 0, 1024, 1024); if (S.page !== "live") ui.feed(null);
    (PAGE[S.page] || PAGE.home)();
    if (S.say && ui.clock() < S.sayT) { F(23, "700"); const L = ui.lines(S.say, W - 110, 2), h = L.length * 30 + 26; box(28, NAV - h - 16, W - 56, h, 18, "#2b313c"); L.forEach(function (l, i) { T(l, W / 2, NAV - h - 16 + 28 + i * 30, INK, "center"); }); } else S.say = "";
    u.status();
  }
  // the picture of a story, for the News app: who it is about, else where it was. null: neither; {cv: null}: it comes
  function story(s) { const p = CBZ.tv && CBZ.tv._channels ? CBZ.tv._channels.who(s) : null; if (s.photo && (s.photo.width || s.photo.naturalWidth)) return { cv: s.photo }; if (p) { const e = FACES.get("n" + p.id); if (!e && !wantF) wantF = { id: "n" + p.id, spec: p.spec, wall: true }; return { cv: e ? e.cv : null }; } if (!s.at) return null; const a = s.at.about; return { cv: picOf({ k: "air", x: Math.round(s.at.x), z: Math.round(s.at.z), r: a ? 150 : 95, h: a ? 110 : 74, a: 0.8, n: 0, f: /fire|strike|war|nuke|collapse/.test(s.look || "") && !a ? 1.3 : 0 }) }; }
  CBZ.hollerScreen = {
    head: function (u, x, y, r, a) { ui = u; c = u.ctx; head(x, y, r, a); }, pic: function (p) { return picOf(p); },
    story: story,
    draw: draw, back: function () { return back(); }, work: work, photo: shoot, shutter: function () { return Object.assign({ busy: !!SHOT }, STAT); }, page: function () { return S.page + (S.id ? ":" + S.id : ""); },
    open: function (page, id) { S.stack.length = 0; if (page && page !== "home") S.stack.push(["home", null]); show(page || "home", id); },
    // does it want painting again by itself? (how often a second)
    busy: function () { return S.page === "live" ? 4 : S.say ? 2 : 0.8; }, clear: function () { FACES.clear(); PICS.clear(); wantF = wantP = drawP = null; },
  };
})();
