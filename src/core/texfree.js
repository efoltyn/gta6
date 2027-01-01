/* ============================================================
   core/texfree.js — Keep recoverable pixels without retaining every canvas.

   Every sign, ground skin, poster and label in this game is drawn into a 2D
   canvas and handed to three as a CanvasTexture. three uploads the canvas
   and keeps it (texture.image) for as long as the texture lives, so each
   one costs its pixels twice: the canvas backing store in the page and the
   texture on the GPU. Measured (memscope, phone profile): ~320 MB of texture
   SOURCES held after upload in Gang City, 4096x1024 ground skins among them.

   Once a canvas texture is on the GPU and has not been repainted for STABLE_S
   seconds, its canvas is shrunk to 1x1 (the backing store is released; the
   GPU copy is untouched, so the picture is identical). A canvas that is
   still being drawn into (a clock, a feed, a scoreboard: its texture's
   version keeps moving) is never touched, nor is one on the page (the DOM
   minimap, HUD), nor a small one (under 512x512: those are often re-read as sources).

   Release only after capturing the pixels for later re-upload.
   A canvas that is painted on again after that, or copied from, has
   its size and its picture back first (THE PAINTER'S CANVAS, below).
   A phone does not wait for the upload: a picture nobody has drawn yet
   is put by the same way (NOT DRAWN YET, below).
   ?cfg_TEX_FREE=0 turns it off.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !THREE.CanvasTexture) return;
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFG.TEX_FREE == null) CFG.TEX_FREE = true;

  // only big canvases (1 MB+ on desktop, 256 KB+ on mobile): small ones are
  // often read again as SOURCES (entities/pedinstance.js paints a ped's skin
  // into its atlas page from them), unless flagged _cbzFreeSmall = true.
  const MOBILE = !!CBZ.isMobileDevice;
  const STABLE_S = MOBILE ? 2 : 18;
  const MIN_PX = CBZ.deviceClass === "phone" ? 64 * 64 : (MOBILE ? 256 * 256 : 512 * 512);
  const SWEEP_S = MOBILE ? 2 : 3;
  const MAX_DIM = CBZ.deviceClass === "phone" ? 512 : (CBZ.deviceClass === "tablet" ? 2048 : 4096);
  const MAX_AREA = CBZ.deviceClass === "phone" ? 256 * 256 : Infinity;
  const okWR = typeof WeakRef === "function";
  const tracked = [];                 // WeakRef<CanvasTexture>
  const A = { tracked: 0, freed: 0, freedMB: 0, repaintedAfterFree: 0, names: [], lazyPainted: 0, lazyReleased: 0, capped: 0 };

  // how many pixels are really here (one whose picture is put by says the size it will have again)
  function pixelsIn(c) { const S = c._cbzSleep; return S && S.gone ? 1 : c.width * c.height; }
  function giveBack(c) {
    if (!c || c.isConnected || !(pixelsIn(c) > 1)) return;
    const S = c._cbzSleep, P = S && Object.getPrototypeOf(c);
    if (S) Object.setPrototypeOf(c, S.bc);                 // (one that sleeps, below, stays asleep)
    c.width = 1; c.height = 1;
    if (S) Object.setPrototypeOf(c, P);
  }

  /* HOW LARGE A PICTURE GOES TO A PHONE'S CARD. A wall, a poster, a label: 256 x 256
     pixels' worth. What somebody READS has more: a board that is painted again in play,
     and whatever its owner calls so (canvas._cbzRead = "board"; "held" for a sheet that
     fills the screen in your hand). */
  const PHONE = CBZ.deviceClass === "phone";
  const READ = { board: [1024, 512 * 768], held: [1536, 1024 * 768] };
  function cappedDims(w, h, keepSize, read) {
    if (keepSize || !(w > 0 && h > 0)) return [w, h];
    const R = PHONE && read ? READ[read] || READ.board : null, D = R ? R[0] : MAX_DIM, AREA = R ? R[1] : MAX_AREA;
    let s = (w > D || h > D) ? (D / Math.max(w, h)) : 1;
    let dw = Math.max(1, Math.round(w * s)), dh = Math.max(1, Math.round(h * s));
    if (dw * dh > AREA) {
      const as = Math.sqrt(AREA / (w * h));
      s = Math.min(s, as);
      dw = Math.max(1, Math.round(w * s));
      dh = Math.max(1, Math.round(h * s));
    }
    return [dw, dh];
  }

  /* THE PAINTER'S CANVAS IS THE PAINTER'S. It is made smaller the moment its texture is
     made (a phone holds hundreds of signs nobody has looked at yet) and gives all its
     pixels back once the card has them. Whoever then painted on it again still counted in
     the size he had made it: the President's Daily Brief was its own top left corner and
     its boxes could not be tapped, a television lacked its bottom line, a town's sign its
     right edge; or he painted on one pixel, and what he wrote never came (2026-12-22).
     Now such a canvas SLEEPS. The first thing its painter does with it (a stroke, a fill,
     getContext, a new width) wakes it: it has its own size again, what was on it if that
     is still here, and the brush as he had it. What goes to the card is measured when it
     goes (cbzTexImage below), so his size and the card's need not be the same.
     One that wakes after it has been on the card is a BOARD from then on: it is not put to
     sleep again. Whoever paints on top of what was there finds it there: its pixels come out
     of the pack (refill), and so they do for whoever copies from it (drawImage, a pattern);
     it says the size it has for its painter all the while. */
  const BRUSH = ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "lineJoin", "miterLimit", "lineDashOffset", "font", "textAlign", "textBaseline",
    "direction", "globalAlpha", "globalCompositeOperation", "shadowBlur", "shadowColor", "shadowOffsetX", "shadowOffsetY", "imageSmoothingEnabled", "imageSmoothingQuality"];
  function brushOf(x) { const b = {}; for (const k of BRUSH) b[k] = x[k]; return b; }
  function brushTo(x, b) { for (const k of BRUSH) if (b[k] !== undefined && x[k] !== b[k]) x[k] = b[k]; }
  const asleepProtos = new Map();
  // the canvas's (or its brush's) own prototype with every method waking it first
  function asleepOf(o, methods) {
    const base = Object.getPrototypeOf(o);
    let P = asleepProtos.get(base);
    if (P) return P;
    P = Object.create(base);
    const names = methods || (function () { const L = []; for (let q = base; q && q !== Object.prototype; q = Object.getPrototypeOf(q)) for (const k of Object.getOwnPropertyNames(q)) if (L.indexOf(k) < 0) L.push(k); return L; })();
    for (const k of names) {
      if (k === "constructor") continue;
      let d = null; for (let q = base; q && !d; q = Object.getPrototypeOf(q)) d = Object.getOwnPropertyDescriptor(q, k);
      if (!d) continue;
      if (typeof d.value === "function") {
        const fn = d.value;
        Object.defineProperty(P, k, { configurable: true, value: function () { wake(this._cbzSleep ? this : this.canvas); return fn.apply(this, arguments); } });
      } else if (methods && d.set) {                      // (width, height: a painter who makes it anew)
        Object.defineProperty(P, k, { configurable: true, get: function () { const S = this._cbzSleep; return S && S.gone ? (k === "width" ? S.w : S.h) : d.get.call(this); },
          set: function (v) { wake(this, true); d.set.call(this, v); } });
      }
    }
    asleepProtos.set(base, P);
    return P;
  }
  function ctx2d(c) { try { return Object.getPrototypeOf(c).getContext.call(c, "2d"); } catch (e) { return null; } }
  // w x h are what its painter believes it has
  function sleep(c, w, h, x, brush, turn) {
    x = x || ctx2d(c);
    c._cbzSleep = { w: w, h: h, x: x, brush: brush || (x ? brushOf(x) : null), turn: turn || null, bx: x ? Object.getPrototypeOf(x) : null, bc: Object.getPrototypeOf(c) };
    if (x) { brushTo(x, c._cbzSleep.brush); Object.setPrototypeOf(x, asleepOf(x)); }
    Object.setPrototypeOf(c, asleepOf(c, ["getContext", "width", "height", "toDataURL", "toBlob"]));
  }
  // (S.gone: { pixels, w, h }, its picture as it was packed, while the canvas itself is one pixel)
  function refill(c) {
    const S = c && c._cbzSleep, G = S && S.gone; if (!G) return;
    const pc = Object.getPrototypeOf(c), x = S.x, px = x && Object.getPrototypeOf(x);
    Object.setPrototypeOf(c, S.bc); if (x) Object.setPrototypeOf(x, S.bx);
    const brush = x ? brushOf(x) : null;                   // (as he has it now: he may have taken another colour since)
    S.gone = null; S.was = G;                              // (asleep still: until somebody paints, what was packed is what is there)
    c.width = S.w; c.height = S.h;
    if (x) {
      try {
        const im = new ImageData(G.pixels.array, G.w, G.h);
        if (G.w === S.w && G.h === S.h) x.putImageData(im, 0, 0);
        else { const q = document.createElement("canvas"); q.width = G.w; q.height = G.h; q.getContext("2d").putImageData(im, 0, 0); x.drawImage(q, 0, 0, G.w, G.h, 0, 0, S.w, S.h); giveBack(q); }
        if (CBZ.held) CBZ.held.asItWas(G.pixels);
      } catch (e) { console.warn("[texfree] refill", e); }
      brushTo(x, brush);
      Object.setPrototypeOf(x, px);
    }
    Object.setPrototypeOf(c, pc);
    A.refilled = (A.refilled || 0) + 1;
    const refs = c._cbzTexRefs || [];
    for (let i = 0; i < refs.length; i++) { const t = refs[i].deref(); if (t && t._cbzFreed) { t._cbzFreed = false; t._cbzSeen = null; tracked.push(refs[i]); } }
  }
  // whoever copies from one that is put by has it whole
  for (const X of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) for (const k of ["drawImage", "createPattern"]) {
    const fn = X && X.prototype && X.prototype[k]; if (typeof fn !== "function") continue;
    X.prototype[k] = function (im) { if (im && im._cbzSleep && im._cbzSleep.gone) refill(im); return fn.apply(this, arguments); };
  }
  function wake(c, anew) {
    if (!c || !c._cbzSleep) return;
    if (!anew) refill(c);                                  // (anew: he sets its size, and that wipes it)
    const S = c._cbzSleep; c._cbzSleep = null;
    Object.setPrototypeOf(c, S.bc); if (S.x) Object.setPrototypeOf(S.x, S.bx);
    const x = S.x || c.getContext("2d"), had = c.width > 1 && c.height > 1 && !(c.width === S.w && c.height === S.h), brush = x ? brushOf(x) : null;
    let old = null;
    if (had && x) { old = document.createElement("canvas"); old.width = c.width; old.height = c.height; const o = old.getContext("2d"); if (o) o.drawImage(c, 0, 0); else old = null; }
    if (c.width !== S.w || c.height !== S.h) { c.width = S.w; c.height = S.h; }
    if (x) {
      if (old) { x.drawImage(old, 0, 0, old.width, old.height, 0, 0, S.w, S.h); giveBack(old); }
      if (brush) brushTo(x, brush);
      if (S.turn && x.setTransform) x.setTransform(S.turn);
    }
    A.woken = (A.woken || 0) + 1;
    const R = CBZ.renderer, refs = c._cbzTexRefs || [];
    for (let i = 0; i < refs.length; i++) {
      const t = refs[i].deref(); if (!t) continue;
      const p = R && R.properties ? R.properties.get(t) : null, seen = t._cbzShown || !!(p && p.__webglTexture);
      if (seen) { c._cbzBoard = true; if (!c._cbzRead) c._cbzRead = "board"; }
      if (t._cbzFreed) tracked.push(refs[i]);
      t._cbzFreed = false; t._cbzSeen = null;
    }
    c._cbzWoken = (c._cbzWoken | 0) + 1;
  }
  CBZ.canvasWake = wake;
  /* WHAT THREE UPLOADS (vendor/three.r187.js uploadTexture asks here): the texture's own
     picture, or a smaller copy of it. A board's size on the card can grow when it is first
     painted in play; a texture's storage cannot: then it is let go of and made anew. */
  let scratch = null, scratchUsed = false, unpackUsed = false;
  function cardDims(t) {
    const c = t.image;
    return !c || !c._cbzTexRefs || c.isConnected ? null : cappedDims(c.width, c.height, !!c._cbzKeepSize, c._cbzRead);
  }
  self.__cbzTexImage = function (t) {
    const K = t._cbzPack ? unpacked(t) : null; if (K) { t._cbzUpW = K.width; t._cbzUpH = K.height; return K; }
    const c = t.image, d = t._cbzLazy || t._cbzLive ? null : cardDims(t);
    if (!d) return c;
    t._cbzUpW = d[0]; t._cbzUpH = d[1];
    if (d[0] >= c.width && d[1] >= c.height) return c;
    if (!scratch) scratch = document.createElement("canvas");
    scratchUsed = true;
    scratch.width = d[0]; scratch.height = d[1];
    const x = scratch.getContext("2d"); if (!x) return c;
    x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, c.width, c.height, 0, 0, d[0], d[1]);
    return scratch;
  };

  function capCanvasInPlace(c) {
    if (!c || typeof c.getContext !== "function" || c.isConnected || c._cbzKeepSize || c._cbzSleep || c._cbzBoard) return c;
    const w = c.width | 0, h = c.height | 0;
    const dims = cappedDims(w, h, false, c._cbzRead), dw = dims[0], dh = dims[1];
    if (dw === w && dh === h) return c;
    try {
      const x = c.getContext("2d"), brush = x ? brushOf(x) : null, turn = x && x.getTransform ? x.getTransform() : null;
      const tmp = document.createElement("canvas");
      tmp.width = dw; tmp.height = dh;
      const tctx = tmp.getContext("2d");
      if (!x || !tctx) return c;
      tctx.drawImage(c, 0, 0, w, h, 0, 0, dw, dh);
      c.width = dw; c.height = dh;
      x.drawImage(tmp, 0, 0);
      giveBack(tmp);
      sleep(c, w, h, x, brush, turn);
      A.capped++;
    } catch (e) { console.warn("[texfree] cap", e); }
    return c;
  }

  function trackCanvasRef(c, tex) {
    if (!c || typeof c.getContext !== "function" || !tex || !okWR) return;
    let refs = c._cbzTexRefs;
    if (!refs) refs = c._cbzTexRefs = [];
    for (let i = refs.length - 1; i >= 0; i--) {
      const r = refs[i].deref();
      if (!r) refs.splice(i, 1);
      else if (r === tex) return;
    }
    refs.push(new WeakRef(tex));
  }

  // every CanvasTexture made from here on is watched (a subclass: instanceof
  // THREE.CanvasTexture and the isCanvasTexture flag hold as before)
  const Orig = THREE.CanvasTexture;
  class Watched extends Orig {
    constructor(a, b, c, d, e, f, g, h, i) {
      if (a && typeof a.getContext === "function") capCanvasInPlace(a);
      super(a, b, c, d, e, f, g, h, i);
      if (okWR) tracked.push(new WeakRef(this));
      A.tracked++;
      this._cbzOwner = CBZ._texOwner || null;
      if (a && typeof a.getContext === "function") trackCanvasRef(a, this);
    }
    /* THROWN OFF THE CARD BY HAND, by a teardown that asks no rule (CBZ.texDispose, below): the picture the card has
       the only copy of is let go of, not blanked. The city's battle dropped a Humvee of a column that was sent away
       with everything it wore (core/stage.js drop); the camouflage is painted once for every machine in that scheme,
       and the next column drove up black: hulls, doors and shields, for the rest of the run (2026-12-22). */
    dispose() {
      if (this._cbzFreed && !bigOne(this) && letGo(this)) return;
      this._cbzLetGo = false;
      super.dispose();
    }
  }
  THREE.CanvasTexture = Watched;

  /* ---- WHO MADE IT: a texture knows the streamed job it was born in ------
     core/citystream.js sets CBZ._texOwner while a job builds. When that job
     is FREED, what it made is its own to give back, even when the picture
     cannot come back (a canvas released above, a data texture whose bytes
     its owner packed away): the job's next run paints new ones. Without
     this the streamer left every such texture on the GPU: a 4096 airfield
     ground (42 MB) and two town splats per round trip past Cape Harbor. */
  const OrigData = THREE.DataTexture;
  if (OrigData) {
    class OwnedData extends OrigData {
      constructor(a, b, c, d, e, f, g, h, i, j, k) { super(a, b, c, d, e, f, g, h, i, j, k); this._cbzOwner = CBZ._texOwner || null; }
    }
    THREE.DataTexture = OwnedData;
  }
  /* CBZ.texDisposable(t, opts): may a teardown dispose t? THE one rule for
     both teardowns (core/citystream.js freeJob, world/disaster_arena.js
     freeObjectsSteps). A texture three can upload again from what it holds
     (a self-painting canvas, an intact canvas, a data texture with its
     bytes, a loaded image) may always go: the next draw brings it back.
     One that cannot come back (a canvas released above, a data texture
     whose bytes were packed away) goes only when the teardown OWNS it:
     opts.owner is the job being freed and the texture was born in it
     (opts.dataGone: an island root owns every data texture under it).
     A render target's texture (the environment map, a feed) has nothing to
     upload: disposing one made every later render throw (8540e9bc).
     opts.shared: a _shared one that can come back may go too (the streamer
     takes a far job's shared canvases off the GPU; they upload again). */
  // Asking whether a packed DataTexture can be restored must not open its
  // pixels. The image.data getter belongs on an actual read or re-upload.
  const imageBytes = new WeakMap();
  function hasPixels(im) {
    if (!im) return false;
    const h = imageBytes.get(im);
    return h ? !!(h._cbzArr || h._cbzZ) : !!im.data;
  }
  function reuploadable(t) {
    if (t._cbzLazy || t._cbzLive || (t._cbzPack && t._cbzPack.v === t.version)) return true;
    const im = t.image;
    if (!im) return false;
    if (t.isCanvasTexture) return typeof im.getContext === "function" && im.width > 1 && !t._cbzFreed;
    if (hasPixels(im)) return true;
    return (typeof HTMLImageElement !== "undefined" && im instanceof HTMLImageElement && im.complete) ||
           (typeof ImageBitmap !== "undefined" && im instanceof ImageBitmap);
  }
  CBZ.texDisposable = function (t, opts) {
    if (!t || !t.isTexture) return false;
    if (reuploadable(t)) return !t._shared || !!(opts && opts.shared);
    if (t._shared || !opts) return false;
    if (opts.owner && t._cbzOwner === opts.owner) return true;
    return !!(opts.dataGone && t.isDataTexture && t.image && "data" in t.image);
  };
  /* ... and the dispose itself. A self-painting canvas also hands its canvas
     back (the next draw paints it again). ANY OTHER CANVAS IS THE ONLY COPY OF
     ITS PICTURE once the GPU's is gone, and whether somebody still wants it is
     not the tear-down's to guess: twenty-odd files paint a sign, a bark, a
     flight board once, keep it in a variable, and put it on whatever is built
     next. It used to go every time: a town freed before the first tree was
     ever drawn (a Pilot's first minute is in the air) gave back the one bark
     canvas and the one leaf canvas, and from then on every tree in the world
     was a black post with no crown (a blank picture is transparent black: a
     trunk draws it, the leaves' cut-out drops every pixel of it); the first
     airport freed took the flight boards of every other.
     So a picture goes by who can still reach it:
       its canvas is whole   the GPU copy goes, the canvas stays with the
                             texture: the next draw uploads it again, and if
                             nobody keeps the texture both are collected
       only the GPU has it   it stays there until the texture itself is
                             collected (letGo), which a cache prevents
     A BIG ONE (over BIG_PX) does not wait for the collector: a painted ground
     is what a phone runs out of memory on, and nobody caches one. It goes at
     once when the caller says it is its own (opts.own). */
  const BIG_PX = 1024 * 1024;
  function bigOne(t) { const im = t.image; return (t._cbzFreed ? (t._cbzW | 0) * (t._cbzH | 0) : im ? im.width * im.height : 0) > BIG_PX; }
  const gone = typeof FinalizationRegistry === "function" ? new FinalizationRegistry(function (r) {
    try { if (r.gl.isTexture(r.h)) { r.gl.deleteTexture(r.h); r.mem.textures--; A.collected = (A.collected || 0) + 1; } } catch (e) {}
  }) : null;
  function letGo(t) {
    if (t._cbzLetGo) return true;
    const R = CBZ.renderer, p = R && R.properties ? R.properties.get(t) : null, gl = R && R.getContext && R.getContext();
    if (!p || !p.__webglTexture || !gl) return false;
    if (!gone) return true;                                // (a browser that cannot say when: it stays; blank would be worse)
    gone.register(t, { gl: gl, h: p.__webglTexture, mem: R.info.memory });
    t._cbzLetGo = true;
    return true;
  }
  CBZ.texDispose = function (t, opts) {
    const d = Object.getOwnPropertyDescriptor(t, "image"), own = !!(opts && opts.own);
    const im = t.isCanvasTexture && !(d && d.get) ? t.image : null;
    if (im && typeof im.getContext === "function" && !t._shared) {
      const big = bigOne(t);
      t.dispose();                                         // (a small one the card has alone: let go of, Watched.dispose)
      if (own && big && !t._cbzFreed) { giveBack(im); t._cbzFreed = true; }
      return;
    }
    t.dispose();
    if ((t._cbzLazy || t._cbzLive) && t._cbzRelease) t._cbzRelease();
  };

  const TP = THREE.Texture.prototype, desc = Object.getOwnPropertyDescriptor(TP, "needsUpdate");
  if (desc && desc.set) {
    Object.defineProperty(TP, "needsUpdate", {
      configurable: true,
      get: desc.get,
      set: function (v) {
        // (a self-painting picture's .image paints it: not asked)
        const c = v === true && this.isCanvasTexture && !this._cbzLazy && !this._cbzLive ? this.image : null, sized = c && typeof c.getContext === "function" && pixelsIn(c) > 1;
        if (v === true && this._cbzFreed && !sized) {
          /* NOBODY PAINTED (whoever paints wakes the canvas, above): a setting of the
             texture changed. The card keeps the picture it has. */
          A.repaintedAfterFree++;
          if (typeof this._cbzRepaint === "function") { try { this._cbzRepaint(); } catch (e) {} }
          return;
        }
        if (sized) {
          this._cbzFreed = false;
          trackCanvasRef(c, this);                          // (a new canvas put into an old texture)
          // (painted at another size than the card has room for: made anew)
          if (this._cbzUpW && c._cbzTexRefs) { const d = cardDims(this); if (d && (d[0] !== this._cbzUpW || d[1] !== this._cbzUpH)) { this._cbzUpW = 0; this.dispose(); } }
        }
        desc.set.call(this, v);
        // (another texture of a canvas whose picture is put by, a clone: it has the same pack)
        const G = c && c._cbzSleep && c._cbzSleep.gone;
        if (G) { trackCanvasRef(c, this); drop(this); this._cbzPack = { pixels: G.pixels, w: G.w, h: G.h, v: this.version }; this._cbzFreed = true; this._cbzW = G.w; this._cbzH = G.h; }
      },
    });
  }

  // Retain one lossless source per painted canvas. Self-painting textures
  // already have a recipe. Reuse the geometry packing worker for the rest.
  function snapshot(c, x, live) {
    if (!x || !x.getImageData || !CBZ.held || !MOBILE) return null;
    let G = c._cbzSleep && c._cbzSleep.was;                // (refilled for a reader and not painted on since: packed already)
    if (!G) {
      let pixels;
      try { pixels = (c._cbzSleep?.bx || x).getImageData.call(x, 0, 0, c.width, c.height).data; }
      catch (_) { return null; } // a cross-origin canvas has to stay intact
      G = { pixels: { array: pixels, itemSize: 4, version: 0 }, w: c.width, h: c.height };
      if (!CBZ.held.after(G.pixels, true)) return null;
    } else CBZ.held.after(G.pixels, true);
    for (const t of live) {
      drop(t);
      t._cbzPack = { pixels: G.pixels, w: G.w, h: G.h, v: t.version };
    }
    return G;
  }
  const onCard = (R, t) => { const p = R && R.properties ? R.properties.get(t) : null; return !!p && p.__version === t.version; };
  // nobody has touched it for so long: two seconds for one the card has, UNDRAWN_S for one it has not
  function rested(t, up, now) {
    if (t._cbzSeen == null || t._cbzSeenV !== t.version || t._cbzSeenUp !== up) { t._cbzSeen = now; t._cbzSeenV = t.version; t._cbzSeenUp = up; return false; }
    return now - t._cbzSeen >= (up ? STABLE_S : UNDRAWN_S);
  }
  /* NOT DRAWN YET. A sign on a shop four streets off, the flag in a room with its door shut, a face that was copied into
     the crowd's page: painted as the world is built, and its canvas stood open until somebody drew it. At the White House
     gate 133 of a phone's 231 canvases were such, 16.4 MB of 23.5 (heap of 1 Jan 2027: no card had ever asked for them).
     One that has rested UNDRAWN_S in play is packed like one the card has, one every few frames, the largest first and
     only when the card has nothing in hand; its first upload is made from the pack. One whose painter keeps coming back
     is left open. */
  const UNDRAWN_S = 10; let undrawn = [], putN = 0;
  function putBy(R) {
    const t = undrawn.pop()[1].deref(), c = t && !t._cbzFreed && !t._cbzKeep && canvasOf(t);
    if (c && freeCanvasIfReady(c, R, performance.now() / 1000, false, null)) { A.undrawn = (A.undrawn || 0) + 1; A.undrawnMB = (A.undrawnMB || 0) + t._cbzW * t._cbzH * 4 / 1048576; }
    else if (c && t._cbzPack == null && ++c._cbzTries > 2) c._cbzWoken = 9;      // (it cannot be read, or nothing packs here: not asked for ever)
  }
  const canvasOf = (t) => t._cbzCanvas ? t._cbzCanvas() : t.image;      // (a live board's .image makes one)
  function freeCanvasIfReady(c, R, now, forceNow, justUploaded) {
    if (!c || typeof c.getContext !== "function" || c.isConnected || c._cbzBoard || pixelsIn(c) <= 1) return false;
    const refs = c._cbzTexRefs;
    const live = [];
    if (refs && refs.length) {
      let rw = 0;
      for (let i = 0; i < refs.length; i++) {
        const rt = refs[i].deref();
        if (!rt) continue;
        refs[rw++] = refs[i];
        live.push(rt);
      }
      refs.length = rw;
    }
    if (justUploaded && live.indexOf(justUploaded) < 0) live.push(justUploaded);
    if (!live.length) return false;

    for (let i = 0; i < live.length; i++) {
      const rt = live[i];
      if (rt._cbzKeep) return false;
      if (rt === justUploaded) continue;
      if (rt._cbzFreed) continue;
      const up = onCard(R, rt);
      if (!up && (forceNow || !PHONE || !(rt.version > 0))) { rt._cbzSeen = null; return false; }
      if (!forceNow && !rested(rt, up, now)) return false;
    }

    const w = c.width, h = c.height, S = c._cbzSleep, x = S ? S.x : ctx2d(c), turn = S ? S.turn : x && x.getTransform ? x.getTransform() : null, brush = x ? brushOf(x) : null;
    const G = snapshot(c, x, live); if (!G) { c._cbzTries = c._cbzTries | 0; return false; }
    const mb = w * h * 4 / 1048576, ow = S ? S.w : w, oh = S ? S.h : h;
    if (S) { c._cbzSleep = null; Object.setPrototypeOf(c, S.bc); if (S.x) Object.setPrototypeOf(S.x, S.bx); }
    c.width = 1; c.height = 1;
    sleep(c, ow, oh, x, brush, turn);
    c._cbzSleep.gone = G;
    for (let i = 0; i < live.length; i++) {
      const rt = live[i];
      rt._cbzW = G.w; rt._cbzH = G.h;
      rt._cbzFreed = true;
    }
    A.freed++; A.freedMB += mb;
    const labelTex = justUploaded || live[0];
    if (A.names.length < 24) A.names.push(((labelTex && labelTex.name) || "canvas") + " " + mb.toFixed(1) + "MB");

    return true;
  }

  function sweep(forceNow) {
    if (CFG.TEX_FREE === false) return;
    const R = CBZ.renderer; if (!R || !R.properties) return;
    const now = performance.now() / 1000, playing = PHONE && !CBZ.cardUp && CBZ.game && CBZ.game.state === "playing";
    let w = 0; undrawn = [];
    for (let i = 0; i < tracked.length; i++) {
      const t = tracked[i].deref();
      if (!t || t._cbzFreed || t._cbzKeep) continue;   // gone, done, or live: drop the ref
      tracked[w++] = tracked[i];
      const c = canvasOf(t), n = c && typeof c.getContext === "function" ? pixelsIn(c) : 0;
      if (n <= 1) continue;
      if (!t._cbzFreeSmall && !(n >= MIN_PX)) continue;
      if (c.isConnected) continue;                  // on the page (HUD, minimap)
      const up = onCard(R, t);
      if (!up) {                                    // not uploaded, or stale
        if (!playing || !(t.version > 0) || c._cbzBoard || c._cbzWoken > 2) t._cbzSeen = null;
        else if (rested(t, false, now)) undrawn.push([n, tracked[i]]);
        continue;
      }
      if (t._cbzCanvas || !rested(t, true, now) && !forceNow) continue;      // (a live board that is shown is painted again any moment)
      // shared canvases: free once every live referencing texture has uploaded
      freeCanvasIfReady(c, R, now, !!forceNow, null);
    }
    tracked.length = w; undrawn.sort((a, b) => a[0] - b[0]);
  }
  CBZ.texFreeSweepNow = function () { sweep(true); return { freed: A.freed, freedMB: +A.freedMB.toFixed(1) }; };

  // track live referencing textures per canvas (clone() shares the canvas)
  const OT = THREE.Texture.prototype.clone;
  THREE.Texture.prototype.clone = function () {
    // a lazy texture's clone is lazy too (Texture.copy reads .image, which
    // would PAINT the source and hand both the same, never-released canvas)
    if (this._cbzLazy && this._cbzLazyPaint && CBZ.lazyCanvasTexture) {
      const L = this._cbzLazyPaint, t = CBZ.lazyCanvasTexture(L.w, L.h, L.paint, L.opts);
      const src = this, keys = ["name", "mapping", "wrapS", "wrapT", "magFilter", "minFilter", "anisotropy", "format", "internalFormat", "type",
        "rotation", "matrixAutoUpdate", "generateMipmaps", "premultiplyAlpha", "flipY", "unpackAlignment", "colorSpace"];
      for (let i = 0; i < keys.length; i++) t[keys[i]] = src[keys[i]];
      t.offset.copy(src.offset); t.repeat.copy(src.repeat); t.center.copy(src.center); t.matrix.copy(src.matrix);
      t.needsUpdate = true;
      return t;
    }
    const t = OT.call(this);
    const c = this.image;
    if (c && typeof c.getContext === "function") {
      trackCanvasRef(c, this);
      trackCanvasRef(c, t);
      if (okWR) tracked.push(new WeakRef(t));
    }
    return t;
  };
  setInterval(function () {
    if (typeof document !== "undefined" && document.hidden) return;
    // Three may ask several times during one upload. After a whole idle
    // interval release the temporary pixels, keeping the packed source.
    if (MOBILE) {
      if (!unpackUsed) lastT = lastK = null;
      if (!scratchUsed && scratch) giveBack(scratch);
      scratchUsed = unpackUsed = false;
    }
    sweep(false); sweepPainted(performance.now() / 1000); restPhoto(performance.now() / 1000);
  }, SWEEP_S * 1000);

  /* ---- PAINTED WHEN FIRST DRAWN, GIVEN BACK ONCE UPLOADED ------------------
     CBZ.lazyCanvasTexture(w, h, paint[, opts]) returns a CanvasTexture whose
     canvas does not exist until three first reads texture.image, which it
     does only to upload it: the first frame the texture is actually drawn.
     paint(ctx, canvas) runs then, synchronously, so the upload carries the
     full picture (nothing pops). After the upload the canvas is dropped
     again; if three ever needs the pixels back (a lost context, a re-upload)
     the same paint runs again. A sign on a shop across the continent, a paper
     on a desk in a closed room: no canvas at all until someone sees it.
     opts.keep: keep the canvas after upload (a texture read as a SOURCE by
     other code). The painter must be pure: same picture every call. */
  const READERS = new Set();
  /* PAINTED FOR SOMEBODY WHO ONLY LOOKED. Whoever reads .image paints it: a coat whose dust is printed over it, a badge that is
     copied. Its canvas went back after its upload, and one that was read and never drawn kept it for good. Eight seconds
     after its painter was done it goes, unless somebody has painted on it since (its version moved); who asks again has it again. */
  const painted = new Set(), PAINT_KEEP = 8;
  function sweepPainted(now) { for (const q of painted) { if (now - q.at < PAINT_KEEP) continue; painted.delete(q); q.back(); } }
  CBZ.lazyCanvasTexture = function (w, h, paint, opts) {
    opts = opts || {};
    const t = new Orig(undefined);          // not Watched: this one frees itself
    t._cbzOwner = CBZ._texOwner || null;
    const dims = cappedDims(w, h, !!opts.keepSize, opts.read), dw = dims[0], dh = dims[1];
    const isCapped = dw < w || dh < h;
    let cv = null, job = null, mine = null;      // (mine: what the painter made and nobody has taken yet)
    /* A PAINTER MAY BE A GENERATOR (yield between its passes): read .image
       and it runs to the end, as always; t._cbzPaintSteps() is the same
       painting a pass at a time, for an upload that is sliced (core/fxwarm.js
       uploadSteps paints an arriving island's canvases in its slices instead
       of in one uncut call). Either way the picture is the same one. */
    /* A SMALL ONE PAINTS ON THE CPU (willReadFrequently). Its painter may
       read back what it drew (city/clothes.js shades the shell under a cover
       off its own pixels) and entities/pedinstance.js copies it into a ped
       page: on a canvas the browser draws on the GPU each read is a full GPU
       pipeline flush, measured 0.15-0.6 s for one read while an island
       uploads (4x-throttled). A garment atlas (128 x 256) or smaller paints on
       the CPU in a millisecond or two and uploads from memory; a bigger sheet
       (a 320 x 160 ink chart of thousands of strokes: 0.6 s of CPU raster)
       stays on the GPU, where entities/pedinstance.js copies it GPU to GPU. */
    /* WHO READS WHAT HE DREW is found out, whatever the size: the garment atlas grew to 256 x 256 and went to the graphics
       side, and each repaint of a coat stood still for as long as the card had work, 338 ms when he opened his map
       (looks/tour/fr, 24 Dec 2026). On a canvas of that side the read is refused and noted; the painter is run once more on
       the processor, and every picture of his from then on is painted there from the start. (opts.cpu: the caller says so himself) */
    let cpu = !!opts.cpu || w * h <= 32768, reads = false;
    const begin = function () {
      /* (opts.drawn: the painter only draws, lines and letters and gradients; it copies no pixels. Such a one is painted at the size
         it is kept at, whole and sharp. The sheet of all the screens was painted 1536 x 3216 over fifty frames and made smaller at the
         end: twenty megabytes of canvas on a phone that keeps a quarter of it.) */
      const small = isCapped && opts.drawn, c = document.createElement("canvas"); c.width = small ? dw : w; c.height = small ? dh : h;
      let r = null; if (!cpu && READERS.size) cpu = READERS.has(String(paint));
      try { const x = c.getContext("2d", cpu ? { willReadFrequently: true } : undefined); if (small && x) x.scale(dw / w, dh / h); if (!cpu && x) x.getImageData = function () { reads = true; throw new Error("this picture is read: it is painted again on the processor"); }; r = paint(x, c); } catch (e) { console.error("[lazy canvas]", t.name || "", e); }
      job = { c: c, it: r && typeof r.next === "function" ? r : null };
    };
    const end = function () {
      if (reads && !cpu) {
        giveBack(job.c); READERS.add(String(paint)); cpu = true; begin();
        if (job.it) try { while (!job.it.next().done) {} } catch (e) { console.error("[lazy canvas]", t.name || "", e); }
      }
      let c = job.c; job = null;
      if (isCapped && c && (c.width > dw || c.height > dh)) {
        try {
          const out = document.createElement("canvas");
          out.width = dw; out.height = dh;
          const octx = out.getContext("2d");
          if (octx) {
            octx.drawImage(c, 0, 0, c.width, c.height, 0, 0, dw, dh);
            giveBack(c);
            c = out;
            A.capped++;
          }
        } catch (e) {}
      }
      cv = c; A.lazyPainted++;
      if (!opts.keep && !opts.eager && CFG.TEX_FREE !== false) {
        if (mine) painted.delete(mine);
        const v = t.version, q = mine = { at: performance.now() / 1000, back: function () { if (mine !== q) return; mine = null; if (cv === c && t.version === v) { t._cbzRelease(); A.looked = (A.looked || 0) + 1; } } };
        painted.add(q);
      }
    };
    Object.defineProperty(t, "image", {
      configurable: true, enumerable: true,
      get: function () {
        if (!cv) {
          const t0 = performance.now();
          if (!job) begin();
          if (job.it) { try { while (!job.it.next().done) {} } catch (e) { console.error("[lazy canvas]", t.name || "", e); } }
          end(); t._cbzPaintMs = performance.now() - t0;
        }
        return cv;
      },
      set: function (v) { if (v && typeof v.getContext === "function") cv = v; },
    });
    t._cbzPaintSteps = function* () {
      if (cv) return;
      if (!job) { begin(); yield 0; }
      while (job && job.it) {
        let s;
        try { s = job.it.next(); } catch (e) { console.error("[lazy canvas]", t.name || "", e); break; }
        if (s.done) break;
        yield 0;
      }
      if (job) end();
    };
    t._cbzLazy = true; t._cbzLazyW = dw; t._cbzLazyH = dh;   // (sizes for censuses: reading .image paints)
    t._cbzLazyPaint = { w: w, h: h, paint: paint, opts: opts };   // (clone() makes another lazy one)
    // a reader that copied the pixels out (entities/pedinstance.js's atlas)
    // hands the canvas back; the next read paints it again
    t._cbzRelease = function () { if (cv) { giveBack(cv); cv = null; A.lazyReleased++; } };
    if (opts.name) t.name = opts.name;
    if (opts.eager) void t.image;             // painted now (an idle-time painter), still given back after use
    if (CFG.TEX_FREE !== false && !opts.keep) {
      t.onUpdate = function () { if (cv) giveBack(cv); cv = null; A.lazyReleased++; };
    }
    return t;                                 // (CanvasTexture's constructor flagged it for upload)
  };
  /* ---- THE CARD'S SHELF -----------------------------------------------------
     Eli, 2026-12-24: "walk into stores and interact with shit and find what crashes the game". Eleven stores took the
     pictures on the card from 270 to 440 and not one ever left: a sign, a menu, a poster is uploaded the first time it is
     drawn and lay there for the rest of the run, wherever its shop is by now. Every place adds to that, in either world.
     One rule for all of them, whoever painted: A PICTURE NOBODY HAS DRAWN FOR A WHILE LEAVES THE CARD. How long is by how
     much lies there undrawn: over IDLE_MB the longest undrawn go first (none drawn within SOON_S), and past IDLE_S all do.
     HOW IT COMES BACK, whole and in the frame that draws it: one that holds what it was made of (bytes, an image, an intact
     canvas) is uploaded again. All others are read off the card before they go, without waiting for it (a fence), and kept
     packed: rows of equal pixels, which is what a sign is made of, a tenth or so of what they weighed, and unpacked in
     under a millisecond. One that does not pack (a photograph, noise) and can be painted again quickly is painted again;
     one that cannot stays. A picture painted anew forgets its packed copy (its version moved on).
       CBZ.cardShelf.stats()   what lies there, what is packed, what stays because it cannot go */
  const ROOM = { phone: [32, 75, 12], tablet: [64, 120, 20], desktop: [192, 240, 40] }[CBZ.deviceClass] || [192, 240, 40];
  const IDLE_MB = ROOM[0], IDLE_S = ROOM[1], SOON_S = ROOM[2], SHELF_MAX = 1024 * 1024;
  const shelf = new Set(), ages = [];            // (weak: who is forgotten is three's to delete)
  /* AND WHERE HE WAS WHEN IT WAS LAST DRAWN. What he last saw more than ELSEWHERE metres from here is not behind him, it is in another
     street or another town: it goes as soon as it has not been drawn for SOON_S, however little lies there. */
  const ELSEWHERE = 150, WAY = []; let lastF = 0;
  function whereAt(f) { let q = WAY[0]; for (let i = 0; i < WAY.length; i++) if (WAY[i][0] <= f) q = WAY[i]; return q; }      // (WAY: the eye every ten pictures of the last five seconds)
  const SH = { out: 0, outMB: 0, returned: 0, returnedMB: 0, back: 0, packed: 0, packMB: 0, tooRich: 0 };
  self.__cbzTexIn = function (t) {
    t._cbzShown = true;
    if (t._cbzShelvedMB) { SH.returned++; SH.returnedMB += t._cbzShelvedMB; t._cbzShelvedMB = 0; }
    if (okWR && !t.isRenderTargetTexture && !t._cbzShelf) { t._cbzShelf = true; shelf.add(new WeakRef(t)); } const im = PHONE && t.source && t.source.data; if (im && im._cbzRest) { im._cbzRest = false; im._cbzUp = 0; } };
  /* A PHOTOGRAPH THE CARD HAS IS NOT KEPT OPEN HERE TOO. The browser decodes a picture to send it up and keeps it decoded
     for as long as anybody holds the image: shoes, watches, billboards, a horse's coat, 22 MB of a phone for pictures the
     card has. Four seconds after its upload the image is exchanged for one nobody has looked at yet, made of the same file:
     what is held is the file. If the card ever wants it again it is decoded again, in the frame that asks, as the first time. */
  let resting = false;
  // The source can outlive individual textures (clones and context restore).
  // Keep its private URL usable until the image is replaced or collected.
  const photoURLs = PHONE && typeof FinalizationRegistry === "function"
    ? new FinalizationRegistry(function (url) { URL.revokeObjectURL(url); }) : null;
  function restPhoto(now) {
    if (!PHONE || resting || !window.fetch || !window.URL || !URL.createObjectURL) return;
    const R = CBZ.renderer; if (!R || !R.properties) return;
    for (const w of shelf) {
      const t = w.deref(), s = t && t.source, im = s && s.data;
      if (!(im instanceof HTMLImageElement) || im._cbzRest || im.isConnected || !im.complete || im.naturalWidth * im.naturalHeight < 65536) continue;
      const p = usedOf(R, t); if (!p || p.__version !== t.version) continue;
      if (!im._cbzUp) { im._cbzUp = now; continue; } if (now - im._cbzUp < 4) continue;
      const src = im.currentSrc || im.src, end = function () { resting = false; }; resting = im._cbzRest = true;
      window.fetch(src, { cache: "force-cache" }).then(function (r) { return r.blob(); }).then(function (b) {
        const n = new Image(), u = URL.createObjectURL(b);
        n.onload = n.onerror = function (event) {
          // A retained onload closes over im and therefore every earlier
          // decoded image from this texture's upload and eviction cycles.
          n.onload = n.onerror = null;
          if (event.type !== "load" || s.data !== im || !im._cbzRest) { URL.revokeObjectURL(u); end(); return; }
          n._cbzRest = true; n._cbzRestURL = u; s.data = n;
          if (photoURLs) photoURLs.register(n, u, n);
          if (im._cbzRestURL) {
            if (photoURLs) photoURLs.unregister(im);
            URL.revokeObjectURL(im._cbzRestURL);
          }
          A.photos = (A.photos || 0) + 1; end();
        };
        n.src = u;
      }).catch(end);
      return;
    }
  }
  // three asks for a picture to upload
  self.__cbzTexAsk = function (t) { return t._cbzPack && unpacked(t) || t.image; };
  /* rows as they lie on the card (the lowest first where the picture was turned over on its way up): words of a run or of
     loose pixels, each behind its count (x 2, + 1 for a run). null: it does not get smaller than two fifths */
  function pack(px, w, h) {
    const P = new Uint32Array(px.buffer, px.byteOffset, w * h), N = P.length, max = (N * 0.4) | 0, out = new Uint32Array(max + 4); let o = 0, i = 0;
    while (i < N) {
      const c = P[i]; let j = i + 1; while (j < N && P[j] === c) j++;
      if (j - i > 2 || j === N) { if (o + 2 > max) return null; out[o++] = (j - i) * 2 + 1; out[o++] = c; i = j; continue; }
      const at = o++; const from = i;
      while (i < N && !(i + 2 < N && P[i] === P[i + 1] && P[i] === P[i + 2])) { if (o >= max) return null; out[o++] = P[i++]; }
      out[at] = (i - from) * 2;
    }
    return out.slice(0, o);
  }
  function unpackTo(K, P) { const Z = K.z; let o = 0; for (let i = 0; i < Z.length;) { const n = Z[i++], k = n >>> 1; if (n & 1) { P.fill(Z[i++], o, o + k); } else { P.set(Z.subarray(i, i + k), o); i += k; } o += k; } }
  // what goes up again: whole rows, turned back if the way up turns them. (one at a time: three asks for it three times in one upload)
  let lastT = null, lastK = null;
  function unpacked(t) {
    const K = t._cbzPack;
    if (K.v !== t.version) { drop(t); return null; }
    unpackUsed = true;
    if (lastT === t) return lastK;
    if (K.pixels) {
      // These pixels are already in canvas order. Three applies flipY.
      const pixels = K.pixels.array;
      lastK = new ImageData(pixels, K.w, K.h);
      lastT = t;
      CBZ.held.asItWas(K.pixels);
      SH.back++;
      return lastK;
    }
    const im = typeof ImageData === "function" ? new ImageData(K.w, K.h) : { width: K.w, height: K.h, data: new Uint8ClampedArray(K.w * K.h * 4) }, P = new Uint32Array(im.data.buffer);
    unpackTo(K, P);
    if (t.flipY) { const w = K.w, row = new Uint32Array(w); for (let a = 0, b = (K.h - 1) * w; a < b; a += w, b -= w) { row.set(P.subarray(a, a + w)); P.copyWithin(a, b, b + w); P.set(row, b); } }
    lastT = t; lastK = im; SH.back++;
    return im;
  }
  function drop(t) { if (t._cbzPack) { if (t._cbzPack.z) { SH.packed--; SH.packMB -= t._cbzPack.z.length * 4 / 1048576; } t._cbzPack = null; } if (lastT === t) lastT = lastK = null; }
  CBZ.texUnpacked = function (t) { return t && t._cbzPack ? unpacked(t) : null; };
  function dimsOf(t, p) {
    if (p.__cbzW > 0) return [p.__cbzW, p.__cbzH];                // (as three sent it)
    if (t._cbzUpW) return [t._cbzUpW, t._cbzUpH]; if (t._cbzLazyW) return [t._cbzLazyW, t._cbzLazyH]; if (t._cbzFreed && t._cbzW) return [t._cbzW, t._cbzH];
    const im = t.image; return im && im.width > 0 && im.height > 0 ? [im.width, im.height] : [0, 0];
  }
  const mips = (t) => t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter;
  // does it bring its own picture back? (a self-painter too, but he takes his time: 2)
  function own(t) { if (t._cbzLive) return 1; if (t._cbzLazy) return 2; return reuploadable(t) ? 1 : 0; }
  let asking = null, fb = null, turnN = 0, wait = [];
  CBZ.resetTextureShelf = function () {
    asking = fb = lastT = lastK = small = null;
    wait.length = WAY.length = 0;
    lastF = 0; lastTick = -1; playSeconds = lastLook = 0; soonF = -1; ages.length = 0;
  };
  function leave(t, q) { t._cbzShelvedMB = q; THREE.Texture.prototype.dispose.call(t); SH.out++; SH.outMB += q; if (lastT === t) lastT = lastK = null; }
  const usedOf = (R, t) => { const p = R.properties.get(t); return p && p.__webglInit ? p : null; };
  // one is read off the card: asked for now, fetched when the card has it
  function read(R, gl, t, p, d) {
    if (R.getRenderTarget() || !gl.fenceSync || t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.premultiplyAlpha) return false;
    if (!fb) fb = gl.createFramebuffer();
    R.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.__webglTexture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { R.state.bindFramebuffer(gl.FRAMEBUFFER, null); t._cbzRich = t.version; return false; }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, d[0] * d[1] * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, d[0], d[1], gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    R.state.bindFramebuffer(gl.FRAMEBUFFER, null);
    asking = { t: t, buf: buf, d: d, v: t.version, h: p.__webglTexture, n: 0, f: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }; gl.flush();
    return true;
  }
  function fetch(R, gl) {
    const Q = asking; if (++Q.n < 3) return;
    const s = gl.clientWaitSync(Q.f, 0, 0); if (s === gl.TIMEOUT_EXPIRED && Q.n < 240) return;
    if (CBZ.cardFree && !CBZ.cardFree() && Q.n < 120) return;      // (its own fence has passed, but the answer comes after all that was said since: core/loop.js)
    asking = null; gl.deleteSync(Q.f);
    const t = Q.t, p = usedOf(R, t), ok = s !== gl.TIMEOUT_EXPIRED && s !== gl.WAIT_FAILED && p && t.version === Q.v && p.__webglTexture === Q.h;
    if (ok) {
      const px = new Uint8Array(new ArrayBuffer(Q.d[0] * Q.d[1] * 4)); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, Q.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const z = pack(px, Q.d[0], Q.d[1]);
      if (z) { drop(t); t._cbzPack = { z: z, w: Q.d[0], h: Q.d[1], v: t.version }; SH.packed++; SH.packMB += z.length * 4 / 1048576; }
      else { t._cbzRich = t.version; SH.tooRich++; }
    }
    gl.deleteBuffer(Q.buf);
  }
  /* WHAT LIES THERE LIES SMALL. A phone's card reads pictures of a quarter the size as they are (ASTC). One that has been on the card
     for four seconds as it is now, one that can be seen through as well, is read off it with all its smaller ones, made small by another
     thread (src/workers/astc.js, which sends back nothing that would be seen to differ) and put in its own place. One that is painted
     again goes up as it always did; the second time that happens it is left alone. */
  const ROOT = (function () { const s = document.currentScript && document.currentScript.src || ""; const i = s.lastIndexOf("src/core/"); return i > 0 ? s.slice(0, i) : ""; })();
  let hand = null, noHand = !PHONE || typeof Worker !== "function", small = null, smallN = 0;
  const cardK = (gl) => self.__cbzGLAttr && self.__cbzGLAttr.get(gl) && self.__cbzGLAttr.get(gl).cbz;
  const isSmall = (R, t) => { const K = cardK(R.getContext()); return !!(K && K.isSmall && K.isSmall(t)); };
  function mayBeSmall(R, t, p, now) {
    if (noHand || t._cbzAsIs === t.version || t.isDataTexture || t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.premultiplyAlpha || t.isRenderTargetTexture) return false;
    if (t._cbzStillV !== t.version || t._cbzStillH !== p.__webglTexture) { if (t._cbzSmallV !== undefined && t._cbzSmallV !== t.version && ++t._cbzAgain > 1) noMore(t); t._cbzStillV = t.version; t._cbzStillH = p.__webglTexture; t._cbzStillAt = now; return false; }
    return now - t._cbzStillAt >= 4 && !isSmall(R, t);
  }
  function noMore(t) { Object.defineProperty(t, "_cbzAsIs", { get: function () { return this.version; }, configurable: true }); }
  function askSmall(R, gl, t, p) {
    const ext = gl.getExtension("WEBGL_compressed_texture_astc"), d = dimsOf(t, p); if (!ext || !gl.fenceSync) { noHand = true; return; }
    if (R.getRenderTarget() || !d[0] || Math.max(d[0], d[1]) > 2048) return;
    const sizes = [[d[0], d[1]]]; if (mips(t)) while (sizes[sizes.length - 1][0] > 1 || sizes[sizes.length - 1][1] > 1) { const q = sizes[sizes.length - 1]; sizes.push([Math.max(1, q[0] >> 1), Math.max(1, q[1] >> 1)]); }
    let n = 0; for (const q of sizes) n += q[0] * q[1] * 4;
    if (!fb) fb = gl.createFramebuffer();
    R.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ);
    let at = 0, ok = true;
    for (let i = 0; i < sizes.length && ok; i++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.__webglTexture, i);
      if (!i || i === sizes.length - 1) ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (ok) gl.readPixels(0, 0, sizes[i][0], sizes[i][1], gl.RGBA, gl.UNSIGNED_BYTE, at); at += sizes[i][0] * sizes[i][1] * 4;
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); R.state.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { gl.deleteBuffer(buf); t._cbzAsIs = t.version; return; }
    small = { t: t, h: p.__webglTexture, v: t.version, sizes: sizes, n: n, buf: buf, wait: 0, at: 0, f: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), got: undefined, id: ++smallN }; gl.flush();
  }
  let room = null;
  function readBuf(gl, buf, at, to, n) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, at, to, 0, n); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); }
  function stepSmall(R, gl) {
    const Q = small, t = Q.t, p = usedOf(R, t), same = p && t.version === Q.v && p.__webglTexture === Q.h;
    if (Q.f) {
      if (++Q.wait < 3) return; const s = gl.clientWaitSync(Q.f, 0, 0);
      if (s === gl.TIMEOUT_EXPIRED && Q.wait < 240 || CBZ.cardFree && !CBZ.cardFree() && Q.wait < 120) return;
      gl.deleteSync(Q.f); Q.f = null;
      if (!same || s === gl.TIMEOUT_EXPIRED || s === gl.WAIT_FAILED) { gl.deleteBuffer(Q.buf); small = null; return; }
      // (it cannot be read again once it is small: what only the card has is kept packed first, or stays)
      if (!(own(t) === 1 || own(t) === 2 && !(t._cbzPaintMs > 4)) && !(t._cbzPack && t._cbzPack.v === t.version)) {
        const d = Q.sizes[0], px = new Uint8Array(new ArrayBuffer(d[0] * d[1] * 4)); readBuf(gl, Q.buf, 0, px, px.length);
        const z = pack(px, d[0], d[1]);
        if (z) { drop(t); t._cbzPack = { z: z, w: d[0], h: d[1], v: t.version }; SH.packed++; SH.packMB += z.length * 4 / 1048576; } else t._cbzRich = t.version;
      }
      if (!hand) try {
        hand = new Worker(ROOT + "src/workers/astc.js?v=p118");
        hand.onmessage = function (e) { if (small && small.id === e.data.id) small.got = e.data.got || null; };
        hand.onerror = function () { noHand = true; hand = null; small = null; };
      } catch (e) { noHand = true; small = null; return; }
    }
    // A page of it each time round, through one room that stays here: posted, not given away, so the copy on its way lies outside
    // the script engine's heap. Whole pictures were five megabytes of garbage each, ten as Safari counts, and one frame's hitch.
    if (Q.at < Q.n) {
      if (!same || !hand) { gl.deleteBuffer(Q.buf); small = null; return; }
      if (!room) room = new Uint8Array(new ArrayBuffer(262144));
      const n = Math.min(room.length, Q.n - Q.at); readBuf(gl, Q.buf, Q.at, room, n);
      hand.postMessage({ page: room.buffer, at: Q.at, n: n, all: Q.n }); Q.at += n;
      if (Q.at >= Q.n) { gl.deleteBuffer(Q.buf); hand.postMessage({ id: Q.id, sizes: Q.sizes }); }
      return;
    }
    if (Q.got === undefined) return;
    small = null; if (!same) return;
    if (!Q.got) { t._cbzAsIs = t.version; SH.asIs = (SH.asIs || 0) + 1; return; }
    const ext = gl.getExtension("WEBGL_compressed_texture_astc"), S = t.colorSpace === THREE.SRGBColorSpace ? ext.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : ext.COMPRESSED_RGBA_ASTC_4x4_KHR;
    cardK(gl).small(t, S, Q.sizes.map(function (q, i) { return { w: q[0], h: q[1], data: Q.got[i] }; }));
    t._cbzSmallV = t.version; t._cbzAgain = t._cbzAgain || 0; t._cbzStillH = p.__webglTexture; SH.small = (SH.small || 0) + 1; SH.smallMB = (SH.smallMB || 0) + Q.n * 0.75 / 1048576;
  }
  // every few frames one picture: read, or gone
  function put(R, gl) {
    if (asking) { fetch(R, gl); return; }
    while (wait.length) {
      const t = wait.pop().deref(), p = t && usedOf(R, t); if (!p || !(p.__cbzUsed < soonF)) continue;
      const d = dimsOf(t, p), mb = d[0] * d[1] * 4 * (mips(t) ? 4 / 3 : 1) / 1048576, o = own(t);
      if (t._cbzPack && t._cbzPack.v === t.version || o === 1) { leave(t, mb); return; }
      if (t._cbzRich === t.version) { if (o === 2 && !(t._cbzPaintMs > 4)) { leave(t, mb); return; } continue; }
      if (read(R, gl, t, p, d)) return;
      if (o === 2 && !(t._cbzPaintMs > 4)) { leave(t, mb); return; }
    }
  }
  // (every two seconds: who has lain there how long. Time in play only: a menu or a sleeping phone draws nothing)
  // (short: the phone has said so, core/heldpack.js relief. What nobody has seen for twelve seconds goes, one every other frame as ever)
  let short = false, big = [], soonF = -1, lastLook = 0, playSeconds = 0, lastTick = -1;
  function look(R) {
    const now = playSeconds, f = R.info.render.frame; lastLook = now;
    ages.push([now, f]); while (ages.length > 2 && now - ages[1][0] > IDLE_S) ages.shift();
    const old = now - ages[0][0] >= IDLE_S ? ages[0][1] : -1; soonF = -1; for (let i = 0; i < ages.length; i++) if (now - ages[i][0] >= SOON_S) soonF = ages[i][1];
    big = []; const L = []; let mb = 0, all = 0, n = 0, stuck = 0, away = 0; const cam = CBZ.camera && CBZ.camera.position, cx = cam ? cam.x : 0, cz = cam ? cam.z : 0, since = lastF; lastF = f;
    for (const w of shelf) {
      const t = w.deref(); if (!t) { shelf.delete(w); continue; }
      const p = usedOf(R, t); if (!p) { t._cbzShelf = false; shelf.delete(w); continue; }        // (it left some other way; three says when it is back)
      if (t.isDataArrayTexture || t.isData3DTexture || t.isCubeTexture || t.isDepthTexture || t.isVideoTexture || t.isCompressedTexture || t.isExternalTexture || t.isFramebufferTexture || t.mipmaps && t.mipmaps.length) continue;
      if (t._cbzStay || t.isDataTexture && !hasPixels(t.image)) continue;                 // (a sheet somebody writes into on the card itself: entities/pedinstance.js, or one the card has alone)
      if (p.__cbzUsed >= since || t._cbzSawX === undefined) { const q = whereAt(p.__cbzUsed); t._cbzSawX = q ? q[1] : cx; t._cbzSawZ = q ? q[2] : cz; }
      const d = dimsOf(t, p), px = d[0] * d[1], m = px * (isSmall(R, t) ? 1 : 4) * (mips(t) ? 4 / 3 : 1) / 1048576; n++; all += m;
      if (px >= 16384 && mayBeSmall(R, t, p, now)) big.push([m, w]);
      if (!px || px > SHELF_MAX || !(p.__cbzUsed < soonF)) continue;
      if (t._cbzRich === t.version && !(own(t) === 1 || own(t) === 2 && !(t._cbzPaintMs > 4))) { stuck += m; continue; }
      // A long sightline can make the last camera position a poor guess for
      // a screen's location. Repainting a live board costs tens of ms. Keep
      // it within the idle allowance until old, or until the budget is full.
      const expensive = PHONE && t._cbzLive && px >= 128 * 1024;
      const far = !expensive && Math.hypot(t._cbzSawX - cx, t._cbzSawZ - cz) > ELSEWHERE;
      if (far) away += m;
      mb += m; L.push([far ? -1 : p.__cbzUsed, m, w, expensive]);
    }
    SH.n = n; SH.mb = all; SH.idleMB = mb; SH.awayMB = away; SH.stuckMB = stuck;
    big.sort((a, b) => a[0] - b[0]); L.sort((a, b) => a[0] - b[0]); wait.length = 0;
    for (let i = 0; i < L.length && (L[i][0] === -1 || L[i][0] < old || mb > (short && !L[i][3] ? 0 : IDLE_MB)); i++) { wait.push(L[i][2]); mb -= L[i][1]; }
    short = false;
    wait.reverse();
  }
  if (CBZ.onAlways && okWR) CBZ.onAlways(999.97, function () {
    if (CFG.TEX_FREE === false || CFG.TEX_SHELF === false) return;
    const R = CBZ.renderer, g = CBZ.game;
    if (!R || !R.properties || !R.getContext || !g || g.state !== "playing" || CBZ.cardUp || (typeof document !== "undefined" && document.hidden)) { lastTick = -1; return; }
    const gl = R.getContext(); if (!gl || gl.isContextLost()) { lastTick = -1; return; }
    // Count active seconds between frames. At 15 fps, 120 frames took 8 s and
    // every scan treated slow play as sleep, so no texture ever aged past 12 s.
    const now = performance.now();
    if (lastTick >= 0 && now >= lastTick && now - lastTick < 1000) playSeconds += (now - lastTick) / 1000;
    lastTick = now;
    if (turnN % 10 === 0 && CBZ.camera) { WAY.push([R.info.render.frame, CBZ.camera.position.x, CBZ.camera.position.z]); if (WAY.length > 30) WAY.shift(); }
    turnN++;
    if (playSeconds - lastLook >= 2) look(R); else if ((asking || wait.length) && (turnN & 1)) put(R, gl);
    else if (small) stepSmall(R, gl);
    else if (big.length) { const t = big.pop()[1].deref(), p = t && usedOf(R, t); if (p && mayBeSmall(R, t, p, playSeconds)) askSmall(R, gl, t, p); }
    if (undrawn.length && ++putN >= 8 && (!CBZ.cardFree || CBZ.cardFree() || putN > 60)) { putN = 0; putBy(R); }
  });
  CBZ.cardShelf = { counters: SH, stats: function () { return Object.assign({}, SH, { waiting: wait.length + (asking ? 1 : 0) }); }, look: function () { look(CBZ.renderer); }, warned: function () { short = true; lastLook = -9; }, pack: pack, unpackTo: unpackTo };
  /* CBZ.liveCanvas(w, h): A LIVE BOARD (a tally, a roster, a video wall) whose
     canvas does not exist until somebody draws on it or the board is first
     drawn. The shape every board already used: { canvas, cc, tex, w, h,
     paint() } — canvas and cc are made on first read; paint() is the one
     needsUpdate writer. A board in a building nobody has walked into, never
     painted, costs no backing store at all (the situation room's 2048x512
     wall was 4 MB of blank canvas at the phone boot). A board drawn before it
     was ever painted uploads the same blank picture it always did. */
  /* rec.paintWith(fn): the board's painter instead of its pixels. fn draws
     the WHOLE board from the game's state through rec.cc (and may call
     rec.paint(), which is then a no-op). It runs when three uploads the board
     (the first frame it is drawn after a change), and the canvas goes back
     right after the upload; a later change records the painter again. A board
     whose building nobody is in holds no canvas, however often its facts
     change, and when it is drawn it shows the facts of that moment. */
  CBZ.liveCanvas = function (w, h) {
    let cv = null, cc = null, painter = null, inPaint = false, dirty = false, painted = false;
    const tex = new Orig(undefined);        // not Watched: one that is shown is never swept
    const make = function () {
      if (!cv) { cv = document.createElement("canvas"); cv.width = w; cv.height = h; painted = false; if (PHONE && !painter && okWR) { trackCanvasRef(cv, tex); tracked.push(new WeakRef(tex)); } }
      return cv;
    };
    tex._cbzLive = true;
    // (one painted by hand, not through paintWith, and not drawn yet is put by like any other)
    tex._cbzCanvas = function () { return painter ? null : cv; };
    tex._cbzRelease = function () { if (cv) giveBack(cv); cv = null; cc = null; painted = false; };
    Object.defineProperty(tex, "image", {
      configurable: true, enumerable: true,
      get: function () {
        // (three reads .image several times per upload: paint once per change,
        // or again if the canvas was given back)
        if (painter && !inPaint && (dirty || !painted)) {
          dirty = false;
          make();
          inPaint = true;
          try { painter(); } catch (e) { console.error("[live canvas]", tex.name || "", e); }
          inPaint = false; painted = true;
          // after the upload the canvas goes; the painter stays for the next one
          if (CFG.TEX_FREE !== false) tex._cbzDropAfter = true;
        }
        if (cv && !(tex._cbzPack && tex._cbzPack.v === tex.version)) refill(cv);      // (put by, and its version has moved on)
        return make();
      },
      set: function (v) { if (v && typeof v.getContext === "function") { cv = v; cc = null; } },
    });
    // (and what is gone is not painted: the next to ask for it, a second upload or a lost
    // context, was handed a new blank canvas)
    tex.onUpdate = function () { if (tex._cbzDropAfter) { tex._cbzDropAfter = false; if (cv) giveBack(cv); cv = null; cc = null; painted = false; A.lazyReleased++; } };
    tex._cbzLazyW = w; tex._cbzLazyH = h;
    const rec = { tex: tex, w: w, h: h,
      paint: function () { if (!inPaint) tex.needsUpdate = true; return rec; },
      paintWith: function (fn) { painter = fn; dirty = true; tex.needsUpdate = true; return rec; } };
    Object.defineProperty(rec, "canvas", { enumerable: true, get: make });
    Object.defineProperty(rec, "cc", { enumerable: true, get: function () { return cc || (cc = make().getContext("2d")); } });
    return rec;
  };
  /* CBZ.lazyBaked(w, h, bake[, opts]): the same for a baker that makes its
     OWN canvas (or CanvasTexture) in one go. bake() runs at the first upload
     and its picture is copied into the lazy canvas (drawImage, scaled to w x h
     if the baker picked another size), then the baker's canvas is dropped.
     bake must be pure (seeded). */
  CBZ.lazyBaked = function (w, h, bake, opts) {
    // (a baker may hand back a generator whose return value is its picture:
    // a sliced upload then bakes it a pass at a time)
    return CBZ.lazyCanvasTexture(w, h, function* (ctx) {
      let r = bake();
      if (r && typeof r.next === "function") { let s = r.next(); while (!s.done) { yield 0; s = r.next(); } r = s.value; }
      const src = r && r.isTexture ? r.image : r;
      if (src && src.width) ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, w, h);
      if (r && r.isTexture) { if (src && src.getContext) { src.width = 1; src.height = 1; } r.dispose(); }
    }, opts);
  };
  /* A canvas texture painted once, in place, at build time (a painter that
     draws in many calls): give its canvas back right after the upload
     instead of 30 s later. It cannot be repainted (a lost context reloads,
     as for freed arrays). */
  CBZ.freeCanvasAfterUpload = function (t) {
    if (!t || CFG.TEX_FREE === false) return t;
    const prev = t.onUpdate;
    t.onUpdate = function (tex) {
      if (prev) prev.call(this, tex);
      const target = tex || this;
      const c = target && target.image;
      if (!c || typeof c.getContext !== "function" || c.isConnected || target._cbzFreed) return;
      freeCanvasIfReady(c, CBZ.renderer, performance.now() / 1000, true, target);
    };
    return t;
  };
  // A DataTexture must return its actual bytes if WebGL allocates it again.
  // Pack only static pixels after upload. A later repaint replaces the holder.
  CBZ.packImage = function (t) {
    const im = t && t.image;
    if (!im || !MOBILE || !CBZ.held || CFG.TEX_FREE === false) return;
    let h = imageBytes.get(im);
    if (!h) {
      const a = im.data;
      if (!ArrayBuffer.isView(a) || a.byteLength < 2048) return;
      h = { array: a, itemSize: im.width ? Math.max(1, a.length / (im.width * im.height * (im.depth || 1)) | 0) : 1, version: 0 };      // (numbers a dot: like lies beside like)
      if (!CBZ.held.after(h, true)) return;
      Object.defineProperty(im, "data", {
        configurable: true, enumerable: true,
        get() { return h.array; },
        set(value) { h.array = value; h.version++; h._cbzNoPack = false; }
      });
      imageBytes.set(im, h);
    } else CBZ.held.after(h, true);
  };
  CBZ.freeDataAfterUpload = function (t) {
    if (!t || CFG.TEX_FREE === false) return t;
    const prev = t.onUpdate;
    t.onUpdate = function (tex) {
      if (prev) prev.call(this, tex);
      const target = tex || this;
      CBZ.packImage(target);
    };
    return t;
  };
  /* A canvas its owner repaints on events, at any interval (the sky): never
     swept. repaint (optional) is called if it was ever released anyway, so the
     owner can draw it again at once. */
  CBZ.texKeep = function (t, repaint) {
    if (!t) return t;
    t._cbzKeep = true;
    if (typeof repaint === "function") t._cbzRepaint = repaint;
    return t;
  };
  /* ---- A PERSON'S LOOK IS ON THE GPU WHILE SOMEBODY WEARS IT -------------
     city/clothes.js paints one atlas per outfit key and entities/tattoo.js one
     chart per piece of ink; every wearer of a key shares the one texture. They
     used to stay on the GPU for the whole session once drawn: every island
     round trip, every new street, left 4-5 more behind (the Isles leak check
     counted them). Now each look is a RECORD here: the rigs wearing it (weak
     refs, so a dropped rig is no holder), its textures, and when it was last
     worn. A look nobody in the scene wears is kept while the unworn ones fit
     a budget (MB; a phone's is smaller), least recently worn out first, and
     never longer than IDLE_S. Out = its GPU copy goes (the texture's own
     dispose, so three and the ped pages let go of it); the texture object,
     its material and every number read off it stay, and the next draw
     uploads it again, painted again from its key (both painters are pure).
       CBZ.lookTex.track(key, [tex...])  the textures of a look (replaces)
       CBZ.lookTex.wear(ch, slot, key)   rig ch wears key in slot (null = off)
       CBZ.lookTex.audit()               what is resident, worn, gone */
  CBZ.lookTex = (function () {
    const BUDGET_MB = { phone: 3, tablet: 6, desktop: 16 };
    const IDLE_S = 90, LOOK_SWEEP_S = 4;
    const recs = new Map();
    const L = { evicted: 0, evictedMB: 0, revived: 0 };
    const okWR = typeof WeakRef === "function";
    const clock = function () { return performance.now() / 1000; };
    function rec(key) {
      let r = recs.get(key);
      if (!r) { r = { key: key, texs: [], wear: new Set(), last: clock(), mb: 0, out: false }; recs.set(key, r); }
      return r;
    }
    function bytesOf(t) {
      const w = t._cbzLazyW || (t.image && t.image.width) || 0, h = t._cbzLazyH || (t.image && t.image.height) || 0;
      const mip = t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter;
      return w * h * 4 * (mip ? 4 / 3 : 1) / 1048576;
    }
    function resident(t) {
      const R = CBZ.renderer, p = R && R.properties ? R.properties.get(t) : null;
      return !!(p && p.__webglInit);
    }
    function track(key, list) {
      if (!key) return;
      const r = rec(key);
      r.texs = [];
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t || !t.isTexture) continue;
        r.texs.push(t);
        if (t._cbzLookRec) { t._cbzLookRec = r; continue; }
        t._cbzLookRec = r;
        // an upload after the look was put away: somebody draws it that no
        // wear() named (a preview, a corpse clone); count it as worn now
        const prev = t.onUpdate;
        t.onUpdate = function () {
          const rr = t._cbzLookRec;
          if (rr && rr.out) { rr.out = false; rr.last = clock(); L.revived++; }
          if (prev) return prev.apply(this, arguments);
        };
      }
    }
    function wearing(ch, key) {
      const W = ch._lookWear;
      if (!W) return false;
      for (const s in W) if (W[s] === key) return true;
      return false;
    }
    function wear(ch, slot, key) {
      if (!ch || !okWR) return;
      const W = ch._lookWear || (ch._lookWear = {});
      const old = W[slot];
      if (old === key || (old == null && key == null)) return;
      const wr = ch._lookWR || (ch._lookWR = new WeakRef(ch));
      W[slot] = key || null;
      if (old != null && !wearing(ch, old)) { const r = recs.get(old); if (r) r.wear.delete(wr); }
      if (key != null) { const r = rec(key); r.wear.add(wr); r.last = clock(); }
    }
    // in the scene: a parked or dropped rig wears nothing anyone can see
    function attached(ch) {
      const S = CBZ.scene;
      let o = ch.group;
      for (let i = 0; o && i < 64; i++) { if (o === S) return true; o = o.parent; }
      return false;
    }
    function putAway(r) {
      for (let i = 0; i < r.texs.length; i++) {
        const t = r.texs[i];
        if (!resident(t)) continue;
        L.evictedMB += bytesOf(t);
        // the PROTOTYPE's dispose: the owners' own dispose() marks a texture
        // dead (their caches rebuild a dead look); this one only lets the GPU
        // copy go
        THREE.Texture.prototype.dispose.call(t);
      }
      r.out = true;
      L.evicted++;
    }
    function budget() { return BUDGET_MB[CBZ.deviceClass] || BUDGET_MB.desktop; }
    function sweepLooks() {
      if (!okWR || !CBZ.renderer || !CBZ.scene) return;
      const now = clock(), idle = [];
      let idleMB = 0;
      recs.forEach(function (r) {
        let held = 0;
        r.wear.forEach(function (wr) {
          const ch = wr.deref();
          if (!ch || !wearing(ch, r.key)) { r.wear.delete(wr); return; }
          if (attached(ch)) held++;
        });
        if (held) { r.last = now; return; }
        let mb = 0;
        for (let i = 0; i < r.texs.length; i++) if (resident(r.texs[i])) mb += bytesOf(r.texs[i]);
        r.mb = mb;
        if (mb > 0) { idle.push(r); idleMB += mb; }
        else if (!r.wear.size && !r.texs.length) recs.delete(r.key);
      });
      idle.sort(function (a, b) { return a.last - b.last; });
      const B = budget();
      for (let i = 0; i < idle.length; i++) {
        const r = idle[i];
        if (idleMB <= B && now - r.last < IDLE_S) break;
        putAway(r);
        idleMB -= r.mb;
      }
    }
    setInterval(function () {
      if (typeof document !== "undefined" && document.hidden) return;
      sweepLooks();
    }, LOOK_SWEEP_S * 1000);
    function audit() {
      let n = 0, mb = 0, worn = 0, idleMB = 0, texs = 0;
      recs.forEach(function (r) {
        let rm = 0;
        for (let i = 0; i < r.texs.length; i++) { texs++; if (resident(r.texs[i])) { n++; rm += bytesOf(r.texs[i]); } }
        mb += rm;
        if (r.wear.size) worn++; else idleMB += rm;
      });
      return { looks: recs.size, textures: texs, resident: n, residentMB: +mb.toFixed(2), worn: worn, idleResidentMB: +idleMB.toFixed(2),
        budgetMB: budget(), evicted: L.evicted, evictedMB: +L.evictedMB.toFixed(2), revived: L.revived };
    }
    return { track: track, wear: wear, audit: audit, sweep: sweepLooks };
  })();

  CBZ.texFreeAudit = function () { sweep(); return { tracked: tracked.length, created: A.tracked, freed: A.freed, freedMB: +A.freedMB.toFixed(1), lazyPainted: A.lazyPainted, lazyReleased: A.lazyReleased, looked: A.looked || 0, undrawn: A.undrawn || 0, undrawnMB: +(A.undrawnMB || 0).toFixed(1), refilled: A.refilled || 0, paintedWaiting: painted.size, repaintedAfterFree: A.repaintedAfterFree, sample: A.names.slice() }; };
})();
