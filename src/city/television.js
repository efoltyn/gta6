/* ============================================================
   city/television.js — EVERY TELEVISION IN THE GAME, AND WHAT ONE DOES WITH IT.

   OWNER: "make the tvs and social media in the game realer rn its dumb very few
   options and shitty looking."

   WHAT WAS WRONG. There was one picture for every set in the world: one
   512x288 canvas, one material, one channel, the news. Nobody could switch it
   over, or off, or hear it. And beside it a dozen rooms had a black box with a
   coloured pane in it that had never been on.

   NOW a set is on a channel of its own, or off, and remembers it by where it
   hangs; what is on is made by the channels (city/channels.js register(): the
   news with its studio, the weather, the helicopter, the crime programme), and
   all of them live on what really happened (city/newsroom.js).

   WHAT IT COSTS. Nothing, while nobody looks: a set counts when it is in the
   picture, turned this way, near (NEAR) and not behind a wall. ONE canvas is
   painted at a time: the one of the set he looks at, some times a second and
   fewer the further off he is (rate); the others in view (a shop window) take
   turns, one every OTHER_GAP seconds. And never a whole picture in one frame:
   a painter is a generator that stops every few shapes, it gets SLICE ms a
   frame, and the finished canvas goes to the card in a frame of its own (work).
   Faces (city/mugshot.js cityMugshotSoon), flags, the map and the places are
   made ahead, for the sets in the room and for the next channel (ahead). A
   canvas nobody has needed for a while is given back. The news and the weather
   are filmed in the studio (city/newsstudio.js) when it stands, into one
   picture, and drawn flat until it does. It is built in the menu, while he
   reads; in the game only for somebody who sits down to watch.

   BY THE THUMB AND ON THE KEYS. Whoever faces a set within four metres, or
   sits before one, has "Watch" and "Turn off" (a fixture: city/interactions.js;
   ahead of the bench he stands beside, behind whoever speaks to him).
   Watching, the lens leans in on the glass (CBZ.hmInspect, the one way to look
   at something closely) and the words are: next channel, sound, leave
   (CBZ.dockWords). A swipe, or A and D, goes through the channels too.

   THE SET ITSELF. parts() is the box: a 12 mm bezel, a thicker chin, the back
   housing, and a stand, a wall bracket or a ceiling drop. The fit-out
   (fitout.js B.tv) draws those parts into its merged buckets; set() merges
   them into one mesh for rooms made by hand.

   EVERYTHING AT ONCE: live(spec) cuts into every channel, on every set: the
   President speaking (city/address.js), an election being counted
   (city/transfer.js). live(null) ends it.

   PUBLIC: CBZ.tv = { screen(w, h, o), set(o), parts(o), channel(def), channels,
     tune(o, id), power(o, on), sound(o, on), stateOf(o), watch(o), leave(),
     live, liveState, screens, paintNow, kit, audit }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.tv) return;
  const g = CBZ.game || (CBZ.game = {});

  const W = 640, H = 360;
  const NEAR = 40, STOREY = 6;              // m
  const HEAR = 9;                           // m
  const OTHER_GAP = 1.3;                    // s between pictures of the sets he does not look at
  const FORGET = 25;                        // s: a canvas nobody needed goes back
  const phone = function () { return CBZ.deviceClass === "phone"; };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  let CLOCK = 0;

  /* ========================================================================
     1. THE KIT: type and furniture every channel is built of
     ======================================================================== */
  const COND = '"Avenir Next Condensed","Roboto Condensed","Bahnschrift","Arial Narrow",sans-serif-condensed,Arial,sans-serif';
  const TEXT = '"Avenir Next","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  const MONO = 'Menlo,"SF Mono",Consolas,monospace';
  const clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  const ease = function (k) { k = clamp(k); return 1 - Math.pow(1 - k, 3); };
  /* EVERY CANVAS HERE IS PAINTED BY THE PROCESSOR (willReadFrequently). One painted by the
     card has to come back off it to become a texture of the game (an sRGB one cannot be
     copied there), and that waits for the card: a frame of 250 to 430 ms now and then
     while no slice of ours was over 4 (page, phone, r98). */
  const pen = function (cv) { return cv.getContext("2d", { willReadFrequently: true }); };
  function font(c, w, px, fam) { c.font = w + " " + px + "px " + (fam || COND); }
  // as large as fits, not under `min`; then whole words are left off
  function fit(c, s, maxW, w, px, min, fam) {
    s = String(s == null ? "" : s); min = min || 10; let q = px; font(c, w, q, fam); let l = c.measureText(s).width;
    if (l > maxW) { q = Math.max(min, Math.min(px - 1, Math.floor(px * maxW / l) + 1)); font(c, w, q, fam); while ((l = c.measureText(s).width) > maxW && q > min) { q--; font(c, w, q, fam); } }
    if (l > maxW) {
      const L = s.split(" "); while (L.length > 1 && c.measureText(L.join(" ")).width > maxW) L.pop();
      while (L.length > 2 && /^(in|at|on|of|the|a|an|to|for|and|as|by|with|from|is|are)$/i.test(L[L.length - 1])) L.pop();
      s = L.join(" ").replace(/[,:;]$/, "");
    }
    return { s: s, px: q };
  }
  function wrap(c, s, maxW, max) {
    const L = String(s || "").split(/\s+/), out = []; let q = "";
    for (let i = 0; i < L.length; i++) { const t = q ? q + " " + L[i] : L[i]; if (q && c.measureText(t).width > maxW) { out.push(q); q = L[i]; if (out.length === max) return out; } else q = t; }
    if (q) out.push(q); return out;
  }
  function pill(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); } }
  function words(c, s, x, y, col, al) { c.textAlign = al || "left"; c.textBaseline = "middle"; c.fillStyle = col || "#fff"; c.fillText(s, x, y); }
  function clock(h) { if (h == null) h = safe(function () { return +CBZ.citySunHour(); }, 12); const a = Math.floor(h) % 24, m = Math.floor((h - Math.floor(h)) * 60); return a + ":" + (m < 10 ? "0" : "") + m; }
  // the picture `im` filling a box, cut and not squeezed
  function cover(c, im, x, y, w, h, up) { const iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight; if (!(iw > 0 && ih > 0)) return false; const k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k; c.drawImage(im, (iw - sw) / 2, (ih - sh) * (up == null ? 0.5 : up), sw, sh, x, y, w, h); return true; }
  // something drawn once and laid down from then on: draw(c, w, h) -> false when there was nothing to draw
  const KEPT = new Map();
  function still(key, w, h, draw) {
    w = Math.round(w); h = Math.round(h); key += "|" + w + "|" + h; let e = KEPT.get(key);
    if (!e || CLOCK - e.at > 90 || CLOCK < e.at) { const cv = e && e.cv || document.createElement("canvas"); cv.width = w; cv.height = h; const x = pen(cv); e = { cv: cv, at: CLOCK, ok: safe(function () { return draw(x, w, h) !== false; }, false) }; }
    KEPT.delete(key); KEPT.set(key, e); if (KEPT.size > (phone() ? 6 : 10)) KEPT.delete(KEPT.keys().next().value);
    return e.ok ? e.cv : null;
  }
  function flag(c, id, x, y, w, h) {
    const Fl = CBZ.flags; if (!Fl || !Fl.paint || !Fl.designFor) return false; id = id || (Fl.home ? Fl.home() : "republic");
    const cv = still("flag:" + id, w, h, function (q, w, h) {
      Fl.paint(q, Fl.designFor(id), w, h, { grain: false });
      // cloth: soft folds across it
      for (let i = 0; i < 5; i++) { const gr = q.createLinearGradient(w * i / 5, 0, w * (i + 1) / 5, 0); gr.addColorStop(0, "rgba(0,0,0,.16)"); gr.addColorStop(0.45, "rgba(255,255,255,.10)"); gr.addColorStop(1, "rgba(0,0,0,.16)"); q.fillStyle = gr; q.fillRect(w * i / 5, 0, w / 5, h); }
    });
    if (cv) c.drawImage(cv, x, y, w, h); return !!cv;
  }
  /* A PERSON'S PICTURE: the booth of city/mugshot.js, the rig itself in the
     clothes he has on. It is taken a step a frame, so whoever asks gets the one
     from before, or null: not yet. */
  const FACES = new Map();
  function face(id, spec, o) {
    const e = FACES.get(id); if (e && CLOCK - e.at < 60) return e.cv;
    if (!CBZ.cityMugshotSoon || !spec) return e ? e.cv : null;
    const cv = safe(function () { return CBZ.cityMugshotSoon(spec, Object.assign({ w: 220, h: 260, frame: "bust", clear: true }, o)); }, null);
    if (cv) { FACES.delete(id); FACES.set(id, { cv: cv, at: CLOCK }); if (FACES.size > 14) FACES.delete(FACES.keys().next().value); }
    return cv || (e ? e.cv : null);
  }

  /* THE CRAWL: whole sentences, one behind the other, at one pace. Drawn where a
     channel paints flat; in the studio it is a strip of its own that slides
     (city/newsstudio.js), so nothing is painted for it. */
  function Crawl(px, sep) { this.x = 0; this.L = []; this.gone = 0; this.px = px || 17; this.sep = sep || "#d5141d"; this.i = 0; this.at = -1; }
  Crawl.prototype.feed = function (items) { this.src = items; };
  Crawl.prototype.fill = function (c, need) {
    font(c, 600, this.px); let w = -this.x; for (const q of this.L) w += q.w;
    let n = 0; while (w < need && n++ < 24) { const S = this.src || []; if (!S.length) return; const s = S[this.i++ % S.length], q = { s: s, w: Math.ceil(c.measureText(s).width) + 44 }; this.L.push(q); w += q.w; }
  };
  Crawl.prototype.step = function (dt) { this.x += dt * 62; while (this.L.length && this.x >= this.L[0].w) { const w = this.L.shift().w; this.x -= w; this.gone += w; } };
  Crawl.prototype.draw = function (c, x, y, w, h, col) {
    this.fill(c, w + 60); c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); font(c, 600, this.px);
    let q = x - this.x; for (const e of this.L) { if (q > x + w) break; words(c, e.s, q, y + h / 2 + 1, col || "#fff"); c.fillStyle = this.sep; c.fillRect(q + e.w - 26, y + h / 2 - 4, 8, 8); q += e.w; }
    c.restore();
  };

  const kit = { W: W, H: H, COND: COND, TEXT: TEXT, MONO: MONO, clamp: clamp, ease: ease, font: font, fit: fit, wrap: wrap, pill: pill, words: words, clock: clock, cover: cover, still: still, pen: pen, flag: flag, face: face, Crawl: Crawl, safe: safe, phone: phone };

  /* ========================================================================
     2. THE CHANNELS (each registered by city/channels.js)
        { id, name, no, hue,            what it is called on the words
          fps, fpsPhone                  pictures a second when he looks at it
          on(hour) -> bool               is there a programme now? else the test card
          paint(c, e)                    the whole picture, flat. A generator stops between its
                                         pieces; e is its own copy and stands still meanwhile
          stage(e) -> null | { shot, key, over(c, e), under(c, e), underKey, stand, strip }
                                         filmed instead (city/newsstudio.js); a new key or
                                         underKey: not before that canvas is painted
          warm(e)                        a generator: what its next pictures will want
          sound(e) -> null | "talk:f" | "talk:m" | "rotor" | "tone" | "crowd" | "piano" | "jingle"
          word() -> null | { id, label, fn }   what one can do about it while he watches }
     ======================================================================== */
  const CH = [], BY = Object.create(null);
  function channel(d) { d.cv = d.ctx = d.tex = null; d.at = -9; d.need = -99; CH.push(d); CH.sort(function (a, b) { return a.no - b.no; }); BY[d.id] = d; return d; }
  function canvas(w, h, mip) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv._cbzRead = "board";                 // (read, and painted again: core/texfree.js)
    const x = pen(cv), t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = !!mip; if (!mip) t.minFilter = THREE.LinearFilter; else t.anisotropy = 4;
    return { cv: cv, ctx: x, tex: t };
  }
  // (it has a picture from the first day, a black one: a material that gets its first later is another program, and is not drawn until the driver has it)
  let BLACK = null;
  function black() { if (!BLACK) { BLACK = new THREE.DataTexture(new Uint8Array([4, 5, 6, 255]), 1, 1, THREE.RGBAFormat); if (THREE.SRGBColorSpace != null) BLACK.colorSpace = THREE.SRGBColorSpace; BLACK.needsUpdate = true; } return BLACK; }
  function matFor(d) {
    if (d.mat) return d.mat;
    d.mat = new THREE.MeshBasicMaterial({ color: 0xe8e8e8, map: black() }); d.mat.toneMapped = false; d.mat._shared = true; d.mat.name = "tv-" + d.id;
    return d.mat;
  }
  function show(d, tex) { matFor(d).map = tex || black(); }
  function own(d) { if (!d.cv) Object.assign(d, canvas(W, H, true)); return d; }
  function giveBack(d) { if (!d.cv) return; if (d.mat && d.mat.map === d.tex) show(d, null); d.tex.dispose(); d.cv.width = d.cv.height = 1; d.cv = d.ctx = d.tex = null; }
  let OFFMAT = null;
  function offMat() { if (!OFFMAT) { OFFMAT = new THREE.MeshLambertMaterial({ color: 0x0a0b0d }); OFFMAT._shared = true; OFFMAT.name = "tv-off"; } return OFFMAT; }

  // what cuts into everything
  const LIVE = channel({ id: "live", name: "Live", no: 99, fps: 6, fpsPhone: 4, spec: null, since: 0, lineAt: 0, paint: function (c, e) { const p = CBZ.tv.paintLive; return p ? p(c, LIVE, e) : null; }, sound: function () { return "talk:m"; } });
  function live(spec) {
    if (spec == null) { if (!LIVE.spec) return false; LIVE.spec = null; scanAt = 0; return true; }
    if (!LIVE.spec || spec.kind && spec.kind !== LIVE.spec.kind) { LIVE.spec = {}; LIVE.since = CLOCK; }
    const was = LIVE.spec.line; Object.assign(LIVE.spec, spec); if (LIVE.spec.line && LIVE.spec.line !== was) LIVE.lineAt = CLOCK;
    LIVE.at = -9; scanAt = 0;                                     // the cut is immediate on every set
    return true;
  }

  /* ========================================================================
     3. THE SETS
     ======================================================================== */
  const SETS = [], MEM = new Map(); let PLANE = null;
  function plane() { if (!PLANE) { PLANE = new THREE.PlaneGeometry(1, 1); PLANE._shared = true; } return PLANE; }
  /* a pane w x h facing +z, for whoever has a box to put it in. o.kind: the
     sort of place (a bar, a waiting room, the lot's kind); o.ch: always this */
  function screen(w, h, o) {
    if (typeof document === "undefined") return null;
    const m = new THREE.Mesh(plane(), offMat()); m.scale.set(w, h, 1); m.castShadow = false; m.receiveShadow = false; m.name = "tv-glass";
    m.userData.transient = true; m.userData.tv = { ch: null, on: true, key: null, o: o || {} };
    SETS.push(m); return m;
  }
  function attached(o) { let p = o; for (let i = 0; i < 64 && p; i++) { if (p.isScene) return true; p = p.parent; } return false; }
  function h01(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 9973) / 9973; }
  const hour = function () { return safe(function () { return +CBZ.citySunHour(); }, 12); };
  /* WHAT IS ON WHERE. Who has switched a set over finds it so. Else it is what the
     people of that place have on: an office and a waiting room the news, a police
     desk its wanted men, a bar whatever moves; at home one looks at this and
     another at that, and not all day at the same. */
  function usual(st, key) {
    if (st.o.ch && BY[st.o.ch]) return st.o.ch;
    const k = String(st.o.kind || ""), r = h01(key + "|" + Math.floor(hour() / 3));
    const of = function (L) { for (let i = 0; i < L.length; i += 2) if (r < L[i + 1] && BY[L[i]]) return L[i]; return "news"; };
    if (/police|precinct|jail|security|guard/.test(k)) return of(["wanted", 0.6, "eagle", 0.8]);
    if (/bar|club|gym|barber|gas|casino|garage|mod/.test(k)) return of(hour() >= 12 ? ["sport", 0.5, "eagle", 0.75, "news", 0.9, "shops", 1] : ["shops", 0.3, "eagle", 0.6, "news", 0.8, "weather", 1]);
    if (/hospital|clinic|bank|office|city|law/.test(k)) return of(["news", 0.75, "weather", 1]);
    const late = hour() >= 22 || hour() < 7; return of(late ? ["film", 0.5, "news", 0.7, "eagle", 0.85, "shops", 1] : ["news", 0.3, "shops", 0.48, hour() >= 12 ? "sport" : "weather", 0.66, "eagle", 0.78, "wanted", 0.9, "film", 1]);
  }
  function stateOf(o) {
    const st = o && o.userData && o.userData.tv; if (!st) return null;
    if (!st.key) {
      const e = o.matrixWorld.elements; st.key = Math.round(e[12] * 2) + "," + Math.round(e[13] * 2) + "," + Math.round(e[14] * 2);
      const M = MEM.get(st.key); if (M) { st.ch = BY[M.ch] ? M.ch : "news"; st.on = M.on; st.mute = M.mute; } else st.ch = usual(st, st.key);
    }
    return st;
  }
  function keep(st) { MEM.delete(st.key); MEM.set(st.key, { ch: st.ch, on: st.on, mute: st.mute }); if (MEM.size > 60) MEM.delete(MEM.keys().next().value); }
  function dress(o, st) { const m = !st.on ? offMat() : matFor(LIVE.spec ? LIVE : BY[st.ch]); if (o.material !== m) o.material = m; }
  function tune(o, id) { const st = stateOf(o); if (!st || !BY[id]) return false; if (st.ch !== id || !st.on) st.cutAt = CLOCK; st.ch = id; st.on = true; keep(st); dress(o, st); BY[id].at = -9; return true; }
  function power(o, on) { const st = stateOf(o); if (!st) return false; st.on = on !== false; keep(st); dress(o, st); return st.on; }
  function sound(o, on) { const st = stateOf(o); if (!st) return false; st.mute = on === false; keep(st); return !st.mute; }

  // ---- which of them are looked at -----------------------------------------------
  const VIEW = [], ROOM = []; let scanAt = 0, fr = null, pm, sph, cp;
  function scan() {
    VIEW.length = 0; ROOM.length = 0;
    const P = CBZ.player, cam = CBZ.camera; if (!P || !P.pos || !cam) return;
    lay(P.pos);
    if (!fr) { fr = new THREE.Frustum(); pm = new THREE.Matrix4(); sph = new THREE.Sphere(); cp = new THREE.Vector3(); }
    cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); cp.setFromMatrixPosition(cam.matrixWorld);
    for (let i = SETS.length - 1; i >= 0; i--) {
      const o = SETS[i], e = o.matrixWorld.elements, x = e[12], y = e[13], z = e[14], d = Math.hypot(x - P.pos.x, z - P.pos.z);
      if (d > NEAR && !(x === 0 && z === 0)) { if ((i & 15) === (Math.floor(CLOCK * 4) & 15) && !attached(o)) SETS.splice(i, 1); continue; }
      if (!attached(o)) { SETS.splice(i, 1); continue; }
      if (o.visible === false || Math.abs(y - P.pos.y) > STOREY || d > NEAR) continue;
      const st = stateOf(o); dress(o, st); st.d = d; st.x = x; st.y = y; st.z = z;
      const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), l = Math.hypot(e[8], e[9], e[10]) || 1; st.w = sx; st.h = sy; st.nx = e[8] / l; st.nz = e[10] / l;
      ROOM.push(o);
      if (!st.on || (cp.x - x) * e[8] + (cp.y - y) * e[9] + (cp.z - z) * e[10] <= 0) continue;                  // (its back)
      sph.center.set(x, y, z); sph.radius = 0.6 * Math.max(sx, sy, 0.2); if (!fr.intersectsSphere(sph)) continue;
      VIEW.push(o);
    }
    const by = function (a, b) { return a.userData.tv.d - b.userData.tv.d; }; VIEW.sort(by); ROOM.sort(by);
    // the nearest few, through the wall or not (a pane is no wall)
    for (let i = 0, n = 0; i < VIEW.length && n < 4; n++) {
      const st = VIEW[i].userData.tv, b = CBZ.wallBetween ? safe(function () { return CBZ.wallBetween(cp.x, cp.z, st.x + st.nx * 0.35, st.z + st.nz * 0.35, st.y); }, null) : null;
      if (b && !b.isGlass && VIEW[i] !== WATCH.o) VIEW.splice(i, 1); else i++;
    }
  }

  // ---- the picture ----------------------------------------------------------------
  const E = { t: 0, dt: 0, hour: 12, watch: false, kit: kit, near: 99 };
  const STAT = { painted: 0, filmed: 0, ms: 0, last: null, others: 0, slice: 0, worst: 0, film: 0 };
  let OV = null, UN = null, FILM = null, otherAt = 0, otherI = 0;
  const now = function () { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); };
  // pictures a second: as many as the channel has for whoever watches; fewer for whoever only passes
  function rate(d) { return Math.max(1.2, (phone() ? d.fpsPhone || 4 : d.fps || 8) * (E.watch ? 1 : E.near < 5 ? 0.6 : E.near < 10 ? 0.4 : 0.25)); }
  function onAir(d) { return !d.on || d.on(E.hour) ? d : null; }

  /* A FRAME HAS ONE THING TO DO: a slice of painting, or a canvas that is done on its
     way to the card, or a picture filmed. The card keeps the old picture until the new
     one is whole, so what one sees is never half of one. */
  const SLICE = 2.2;                         // ms
  let JOB = null, SEND = null;
  function begin(d, on, fn, done) {
    const c = on ? on.ctx : null; if (c) { if (c.setTransform) c.setTransform(1, 0, 0, 1, 0, 0); c.save(); }
    JOB = { d: d, on: on, c: c, cv: on ? on.cv : null, e: Object.assign({}, E), fn: fn, it: null, done: done, ms: 0 };
  }
  const d_ = function (J) { return J.d; };
  function work() {
    const J = JOB, t0 = now(); let fin = false;
    try {
      if (!J.it) { const q = J.c ? J.fn(J.c, J.e) : J.fn(J.e); if (q && typeof q.next === "function") J.it = q; else fin = true; }
      while (!fin && now() - t0 < SLICE) fin = J.it.next().done;
    } catch (e) { STAT.err = String(e && e.stack || e).slice(0, 300); fin = true; }
    const ms = now() - t0; J.ms += ms; J.n = (J.n || 0) + 1; STAT.slice = STAT.slice * 0.95 + ms * 0.05; if (ms > STAT.worst) { STAT.worst = ms; STAT.worstOf = J.d.id + (J.on ? J.on === d_(J) ? "" : "*" : " ahead") + ", slice " + J.n; }
    if (!fin) return;
    JOB = null; if (J.c) { J.c.restore(); STAT.ms = STAT.ms * 0.9 + J.ms * 0.1; if (J.on.cv === J.cv) SEND = J.done; }
  }
  // painted flat: the whole picture on the channel's own canvas
  function flat(d, dt) {
    own(d); E.dt = dt; d.at = CLOCK; const air = onAir(d);
    begin(d, d, air ? d.paint : function (c) { testCard(c, d); }, function () { d.tex.needsUpdate = true; if (FILM !== d) show(d, d.tex); STAT.painted++; STAT.last = d.id; });
  }
  /* filmed: the studio, the place or the presenter, with the channel's furniture over it.
     -> 0 it is painted flat, 1 this frame filmed it, 2 nothing (it is not time yet, or its canvases are being painted) */
  function film(d) {
    const NS = CBZ.newsStudio; if (!NS || !d.stage || !onAir(d) || !NS.ok()) return 0;
    const P = CBZ.player; if (CLOCK < 4.5 || E.near > 18 || P && P.driving) { NS.idle(); FILM = null; return 0; }
    if (!OV) OV = canvas(W, H, false);
    if (!NS.prepare(E.watch)) return 0;                                 // (it is built and linked a piece at a time)
    if (d.waits ? JOB || SEND : CLOCK - d.at < 1 / rate(d) && CLOCK >= d.at) return FILM === d ? 2 : 0;
    E.dt = Math.min(0.4, d.at < 0 ? 0.1 : Math.max(0, CLOCK - d.at));
    const S = d.stage(E); if (!S || !S.shot) { NS.idle(); FILM = null; return 0; }
    d.at = CLOCK; FILM = d;
    const kO = d.id + "|" + S.key, kU = d.id + "|" + S.underKey;
    if (S.under && !UN) UN = canvas(W, H, false);
    if (!JOB && !SEND) {
      const put = function (Q, key, gap, fn) { if (Q.key === key && CLOCK - Q.at < gap && CLOCK >= Q.at) return false; const at = CLOCK; begin(d, Q, fn, function () { Q.key = key; Q.at = at; Q.tex.needsUpdate = true; }); return true; };
      if (!(S.over && OV.key !== kO && put(OV, kO, 0, wipe(S.over)))) if (!(S.under && put(UN, kU, S.underGap || 0.25, S.under)) && S.over) put(OV, kO, S.overGap || 0.25, wipe(S.over));
    }
    if ((d.waits = !!(S.over && OV.key !== kO || S.under && UN.key !== kU))) return 2;           // (the picture from before stands until these are there)
    const t0 = now(), tex = NS.render(S.shot, OV.tex, Math.min(0.4, CLOCK - (d.shotAt == null ? CLOCK - 0.1 : d.shotAt)), { under: S.under ? UN.tex : null, stand: S.stand, strip: S.strip, go: E.watch });
    d.shotAt = CLOCK; if (!tex) { FILM = null; return 0; }
    const ms = now() - t0; STAT.film = STAT.film * 0.9 + ms * 0.1; if (ms > STAT.worst) { STAT.worst = ms; STAT.worstOf = d.id + "*"; }
    show(d, tex); STAT.filmed++; STAT.last = d.id + "*"; return 1;
  }
  function wipe(over) { return function (c, e) { c.clearRect(0, 0, W, H); return over(c, e); }; }
  // what the sets in the room will want, and the channel after this one: nobody waits for it, so it is done when nothing else is
  function ahead() {
    const L = []; for (const o of ROOM) { const st = o.userData.tv; if (st.d > 16) break; if (st.on && BY[st.ch]) L.push(BY[st.ch]); }
    if (WATCH.o) { const A = airing(), i = A.indexOf(BY[stateOf(WATCH.o).ch]); L.push(A[(i + 1) % A.length]); }
    for (const d of L) if (d.warm && !(CLOCK - d.warmAt < 20) && onAir(d)) { d.warmAt = CLOCK; begin(d, null, d.warm); return; }
  }
  /* THE FIRST WORD IN A TYPE costs a tenth of a second: the browser looks for the family and
     opens it. So each is written once where nobody sees it, one a frame, in the menu when
     he reads it, else when the first set is on; and so is the first picture of everything. */
  let typed = false;
  function* type() {
    typed = true; const cv = document.createElement("canvas"); cv.width = 160; cv.height = 90; const c = pen(cv);
    for (const f of [[600, COND], [700, COND], [800, COND], [600, TEXT], [500, MONO]]) { font(c, f[0], 20, f[1]); words(c, "News One 0123456789", 4, 40); yield; }
    return c;
  }
  function* rehearse() {
    const c = typed ? null : yield* type(), A = CBZ.aerial, C = CBZ.CITY && CBZ.CITY.center;
    if (c) { c.save(); c.scale(0.25, 0.25); testCard(c, CH[0] || { name: "News One" }); c.restore(); yield; if (A && C) { try { yield* A.strokes(c, 0, 0, 160, 90, { x: C.x, z: C.z, r: 140, az: 0.4, h: 120, t: 0, live: false }); } catch (e) {} yield; } flag(c, null, 0, 0, 280, 186); }
    if (CBZ.newsStudio && CBZ.newsStudio.rehearse) yield* CBZ.newsStudio.rehearse();
  }
  function picture() {
    if (CLOCK - scanAt >= 0.25 || CLOCK < scanAt) { scanAt = CLOCK; scan(); }
    if (SEND) { const f = SEND; SEND = null; f(); return; }
    if (!typed && !JOB && ROOM.length) begin({ id: "type" }, null, type);
    const NS = CBZ.newsStudio;
    if (!VIEW.length) { if (NS && FILM) NS.idle(); FILM = null; E.t = CLOCK; E.hour = hour(); E.watch = false; if (JOB) work(); else ahead(); return; }
    const f = WATCH.o && VIEW.indexOf(WATCH.o) >= 0 ? WATCH.o : VIEW[0], st = f.userData.tv, d = LIVE.spec ? LIVE : BY[st.ch];
    E.t = CLOCK; E.hour = hour(); E.near = st.d; E.watch = WATCH.o === f; d.need = CLOCK;
    const q = film(d); if (q === 1) return;
    if (!JOB && q === 0 && (CLOCK - d.at >= 1 / rate(d) || CLOCK < d.at)) flat(d, d.at < 0 ? 0.1 : Math.min(0.4, Math.max(0, CLOCK - d.at)));
    // (the others in view take turns between his pictures)
    if (!JOB && VIEW.length > 1 && !LIVE.spec && CLOCK - otherAt >= OTHER_GAP * (phone() ? 2 : 1)) for (let k = 0; k < VIEW.length; k++) {
      const o = BY[VIEW[otherI++ % VIEW.length].userData.tv.ch]; if (!o || o === d) continue; otherAt = CLOCK; o.need = CLOCK; E.watch = false; flat(o, Math.min(0.4, CLOCK - Math.max(0, o.at))); STAT.others++; break;
    }
    if (JOB) work(); else ahead();
  }
  // nobody has asked for it: the test card, the hour under it
  function testCard(c, d) {
    c.fillStyle = "#6d7074"; c.fillRect(0, 0, W, H);
    c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 2; c.beginPath(); for (let x = 0; x <= W; x += 40) { c.moveTo(x, 0); c.lineTo(x, H); } for (let y = 0; y <= H; y += 40) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke();
    c.save(); c.beginPath(); c.arc(W / 2, H / 2, 158, 0, 6.2832); c.clip();
    const B = ["#c9c9c7", "#c5bd2a", "#2bb9bd", "#2fae3e", "#b634a6", "#bd2a25", "#2733a8"]; B.forEach(function (q, i) { c.fillStyle = q; c.fillRect(162 + i * 45.4, 20, 46, 128); });
    for (let i = 0; i < 11; i++) { const v = Math.round(i * 25.5); c.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; c.fillRect(162 + i * 28.9, 226, 29.5, 46); }
    c.fillStyle = "#0a0b0d"; c.fillRect(162, 148, 320, 78); c.fillStyle = "#e9e9e6"; for (let i = 0; i < 60; i++) c.fillRect(162 + i * (3 + i * 0.045), 272, 1.5 + i * 0.022, 34); c.fillStyle = d.hue || "#1b3a6b"; c.fillRect(162, 306, 320, 40);
    font(c, 800, 34); words(c, d.name, W / 2, 178, "#fff", "center"); font(c, 600, 20); words(c, "Back at " + (d.back || "six") + ". It is " + clock(E.hour), W / 2, 208, "#c9ccd0", "center"); c.restore();
    c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.arc(W / 2, H / 2, 158, 0, 6.2832); c.stroke();
    for (const q of [[60, 60], [580, 60], [60, 300], [580, 300]]) { c.lineWidth = 3; c.beginPath(); c.arc(q[0], q[1], 34, 0, 6.2832); c.moveTo(q[0] - 34, q[1]); c.lineTo(q[0] + 34, q[1]); c.moveTo(q[0], q[1] - 34); c.lineTo(q[0], q[1] + 34); c.stroke(); }
  }

  /* ========================================================================
     4. WATCHING, SWITCHING: words by the thumb, a swipe, the keys
     ======================================================================== */
  const WATCH = { o: null };
  // while he watches there is the set and the words that change it, and nothing else on the glass: no map over the corner of the picture
  let bare = null;
  function hold(o) {
    WATCH.o = o; if (typeof document === "undefined" || !document.body || !document.body.classList) return;
    if (!bare && document.head) { bare = document.createElement("style"); bare.textContent = "body.tv-watching :is(#tbtns,#tveh,#tstick,#hotbar,#cRadar,#minimap,#hudPauseBtn,#cObj,#compass,#cityKillFeed,#pickupFeed,#waypointGuide,#cityGigBar,#cCluster,#cityLauncherHud){visibility:hidden!important;pointer-events:none!important}"; document.head.appendChild(bare); }
    document.body.classList.toggle("tv-watching", !!o);
  }
  /* WHAT OF THE SCREEN IS FREE for the picture, in its own pixels. A telephone on its side: all that lies left of the column of
     words (systems/touch.js wordPlace: x its right edge, a word 150 across); upright: all above it. With a mouse: over the key at its foot. */
  function free(w, h) {
    const at = CBZ.touchMode && CBZ.wordPlace ? CBZ.wordPlace() : null;
    if (!CBZ.touchMode) return { x0: 24, x1: w - 24, y0: 24, y1: h - 84 };
    if (w > h) return { x0: 10, x1: (at ? at.x : w - 150) - 150 - 14, y0: 10, y1: h - 10 };
    return { x0: 8, x1: w - 8, y0: 40, y1: (at ? at.y : h - 240) - 200 };
  }
  const airing = function () { return CH.filter(function (d) { return d !== LIVE; }); };
  function step(k) { const o = WATCH.o || null, st = o && stateOf(o); if (!st) return; const L = airing(), i = L.indexOf(BY[st.ch]); tune(o, L[((i + k) % L.length + L.length) % L.length].id); }
  function watch(o) {
    const I = CBZ.hmInspect, st = stateOf(o), cam = CBZ.camera; if (!I || !st || !cam || WATCH.o) return false;
    if (!st.on) power(o, true);
    scan(); if (!(st.w > 0)) return false;
    const t = Math.tan((cam.fov || 60) * Math.PI / 360), touch = !!CBZ.touchMode;
    // the glass, its case and all, as large as it goes in the middle of what is free
    const h = typeof innerHeight === "number" && innerHeight > 0 ? innerHeight : 720, w = h * (cam.aspect || 1.6), F = free(w, h), d = Math.max((st.h + 0.05) / Math.max(60, F.y1 - F.y0), (st.w + 0.03) / Math.max(80, F.x1 - F.x0)) * h / 2 / t, px = 2 * t * d / h;
    const side = (w / 2 - (F.x0 + F.x1) / 2) * px, up = ((F.y0 + F.y1) / 2 - h / 2) * px;
    const rx = st.nz, rz = -st.nx;                                              // (the glass's own right hand)
    const at = { x: st.x + rx * side, y: st.y + up, z: st.z + rz * side }, L = airing(), here = L.indexOf(BY[st.ch]);
    let first = true;
    const ok = I.enter({
      pos: { x: at.x + st.nx * d, y: at.y, z: at.z + st.nz * d }, look: at, stops: L.map(function () { return {}; }), index: Math.max(0, here),
      onStop: function (i) { if (first) { first = false; return; } tune(o, L[i].id); },
      onExit: function () { hold(null); },
      verbs: touch ? null : [{ key: "E", verb: "Next channel", onUse: function () { WATCH.stop(1); } }],
    });
    if (ok) { hold(o); WATCH.stop = function (k) { I.stop(I.index() + k); }; scanAt = -9; }
    return ok;
  }
  function leave() { if (WATCH.o && CBZ.hmInspect) CBZ.hmInspect.exit(); if (WATCH.o) hold(null); }
  function switchOff(o) {
    const st = stateOf(o); if (WATCH.o === o) leave(); power(o, false);
    // whoever was looking at it says so
    let b = null, bd = 6; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || p.ko > 0 || p.asleep || p._dormant || p._propBed || p.rage || !p.pos || Math.abs((p.pos.y || 0) - (st.y || 0)) > 2.6) continue; const d = Math.hypot(p.pos.x - st.x, p.pos.z - st.z); if (d < bd && d > 0.6 && (p.pos.x - st.x) * st.nx + (p.pos.z - st.z) * st.nz > 0) { bd = d; b = p; } }
    if (b && CBZ.citySay) safe(function () { const L = b.vendor ? ["Leave it on. It keeps me company.", "Hey. That stays on."] : ["Hey. I was watching that.", "Do you mind?", "Turn it back on, will you?"]; CBZ.citySay(b, L[Math.floor(h01((b.name || "") + Math.floor(CLOCK)) * L.length)], null, 2.4); }, 0);
  }
  /* WHO IS BEFORE A SET: he faces it from its bright side within some four metres; in a
     seat six, and half turned to it (a waiting room's rows face each other). */
  const seated = function () { const P = CBZ.player; return !!(P && P._propSeat); }, far = function () { return seated() ? 6.4 : 4.2; };
  function before(f) {
    const P = CBZ.player && CBZ.player.pos, st = f.st, yaw = CBZ.cam ? CBZ.cam.yaw : 0; if (!P) return false;
    const dx = st.x - P.x, dz = st.z - P.z, d = Math.hypot(dx, dz) || 0.01; if (dx * st.nx + dz * st.nz > -0.12 * d) return false;
    return d < 0.7 || (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d >= (seated() ? 0.3 : 0.7);
  }
  let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return; wired = true;
    I.registerFixtures({
      id: "television", kind: "television", prio: 2, thumb: true, after: -1, only: before, islands: true, reach: far, dot: function () { return 0.6; },
      list: function () { if (WATCH.o || !ROOM.length || LIVE.gone) return null; const L = []; for (const o of ROOM) { const st = o.userData.tv; if (st.d > far()) break; const f = st.f || (st.f = { st: st, o: o }); f.x = st.x; f.z = st.z; f.y = st.y; L.push(f); } return L; },
      name: function (f) { return f.st.on ? (LIVE.spec ? "On every channel" : BY[f.st.ch].name) : "Television"; },
      verbs: [
        { id: "tv-watch", slot: "e", prio: 3, label: "Watch", canShow: function (f) { return f.st.on && !!CBZ.hmInspect; }, onSelect: function (f) { watch(f.o); } },
        { id: "tv-on", slot: "e", prio: 3, label: "Turn on", canShow: function (f) { return !f.st.on; }, onSelect: function (f) { power(f.o, true); } },
        { id: "tv-off", slot: "f", prio: 2, label: "Turn off", canShow: function (f) { return f.st.on; }, onSelect: function (f) { switchOff(f.o); } },
        { id: "tv-mute", slot: "q", prio: 1, label: function (f) { return f.st.mute ? "Sound on" : "Sound off"; }, canShow: function (f) { return f.st.on; }, onSelect: function (f) { sound(f.o, !!f.st.mute); } },
      ],
    });
    // watching, on a phone: the words that change what is on, and nothing else beside them
    const wordsOf = function () {
      const o = WATCH.o; if (!o) return null; const st = stateOf(o);
      return { name: LIVE.spec ? "On every channel" : BY[st.ch].name, set: [
        { id: "tv-next", label: "Next channel", fn: function () { WATCH.stop(1); } },
        (!LIVE.spec && BY[st.ch].word && safe(BY[st.ch].word, null)) || { id: "tv-sound", label: st.mute ? "Sound on" : "Sound off", fn: function () { sound(o, !!st.mute); } },
        { id: "tv-enough", label: "Leave", fn: leave }] };                    // (three stand there; "Turn off" is a word of the set itself)
    };
    wordsOf.armed = true; (CBZ.dockWords = CBZ.dockWords || []).unshift(wordsOf);
  }

  /* ========================================================================
     4b. THE BOXES OF OTHER HANDS
     ======================================================================== */
  /* spot(o): a black box somebody has drawn into his own walls (a motel's rooms, a
     flat, a dressing room, a bar on an island) is a set too. o.host the group it was
     drawn into; o.x, y, z the middle of its glass and o.nx, nz the way it looks, in
     that group's space (o.world: in the world's); o.w, h what there is of glass;
     o.kind the sort of place. It costs a line in a list: a few real panes go to the
     nearest of them, from REACH on, and a box is no longer black before one can see
     what is on it. */
  const SPOTS = [], PANES = [], REACH = 30;
  function spot(o) { if (!o || !o.host || !(o.w > 0) || !(o.h > 0)) return null; SPOTS.push(o); if (SPOTS.length > 1500) SPOTS.shift(); return o; }
  function stands(g) { let p = g; for (let i = 0; i < 64 && p; i++) { if (p.visible === false || p.userData && p.userData.demolished) return false; if (p.isScene) return true; p = p.parent; } return false; }
  function where(q) {
    const e = q.host.matrixWorld.elements; if (q.X != null && (q.world || q.hx === e[12] && q.hy === e[13] && q.hz === e[14])) return q;
    if (q.world) { q.X = q.x; q.Y = q.y; q.Z = q.z; q.NX = q.nx; q.NZ = q.nz; return q; }
    q.host.updateWorldMatrix(true, false); q.hx = e[12]; q.hy = e[13]; q.hz = e[14];
    q.X = e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12]; q.Y = e[1] * q.x + e[5] * q.y + e[9] * q.z + e[13]; q.Z = e[2] * q.x + e[6] * q.y + e[10] * q.z + e[14]; q.NX = e[0] * q.nx + e[8] * q.nz; q.NZ = e[2] * q.nx + e[10] * q.nz; return q;
  }
  let swept = 0;
  function lay(P) {
    if (!SPOTS.length || !CBZ.scene) return;
    if (CLOCK - swept > 20 || CLOCK < swept) { swept = CLOCK; for (let i = SPOTS.length - 1; i >= 0; i--) if (!SPOTS[i].host.parent) SPOTS.splice(i, 1); }       // (its walls are gone)
    const L = [], n = phone() ? 3 : 6;
    for (const q of SPOTS) { if (q.X != null && (Math.abs(q.X - P.x) > REACH + 40 || Math.abs(q.Z - P.z) > REACH + 40) && q.world) continue; where(q); const dx = q.X - P.x, dz = q.Z - P.z; if (Math.abs(dx) > REACH || Math.abs(dz) > REACH || Math.abs(q.Y - P.y) > STOREY) continue; q.d = Math.hypot(dx, dz); if (q.d < REACH && stands(q.host) && !taken(q)) L.push(q); }
    L.sort(function (a, b) { return a.d - b.d; }); if (L.length > n) L.length = n;
    for (const m of PANES) if (m.userData.spot && L.indexOf(m.userData.spot) < 0 && WATCH.o !== m) { m.userData.spot = null; m.visible = false; m.position.set(0, -4000, 0); m.updateMatrixWorld(true); }
    for (const q of L) {
      if (PANES.some(function (m) { return m.userData.spot === q; })) continue;
      let m = PANES.find(function (m) { return !m.userData.spot; }); if (!m) { m = screen(1, 1); if (!m) return; PANES.push(m); }
      if (m.parent !== CBZ.scene) CBZ.scene.add(m); if (SETS.indexOf(m) < 0) SETS.push(m);
      const w = Math.min(q.w, q.h * 16 / 9), l = Math.hypot(q.NX, q.NZ) || 1; m.userData.spot = q; m.userData.tv = { ch: null, on: true, key: null, o: { kind: q.kind || "", ch: q.ch } }; m.visible = true;
      m.scale.set(w, w * 9 / 16, 1); m.position.set(q.X + q.NX / l * 0.008, q.Y, q.Z + q.NZ / l * 0.008); m.rotation.y = Math.atan2(q.NX, q.NZ); m.updateMatrixWorld(true);
    }
  }
  // (a set of its own hangs there already: the room was fitted out over the old furniture)
  function taken(q) { for (const o of SETS) if (!o.userData.spot && PANES.indexOf(o) < 0) { const e = o.matrixWorld.elements; if (Math.abs(e[12] - q.X) < 4 && Math.abs(e[14] - q.Z) < 4 && Math.abs(e[13] - q.Y) < 1.6) return true; } return false; }

  /* ========================================================================
     5. WHAT ONE HEARS: a small loudspeaker across the room. No words can be
        made out, as through a wall; louder when he watches.
     ======================================================================== */
  const S = { bus: null, ac: null, kind: null, next: 0, left: 0, keep: [] };
  const VOW = [[730, 1090], [530, 1840], [390, 1990], [570, 840], [440, 1020], [660, 1720]];
  function hush() { for (const n of S.keep) { try { n.stop(); } catch (e) {} } S.keep.length = 0; S.kind = null; }
  function hear() {
    const ac = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null; if (!ac || ac.state !== "running") return;
    let o = WATCH.o; if (!o) for (const q of ROOM) { const st = q.userData.tv; if (st.d > HEAR) break; if (st.on && !st.mute && Math.abs(st.y - (CBZ.player.pos.y || 0)) < 2.8) { o = q; break; } }
    const st = o && o.userData.tv, d = st && st.on && !st.mute ? (LIVE.spec ? LIVE : BY[st.ch]) : null, kind = d && g.state === "playing" ? (onAir(d) ? (d.sound ? d.sound(E) : null) : "tone") : null;
    if (!kind) { if (S.kind) { hush(); if (S.bus) S.bus.gain.setTargetAtTime(0, ac.currentTime, 0.06); } return; }
    if (S.ac !== ac) { S.ac = ac; S.bus = ac.createGain(); const hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 230; lp.type = "lowpass"; lp.frequency.value = 3300; S.bus.connect(hp); hp.connect(lp); lp.connect(CBZ.audioSfxBus && CBZ.audioSfxBus() || ac.destination); S.bus.gain.value = 0; }
    S.bus.gain.setTargetAtTime(WATCH.o ? 1 : 0.5 * Math.max(0, 1 - st.d / HEAR), ac.currentTime, 0.12);
    if (kind !== S.kind) { hush(); S.kind = kind; S.next = ac.currentTime + 0.05; S.left = 0; if (kind === "rotor") rotor(ac); if (kind === "tone") tone(ac); if (kind === "crowd") crowd(ac); S.beat = 0; }
    if (/^talk/.test(kind)) while (S.next < ac.currentTime + 0.35) syllable(ac, /:f/.test(kind) ? 205 : 118);
    if (kind === "piano") while (S.next < ac.currentTime + 0.35) rag(ac);
    if (kind === "jingle") while (S.next < ac.currentTime + 0.35) jingle(ac);
  }
  function syllable(ac, f0) {
    if (S.left <= 0) { S.left = 6 + Math.floor(Math.random() * 11); S.of = S.left; S.next += 0.22 + Math.random() * 0.4; }
    const t = S.next, k = S.left / S.of, dur = 0.09 + Math.random() * 0.09, v = VOW[Math.floor(Math.random() * VOW.length)], o = ac.createOscillator(), q = ac.createGain();
    o.type = "sawtooth"; const f = f0 * (0.9 + 0.22 * k + Math.random() * 0.12); o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (S.left === 1 ? 0.8 : 0.97), t + dur);
    q.gain.setValueAtTime(0.0001, t); q.gain.linearRampToValueAtTime(0.05, t + 0.02); q.gain.setValueAtTime(0.045, t + dur * 0.6); q.gain.linearRampToValueAtTime(0.0001, t + dur); q.connect(S.bus);
    for (let i = 0; i < 2; i++) { const b = ac.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = v[i] * (f0 > 160 ? 1.14 : 1); b.Q.value = i ? 9 : 6; o.connect(b); b.connect(q); }
    o.start(t); o.stop(t + dur + 0.02); S.next = t + dur + (Math.random() < 0.3 ? 0.05 : 0.012); S.left--;
  }
  function rotor(ac) {
    const n = ac.sampleRate, b = ac.createBuffer(1, n, n), a = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * 0.93 + (Math.random() * 2 - 1) * 0.07; const p = (i / n * 11) % 1; a[i] = l * (0.35 + 1.5 * Math.exp(-p * 7)) * 2.2; }
    const s = ac.createBufferSource(), q = ac.createGain(); s.buffer = b; s.loop = true; q.gain.value = 0.16; s.connect(q); q.connect(S.bus); s.start(); S.keep.push(s);
  }
  // the stand: many voices far off, it swells and sinks
  function crowd(ac) {
    const n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), a = b.getChannelData(0); let l = 0, m = 0; for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; l = l * 0.9 + r * 0.1; m = m * 0.995 + r * 0.005; a[i] = (l - m) * 1.5; }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), q = ac.createGain(), o = ac.createOscillator(), d = ac.createGain(); s.buffer = b; s.loop = true; f.type = "bandpass"; f.frequency.value = 720; f.Q.value = 0.7; q.gain.value = 0.2; o.frequency.value = 0.13; d.gain.value = 0.08; o.connect(d); d.connect(q.gain); s.connect(f); f.connect(q); q.connect(S.bus); s.start(); o.start(); S.keep.push(s, o);
  }
  function key(ac, hz, t, len, vol, type) { const o = ac.createOscillator(), q = ac.createGain(); o.type = type || "triangle"; o.frequency.value = hz; q.gain.setValueAtTime(0.0001, t); q.gain.linearRampToValueAtTime(vol, t + 0.008); q.gain.exponentialRampToValueAtTime(0.0004, t + len); o.connect(q); q.connect(S.bus); o.start(t); o.stop(t + len + 0.02); }
  const HZ = function (n) { return 261.63 * Math.pow(2, n / 12); };
  // a piano that wants tuning, in the pit of a picture house: bass, chord, bass, chord, and the right hand over it
  const PROG = [[0, 4, 7], [9, 12, 16], [2, 5, 9], [7, 11, 14]];
  function rag(ac) { const i = S.beat++, C1 = PROG[(i >> 3) % 4], t = S.next, d = 0.19; if (i % 2 === 0) { if (i % 4 === 0) key(ac, HZ(C1[(i >> 2) & 1 ? 2 : 0] - 24), t, 0.3, 0.05); else for (const n of C1) key(ac, HZ(n - 12) * 1.003, t, 0.14, 0.016); } if (Math.random() < 0.72) { const n = C1[Math.floor(Math.random() * 3)] + 12 + (Math.random() < 0.2 ? 2 : 0); key(ac, HZ(n), t, 0.3, 0.03); key(ac, HZ(n) * 1.007, t, 0.3, 0.018); } S.next += i & 1 ? d * 0.8 : d * 1.2; }
  const TUNE = [0, 4, 7, 12, 11, 7, 9, -1, 5, 9, 12, 14, 12, 7, 4, -1];
  function jingle(ac) { const i = S.beat++, n = TUNE[i % 16], t = S.next; if (n >= 0) key(ac, HZ(n + 12), t, 0.22, 0.026, "square"); if (i % 4 === 0) key(ac, HZ([0, 5, 9, 7][(i >> 2) % 4] - 12), t, 0.4, 0.05); S.next += 0.17; }
  function tone(ac) { const o = ac.createOscillator(), q = ac.createGain(); o.frequency.value = 440; q.gain.value = 0.006; o.connect(q); q.connect(S.bus); o.start(); S.keep.push(o); }

  /* ========================================================================
     6. THE BOX
     ======================================================================== */
  /* parts(o): the set as boxes in its own space. u = across the screen, y = up
     from the screen's centre, v = toward the viewer (the bezel face is v=0).
     o.w screen width (m), o.mount "stand" | "wall" | "ceiling",
     o.base (stand) metres from the screen centre DOWN to what it stands on,
     o.reach (ceiling) metres from the screen centre UP to the ceiling.
     -> { parts, sw, sh, depth }: depth, how far the screen face sits off the wall. */
  function parts(o) {
    o = o || {};
    const sw = Math.max(0.4, +o.w || 1.1), sh = sw * 9 / 16, B = 0.012, P = [];
    const add = function (u, y, v, w, h, d, c, glow) { P.push({ u: u, y: y, v: v, w: w, h: h, d: d, c: c, glow: !!glow }); };
    add(0, 0, -0.015, sw + 2 * B, sh + 2 * B, 0.03, 0x0b0c0e);                                 // the panel, 12 mm bezel
    add(0, -(sh / 2 + B + 0.008), -0.013, sw + 2 * B, 0.016, 0.026, 0x17191c);                  // the chin
    add(sw * 0.28, -(sh / 2 + B + 0.008), 0.0005, 0.03, 0.004, 0.002, 0x9aa0a8);                // the maker's mark
    add(sw / 2 - 0.02, -(sh / 2 + B + 0.008), 0.0005, 0.008, 0.004, 0.002, 0xff3a2a, true);     // power light
    add(0, -sh * 0.04, -0.05, sw * 0.62, sh * 0.62, 0.04, 0x15171a);                            // back housing
    const mount = o.mount || "stand"; let depth = 0.07;
    if (mount === "stand") {
      const base = Math.max(sh / 2 + 0.05, +o.base || sh / 2 + 0.1), top = -sh * 0.2, bot = -base + 0.012;
      add(0, -base + 0.006, -0.03, Math.max(0.28, sw * 0.3), 0.012, 0.22, 0x1a1b1e);            // foot plate
      add(0, (top + bot) / 2, -0.058, 0.07, top - bot, 0.03, 0x1a1b1e);                         // neck
    } else if (mount === "wall") {
      add(0, -sh * 0.04, -0.085, Math.min(0.4, sw * 0.32), Math.min(0.3, sh * 0.4), 0.03, 0x2a2c30);   // bracket
      depth = 0.1;
    } else if (mount === "ceiling") {
      const reach = Math.max(sh / 2 + 0.1, +o.reach || sh / 2 + 0.6), bot = sh * 0.2;
      add(0, (reach + bot) / 2, -0.05, 0.045, reach - bot, 0.045, 0x202226);                    // drop pole
      add(0, reach - 0.006, -0.05, 0.18, 0.012, 0.18, 0x2a2c30);                                // ceiling plate
      add(0, sh * 0.14, -0.08, 0.16, 0.12, 0.03, 0x2a2c30);                                     // tilt head
    }
    return { parts: P, sw: sw, sh: sh, depth: depth };
  }
  // the set as ONE mesh (one geometry per size, kept) and its pane
  const BODY = new Map(); let BODY_MAT = null;
  function bodyGeo(key, T) {
    let geo = BODY.get(key); if (geo) return geo;
    const pos = [], nor = [], col = [], idx = [], cc = new THREE.Color();
    for (const p of T.parts) {
      const bg = new THREE.BoxGeometry(p.w, p.h, p.d); bg.translate(p.u, p.y, p.v);
      const a = bg.attributes, base = pos.length / 3; cc.setHex(p.c);
      for (let k = 0; k < a.position.count; k++) { pos.push(a.position.getX(k), a.position.getY(k), a.position.getZ(k)); nor.push(a.normal.getX(k), a.normal.getY(k), a.normal.getZ(k)); col.push(cc.r, cc.g, cc.b); }
      const ix = bg.index.array; for (let k = 0; k < ix.length; k++) idx.push(base + ix[k]); bg.dispose();
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeBoundingSphere(); geo._shared = true; BODY.set(key, geo); return geo;
  }
  /* set(o): a group whose origin is the centre of the screen face, facing +z. o
     as parts() and screen(); for a wall mount place the group at the wall point
     + normal * depth (group.userData.tv.depth). */
  function set(o) {
    o = o || {};
    const T = parts(o), grp = new THREE.Group(); grp.name = "television"; grp.userData.tv = T; grp.userData.transient = true;
    if (!BODY_MAT) { BODY_MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); BODY_MAT._shared = true; }
    const body = new THREE.Mesh(bodyGeo([T.sw.toFixed(3), o.mount || "stand", (+o.base || 0).toFixed(2), (+o.reach || 0).toFixed(2)].join("|"), T), BODY_MAT);
    body.castShadow = false; body.receiveShadow = true; grp.add(body);
    const scr = screen(T.sw, T.sh, o); if (scr) { scr.position.z = 0.0015; grp.add(scr); }
    grp.userData.screen = scr; return grp;
  }

  // ---- the frame ------------------------------------------------------------------
  let hearAcc = 0, tidy = 0;
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0)); CLOCK += dt; wire();
    if (WATCH.o && (!CBZ.hmInspect || !CBZ.hmInspect.active())) hold(null);
    if (!SETS.length && !SPOTS.length) return;
    picture();
    if ((hearAcc += dt) >= 0.12) { hearAcc = 0; hear(); }
    if ((tidy += dt) > 5) { tidy = 0; for (const d of CH) if (d.cv && CLOCK - d.need > FORGET) giveBack(d); }
  }
  if (typeof CBZ.onUpdate === "function") CBZ.onUpdate(48.6, tick);

  // where the sets are that are on, for the people watching them (city/address.js)
  function screens() { const out = []; for (const o of SETS) { const st = o.userData.tv, e = o.matrixWorld.elements; if (st.on && o.visible !== false && attached(o)) out.push({ x: e[12], y: e[13], z: e[14] }); } return out; }

  CBZ.tv = {
    screen: screen, set: set, parts: parts, spot: spot, channel: channel, channels: airing, tune: tune, power: power, sound: sound, stateOf: stateOf, watch: watch, leave: leave, step: step, rehearse: rehearse,
    // (what it has cost is counted anew from here: a look at one channel after the other)
    count: function () { STAT.ms = STAT.film = STAT.slice = STAT.worst = 0; STAT.worstOf = null; if (CBZ.cityMugshotAudit) CBZ.cityMugshotAudit(true); },
    live: live, liveState: function () { return LIVE.spec ? Object.assign({ since: LIVE.since }, LIVE.spec) : null; }, screens: screens, kit: kit,
    room: function () { scan(); return ROOM.slice(); }, watching: function () { return WATCH.o; },
    paintNow: function () { scanAt = -9; for (const d of CH) d.at = -9; return true; },
    audit: function () {
      const f = VIEW[0], st = f && f.userData.tv, near = ROOM[0] && ROOM[0].userData.tv;
      return { sets: SETS.length, boxes: SPOTS.length, room: ROOM.length, inView: VIEW.length, on: st ? st.ch : null, near: near ? { ch: near.ch, on: near.on, mute: !!near.mute, d: +near.d.toFixed(1) } : null, watching: !!WATCH.o, live: LIVE.spec ? LIVE.spec.kind || "address" : null,
        painted: STAT.painted, filmed: STAT.filmed, others: STAT.others, last: STAT.last, ms: +STAT.ms.toFixed(2), worst: +STAT.worst.toFixed(2), worstOf: STAT.worstOf || null, faces: CBZ.cityMugshotAudit ? safe(function () { const m = CBZ.cityMugshotAudit(); return { taken: m.renders, waiting: m.waiting, msStep: m.msStep, step: m.step }; }, null) : null, msFilm: +STAT.film.toFixed(2), canvases: CH.filter(function (d) { return d.cv; }).length + (OV ? 1 : 0) + (UN ? 1 : 0), err: STAT.err || null, hears: S.kind };
    },
    _spots: function () { return SPOTS.filter(function (q) { return stands(q.host); }).map(function (q) { where(q); const l = Math.hypot(q.NX, q.NZ) || 1; return { x: q.X, y: q.Y, z: q.Z, nx: q.NX / l, nz: q.NZ / l, kind: q.kind || "" }; }); },
    _tick: tick, _paint: function (id, c, o) { Object.assign(E, { t: CLOCK, dt: 0.1, hour: hour(), watch: false }, o); const d = BY[id], it = onAir(d) ? d.paint(c, E) : testCard(c, d); if (it && it.next) while (!it.next().done); return E; }, _by: BY, _E: E, _stat: STAT,
  };
})();
