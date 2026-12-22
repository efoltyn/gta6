/* ============================================================
   core/texfree.js — A PAINTED CANVAS IS KEPT ONCE, ON THE GPU.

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

   The cost is the same as for freed vertex arrays: a lost GL context cannot
   re-upload them, so systems/glcontext.js reloads at the player's position
   (CBZ.freedStaticArrays). A texture that is repainted AFTER its canvas was
   released would upload the 1x1; that is logged loudly (CBZ.texFreeAudit()).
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

  function giveBack(c) { if (c && !c.isConnected && c.width * c.height > 1) { c.width = 1; c.height = 1; } }

  function cappedDims(w, h, keepSize) {
    if (keepSize || !(w > 0 && h > 0)) return [w, h];
    let s = (w > MAX_DIM || h > MAX_DIM) ? (MAX_DIM / Math.max(w, h)) : 1;
    let dw = Math.max(1, Math.round(w * s)), dh = Math.max(1, Math.round(h * s));
    if (dw * dh > MAX_AREA) {
      const as = Math.sqrt(MAX_AREA / (w * h));
      s = Math.min(s, as);
      dw = Math.max(1, Math.round(w * s));
      dh = Math.max(1, Math.round(h * s));
    }
    return [dw, dh];
  }

  function capCanvasInPlace(c) {
    if (!c || typeof c.getContext !== "function" || c.isConnected || c._cbzKeepSize) return c;
    const w = c.width | 0, h = c.height | 0;
    const dims = cappedDims(w, h, false), dw = dims[0], dh = dims[1];
    if (dw === w && dh === h) return c;
    try {
      const tmp = document.createElement("canvas");
      tmp.width = dw; tmp.height = dh;
      const tctx = tmp.getContext("2d");
      if (!tctx) return c;
      tctx.drawImage(c, 0, 0, w, h, 0, 0, dw, dh);
      c.width = dw; c.height = dh;
      const cctx = c.getContext("2d");
      if (cctx) cctx.drawImage(tmp, 0, 0);
      giveBack(tmp);
      A.capped++;
    } catch (e) {}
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
  function reuploadable(t) {
    if (t._cbzLazy || t._cbzLive) return true;
    const im = t.image;
    if (!im) return false;
    if (t.isCanvasTexture) return typeof im.getContext === "function" && im.width > 1 && !t._cbzFreed;
    if (im.data) return true;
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
  const gone = typeof FinalizationRegistry === "function" ? new FinalizationRegistry(function (r) {
    try { if (r.gl.isTexture(r.h)) { r.gl.deleteTexture(r.h); r.mem.textures--; A.collected = (A.collected || 0) + 1; } } catch (e) {}
  }) : null;
  function letGo(t) {
    if (!gone) return false;
    if (t._cbzLetGo) return true;
    const R = CBZ.renderer, p = R && R.properties ? R.properties.get(t) : null, gl = R && R.getContext && R.getContext();
    if (!p || !p.__webglTexture || !gl) return false;
    gone.register(t, { gl: gl, h: p.__webglTexture, mem: R.info.memory });
    t._cbzLetGo = true;
    return true;
  }
  CBZ.texDispose = function (t, opts) {
    const d = Object.getOwnPropertyDescriptor(t, "image"), own = !!(opts && opts.own);
    const im = t.isCanvasTexture && !(d && d.get) ? t.image : null;
    if (im && typeof im.getContext === "function" && !t._shared) {
      const big = (t._cbzFreed ? (t._cbzW | 0) * (t._cbzH | 0) : im.width * im.height) > BIG_PX;
      if (t._cbzFreed && !big && letGo(t)) return;
      t.dispose();
      if (own && big && !t._cbzFreed) { giveBack(im); t._cbzFreed = true; }
      return;
    }
    t.dispose();
    if ((t._cbzLazy || t._cbzLive) && t._cbzRelease) t._cbzRelease();
  };

  // a repaint after the canvas went: say so (the texture now uploads 1x1)
  const TP = THREE.Texture.prototype, desc = Object.getOwnPropertyDescriptor(TP, "needsUpdate");
  if (desc && desc.set) {
    Object.defineProperty(TP, "needsUpdate", {
      configurable: true,
      get: desc.get,
      set: function (v) {
        if (v === true && this._cbzFreed) {
          /* IT WAS LIVE AFTER ALL. The sweep's "not repainted for 30 s" read
             a canvas painted on EVENTS (the sky dome, which repaints only
             when the light moves: a still mid-morning on the title screen
             is minutes; a TV nobody is near; a board) as settled and shrank
             it, and this repaint just drew onto 1x1. Uploading that is the
             black sky (the whole dome one corner pixel). Instead: give the
             canvas its size back, never sweep it again, and SKIP this upload,
             so the GPU keeps the last good picture until the painter's next
             paint lands on a full-size canvas. */
          A.repaintedAfterFree++;
          const c = this.image;
          if (c && this._cbzW) { c.width = this._cbzW; c.height = this._cbzH; }
          this._cbzFreed = false; this._cbzKeep = true;
          if (typeof this._cbzRepaint === "function") { try { this._cbzRepaint(); } catch (e) {} }
          return;
        }
        desc.set.call(this, v);
      },
    });
  }

  function freeCanvasIfReady(c, R, now, forceNow, justUploaded) {
    if (!c || typeof c.getContext !== "function" || c.isConnected || c.width * c.height <= 1) return false;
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
      const rp = R && R.properties ? R.properties.get(rt) : null;
      if (!rp || rp.__version !== rt.version) { rt._cbzSeen = null; return false; }
      if (!forceNow) {
        if (rt._cbzSeen == null || rt._cbzSeenV !== rt.version) { rt._cbzSeen = now; rt._cbzSeenV = rt.version; return false; }
        if (now - rt._cbzSeen < STABLE_S) return false;
      }
    }

    const w = c.width, h = c.height;
    const mb = w * h * 4 / 1048576;
    c.width = 1; c.height = 1;
    for (let i = 0; i < live.length; i++) {
      const rt = live[i];
      rt._cbzW = w; rt._cbzH = h;
      rt._cbzFreed = true;
    }
    A.freed++; A.freedMB += mb;
    const labelTex = justUploaded || live[0];
    if (A.names.length < 24) A.names.push(((labelTex && labelTex.name) || "canvas") + " " + mb.toFixed(1) + "MB");
    CBZ.freedStaticArrays = true;                 // a lost context comes back by reload
    return true;
  }

  function sweep(forceNow) {
    if (CFG.TEX_FREE === false) return;
    const R = CBZ.renderer; if (!R || !R.properties) return;
    const now = performance.now() / 1000;
    let w = 0;
    for (let i = 0; i < tracked.length; i++) {
      const t = tracked[i].deref();
      if (!t || t._cbzFreed || t._cbzKeep) continue;   // gone, done, or live: drop the ref
      tracked[w++] = tracked[i];
      const c = t.image;
      if (!c || typeof c.getContext !== "function" || c.width * c.height <= 1) continue;
      if (!t._cbzFreeSmall && !(c.width * c.height >= MIN_PX)) continue;
      if (c.isConnected) continue;                  // on the page (HUD, minimap)
      const p = R.properties.get(t);
      if (!p || p.__version !== t.version) { t._cbzSeen = null; continue; }   // not uploaded, or stale
      if (t._cbzSeen == null || t._cbzSeenV !== t.version) { t._cbzSeen = now; t._cbzSeenV = t.version; if (!forceNow) continue; }
      if (!forceNow && now - t._cbzSeen < STABLE_S) continue;
      // shared canvases: free once every live referencing texture has uploaded
      freeCanvasIfReady(c, R, now, !!forceNow, null);
    }
    tracked.length = w;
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
    sweep(false);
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
  CBZ.lazyCanvasTexture = function (w, h, paint, opts) {
    opts = opts || {};
    const t = new Orig(undefined);          // not Watched: this one frees itself
    t._cbzOwner = CBZ._texOwner || null;
    const dims = cappedDims(w, h, !!opts.keepSize), dw = dims[0], dh = dims[1];
    const isCapped = dw < w || dh < h;
    let cv = null, job = null;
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
    const cpu = w * h <= 32768;
    const begin = function () {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      let r = null;
      try { r = paint(cpu ? c.getContext("2d", { willReadFrequently: true }) : c.getContext("2d"), c); } catch (e) { console.error("[lazy canvas]", t.name || "", e); }
      job = { c: c, it: r && typeof r.next === "function" ? r : null };
    };
    const end = function () {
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
    };
    Object.defineProperty(t, "image", {
      configurable: true, enumerable: true,
      get: function () {
        if (!cv) {
          if (!job) begin();
          if (job.it) { try { while (!job.it.next().done) {} } catch (e) { console.error("[lazy canvas]", t.name || "", e); } }
          end();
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
    const make = function () { if (!cv) { cv = document.createElement("canvas"); cv.width = w; cv.height = h; painted = false; } return cv; };
    const tex = new Orig(undefined);        // not Watched: a live board is never swept
    tex._cbzLive = true;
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
  /* A DataTexture uploaded once: drop its CPU typed-array copy right after the
     GL upload so it only lives in GPU memory. */
  CBZ.freeDataAfterUpload = function (t) {
    if (!t || CFG.TEX_FREE === false) return t;
    const prev = t.onUpdate;
    t.onUpdate = function (tex) {
      if (prev) prev.call(this, tex);
      const target = tex || this;
      if (target && target.image && target.image.data) {
        target.image.data = null;
        CBZ.freedStaticArrays = true;
      }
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

  CBZ.texFreeAudit = function () { sweep(); return { tracked: tracked.length, created: A.tracked, freed: A.freed, freedMB: +A.freedMB.toFixed(1), lazyPainted: A.lazyPainted, lazyReleased: A.lazyReleased, repaintedAfterFree: A.repaintedAfterFree, sample: A.names.slice() }; };
})();
