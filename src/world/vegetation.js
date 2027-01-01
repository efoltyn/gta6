/* ============================================================
   world/vegetation.js — shared scenery-scale vegetation geometry.

   A TREE IS NOT A GREEN POLYHEDRON ON A BEIGE POLE. Until 2026-09-05 every
   crown in this game was three to five flat-shaded icosahedra and every
   trunk a smooth cylinder, and the owner's verdict from eye level in the
   backcountry was "fake af". This file now builds the thing every game
   builds when it wants a tree to read as a tree at the triangle budget of
   a low-poly blob:

     FOLIAGE = a cloud of LEAF CARDS. Each card is a small quad wearing a
       painted clump of leaves (alpha-tested, so no sorting and no
       transparency pass), placed inside the same lobe layout the old blobs
       used, so the silhouette is ragged the way a canopy is ragged. The
       LIGHTING NORMALS ARE NOT THE CARDS' OWN: every vertex takes the
       direction from the crown's centre through itself, blended toward
       up, so the mass shades like one soft sphere while its edge is a
       thousand leaf tips. Cards deeper in the crown carry a darker vertex
       colour (baked occlusion), which is what makes a crown look full
       rather than hollow. Every card is built with BOTH windings so it
       never disappears from behind; the material stays single-sided,
       which keeps r128's Lambert path from lighting the back of a card
       with the flipped normal.
     WOOD = a smooth-shaded bole wearing a painted bark map, with four
       limbs rising into the crown and four roots into the ground.
     SPRUCE = whorls of drooping needle-sprig cards around a bare axis,
       with a crossed leader at the tip.

   The textures are painted at load on a canvas from a seeded stream (no
   asset, no fetch, deterministic). Headless (no document) the kit still
   builds every geometry; the materials simply have no map, which is what
   the node test relies on.

   Everything is still authored in METRES, seated on y=0, boxed to the
   archetype's nominal radius and height (the CONNECTION LAW in
   world/treeaudit.js proves crown-over-trunk from those boxes), instanced
   through one material per kind and tinted per instance by instanceColor.
   Consumers did not have to change to get the new trees.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // VEG_VARIANTS — see "NO TWO TREES ARE THE SAME MESH" below. Off → every
  // archetype has exactly one variant.
  if (CFG.VEG_VARIANTS == null) CFG.VEG_VARIANTS = true;
  // VEG_VARIANT_MAX — the ceiling on variants per archetype at full quality.
  // The live count is quality-scaled through CBZ.qScale (1 at tier 0), because
  // a variant costs one InstancedMesh per consumer that splits per instance.
  if (CFG.VEG_VARIANT_MAX == null) CFG.VEG_VARIANT_MAX = 3;

  const cache = Object.create(null);
  const mats = Object.create(null);
  const UP = new THREE.Vector3(0, 1, 0);
  const GOLDEN = 2.39996323;
  const LEAF_CUTOFF = 0.45;

  // Deterministic stream. Never Math.random: a crown that differed between
  // two clients would desync nothing but would make every screenshot
  // comparison a lie.
  function vrng(seed) {
    let s = (seed | 0) >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ======================================================================
     THE PAINT — two canvas textures, painted once from a seeded stream.
     Both are painted BRIGHT and nearly grey-green so the per-instance
     instanceColor (forestlook.js's species/altitude/sun-face tints, the
     street planter palette, wildnature's bark) keeps owning the hue.
  ====================================================================== */
  function makeCanvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c.getContext && c.getContext("2d") ? c : null;
  }
  function finishTexture(cv, repeat) {
    const t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    const r = CBZ.renderer;
    if (r && r.capabilities && r.capabilities.getMaxAnisotropy) {
      t.anisotropy = Math.min(4, r.capabilities.getMaxAnisotropy() || 1);
    }
    t.needsUpdate = true;
    // painted once (seeded): the canvas goes back once the texture is on the
    // GPU (core/texfree.js), not 30 s later; the leaf atlas and the bark were
    // 3 MB of canvases on the phone boot's peak
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    return t;
  }
  function rgb(l, r, g, b) {
    return "rgb(" + Math.round(255 * Math.min(1, l * r)) + "," + Math.round(255 * Math.min(1, l * g)) + "," +
      Math.round(255 * Math.min(1, l * b)) + ")";
  }

  // LEAF ATLAS — 2x2 tiles: [0] round-leaf clump, [1] pointed-leaf clump,
  // [2] and [3] spruce sprigs (twig base at the tile's bottom edge = v 0).
  //
  // THE FAR-MIP BODY. Alpha-tested cards thin out with distance: mipmaps
  // average leaf (alpha 1) with gap (alpha 0) and the average drops under
  // the cutoff, so a wood 400 m away becomes a scatter of specks. Each tile
  // therefore carries a body painted at alpha 0.40 — UNDER the 0.45 cutoff,
  // so up close it is discarded and the leaves stand alone — which lifts the
  // averaged alpha over the cutoff in the small mips. Near: leaves. Far: a
  // solid crown. That one number is the whole distance behaviour.
  function paintLeafAtlas() {
    const S = 256, cv = makeCanvas(S * 2, S * 2);
    if (!cv) return null;
    const ctx = cv.getContext("2d");
    const rnd = vrng(0x1eaf);
    ctx.lineCap = "round";

    // A LEAF SPRAY — what a broadleaf card really is: one twig, its
    // branchlets, and the leaves they carry, seen against the light. The
    // twig enters at a tile edge (the card's attachment to its bough), the
    // branchlets fan out, and leaves cluster thickest toward the tips the
    // way new growth does. Leaves are shaded across their width (one half
    // catches the sky, the other is in the leaf's own shade) with a pale
    // midrib, and the hue wanders between yellow-green and blue-green. The
    // ragged outline is the twig structure itself, not a noise rim on a
    // disc; the alpha-0.42 body underneath (under the cutoff) only exists
    // to keep the far mips solid.
    function clump(ox, oy, pointed) {
      const cx = ox + S * 0.5, cy = oy + S * 0.5;
      ctx.save();
      ctx.beginPath(); ctx.rect(ox + 2, oy + 2, S - 4, S - 4); ctx.clip();
      const twigs = [];                       // [x0,y0,x1,y1,width]
      const leaves = [];                      // [x,y,angle,len,L,warm]
      // the stem: in from the bottom edge, bending across the tile
      const bend = (rnd() - 0.5) * S * 0.25;
      const stem = function (t) { return [cx + bend * Math.sin(t * Math.PI * 0.9) * (1 - t * 0.3), oy + S * (0.98 - 0.80 * t)]; };
      for (let i = 0; i < 8; i++) { const a = stem(i / 8), b = stem((i + 1) / 8); twigs.push([a[0], a[1], b[0], b[1], 5.5 - i * 0.55]); }
      const nB = 7;
      for (let i = 0; i < nB; i++) {
        const t = 0.18 + 0.72 * (i / (nB - 1)) + (rnd() - 0.5) * 0.05;
        const p = stem(t), side = i & 1 ? 1 : -1;
        const ang = -Math.PI / 2 + side * (0.55 + rnd() * 0.45);   // up and out
        const len = S * (0.20 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * (0.8 + rnd() * 0.35);
        let x = p[0], y = p[1], a = ang;
        const seg = 5;
        for (let k = 0; k < seg; k++) {
          const nx = x + Math.cos(a) * len / seg, ny = y + Math.sin(a) * len / seg;
          twigs.push([x, y, nx, ny, 3.2 - k * 0.5]);
          // a leaf every step, alternate sides, bigger toward the tip
          for (let q = 0; q < 2; q++) {
            const la = a + (q ? 1 : -1) * (0.7 + rnd() * 0.5);
            leaves.push([nx, ny, la, S * (0.050 + 0.020 * (k / seg) + rnd() * 0.022), 0.5 + 0.5 * rnd(), 0.80 + rnd() * 0.24]);
          }
          x = nx; y = ny; a += (rnd() - 0.5) * 0.35 - side * 0.05;
        }
        leaves.push([x, y, a, S * (0.075 + rnd() * 0.02), 0.6 + 0.4 * rnd(), 0.82 + rnd() * 0.22]);   // terminal leaf
      }
      const tipP = stem(1);
      leaves.push([tipP[0], tipP[1], -Math.PI / 2, S * 0.08, 0.9, 0.8]);
      // inner fill leaves so the spray is a mass, not a skeleton
      for (let i = 0; i < 150; i++) {
        const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * S * 0.36;
        leaves.push([cx + Math.cos(a) * rr, cy - S * 0.04 + Math.sin(a) * rr, rnd() * Math.PI * 2, S * (0.045 + rnd() * 0.03), 0.25 + 0.5 * rnd(), 0.80 + rnd() * 0.22]);
      }
      // THE FAR-MIP BODY follows the spray (fat strokes along every twig,
      // painted opaque on a scratch canvas and laid down at ONE alpha under
      // the cutoff), so a distant card keeps the spray's outline, not a disc
      const body = makeCanvas(S, S);
      if (body) {
        const b = body.getContext("2d");
        b.lineCap = "round"; b.strokeStyle = "rgb(140,165,104)"; b.fillStyle = "rgb(140,165,104)";
        for (const w of twigs) { b.lineWidth = S * 0.13; b.beginPath(); b.moveTo(w[0] - ox, w[1] - oy); b.lineTo(w[2] - ox, w[3] - oy); b.stroke(); }
        b.beginPath(); b.arc(cx - ox, cy - oy - S * 0.04, S * 0.26, 0, Math.PI * 2); b.fill();
        ctx.globalAlpha = 0.42; ctx.drawImage(body, ox, oy); ctx.globalAlpha = 1;
      }
      // dark (deep) leaves first, bright ones on top
      leaves.sort(function (p, q) { return p[4] - q[4]; });
      ctx.lineCap = "round";
      for (const w of twigs) {
        ctx.strokeStyle = "rgb(96,82,66)"; ctx.lineWidth = Math.max(1.2, w[4]);
        ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(w[2], w[3]); ctx.stroke();
      }
      for (const lf of leaves) {
        const len = lf[3], wid = len * (pointed ? 0.40 : 0.62), L = 0.40 + 0.60 * lf[4], warm = lf[5];
        ctx.save(); ctx.translate(lf[0], lf[1]); ctx.rotate(lf[2] + Math.PI / 2);
        // the petiole, then the blade hanging off it
        ctx.strokeStyle = "rgb(90,100,60)"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.18); ctx.stroke();
        ctx.translate(0, -len * 0.18 - len / 2);
        const gr = ctx.createLinearGradient(-wid / 2, 0, wid / 2, 0);
        gr.addColorStop(0, rgb(L * 1.02, warm, 1, 0.64));
        gr.addColorStop(0.5, rgb(L * 0.95, warm, 1, 0.62));
        gr.addColorStop(0.52, rgb(L * 0.77, warm * 0.97, 1, 0.64));
        gr.addColorStop(1, rgb(L * 0.68, warm * 0.95, 1, 0.68));
        ctx.fillStyle = gr;
        ctx.beginPath();
        if (pointed) {
          ctx.moveTo(0, -len / 2);
          ctx.quadraticCurveTo(wid * 0.62, -len * 0.05, 0, len / 2);
          ctx.quadraticCurveTo(-wid * 0.62, -len * 0.05, 0, -len / 2);
        } else {
          ctx.moveTo(0, -len / 2);
          ctx.bezierCurveTo(wid * 0.62, -len * 0.40, wid * 0.58, len * 0.30, 0, len / 2);
          ctx.bezierCurveTo(-wid * 0.58, len * 0.30, -wid * 0.62, -len * 0.40, 0, -len / 2);
        }
        ctx.fill();
        ctx.strokeStyle = "rgba(225,240,180,0.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, len / 2 - 1); ctx.lineTo(0, -len / 2 + 2); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // A SPRUCE BOUGH, seen from above or below: the bough's twig runs down
    // the tile from the trunk end (top edge, v 1) to its tip (bottom edge,
    // v 0); side shoots leave it at ~45 degrees pointing tipward, longest
    // in the middle (the spade outline a spruce bough has), and every shoot
    // is a bottle-brush of short needles, dark on the old wood and paler
    // at the new-growth tips. No straight-edged body: the outline is the
    // shoots themselves. The far-mip body follows the shoots, laid at one
    // alpha under the cutoff, as for the broadleaf sprays.
    function sprig(ox, oy) {
      ctx.save();
      ctx.beginPath(); ctx.rect(ox + 2, oy + 2, S - 4, S - 4); ctx.clip();
      const cx = ox + S * 0.5, yTop = oy + S * 0.02, yEnd = oy + S * 0.96;
      const shoots = [];                                  // [x0,y0,x1,y1,depth]
      const sway = (rnd() - 0.5) * S * 0.08;
      const main = function (t) { return [cx + sway * Math.sin(t * Math.PI), yTop + (yEnd - yTop) * t]; };
      for (let i = 0; i < 10; i++) { const a = main(i / 10), b = main((i + 1) / 10); shoots.push([a[0], a[1], b[0], b[1], 0]); }
      const nS = 11;
      for (let i = 0; i < nS; i++) {
        const t = 0.08 + 0.86 * (i / (nS - 1));
        const len = S * (0.12 + 0.30 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.08))) * (0.85 + rnd() * 0.3);
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          const p = main(t), ang = Math.PI / 2 - sgn * (0.75 + rnd() * 0.3);   // out and tipward
          const ex = p[0] + Math.cos(ang) * len, ey = p[1] + Math.sin(ang) * len;
          shoots.push([p[0], p[1], ex, ey, 1]);
          // a secondary shoot or two off the outer half
          if (len > S * 0.2) {
            const u = 0.5 + rnd() * 0.2, qx = p[0] + (ex - p[0]) * u, qy = p[1] + (ey - p[1]) * u;
            const a2 = ang + sgn * 0.6, l2 = len * 0.35;
            shoots.push([qx, qy, qx + Math.cos(a2) * l2, qy + Math.sin(a2) * l2, 2]);
          }
        }
      }
      const body = makeCanvas(S, S);
      if (body) {
        const b = body.getContext("2d");
        b.lineCap = "round"; b.strokeStyle = "rgb(80,120,80)"; b.lineWidth = S * 0.045;
        for (const w of shoots) { b.beginPath(); b.moveTo(w[0] - ox, w[1] - oy); b.lineTo(w[2] - ox, w[3] - oy); b.stroke(); }
        ctx.globalAlpha = 0.42; ctx.drawImage(body, ox, oy); ctx.globalAlpha = 1;
      }
      ctx.lineCap = "round";
      for (const w of shoots) {
        ctx.strokeStyle = "rgb(104,84,62)"; ctx.lineWidth = w[4] === 0 ? 3.4 : (w[4] === 1 ? 2.0 : 1.4);
        ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(w[2], w[3]); ctx.stroke();
      }
      // needles: a brush along every shoot, both sides, angled forward
      for (const w of shoots) {
        const dx = w[2] - w[0], dy = w[3] - w[1], L = Math.hypot(dx, dy) || 1;
        const ux = dx / L, uy = dy / L, px = -uy, py = ux;
        const n = Math.max(4, (L / 2.6) | 0);
        for (let k = 0; k < n; k++) {
          const u = (k + rnd() * 0.6) / n;
          const x = w[0] + dx * u, y = w[1] + dy * u;
          const nl = S * (0.030 + rnd() * 0.016);
          const Lc = (0.38 + 0.40 * u + rnd() * 0.18) * (w[4] === 0 ? 0.8 : 1);
          ctx.strokeStyle = rgb(Lc, 0.70, 1, 0.70); ctx.lineWidth = 2.2;
          for (let q = -1; q <= 1; q += 2) {
            const fx = ux * 0.55 + px * q * 0.85, fy = uy * 0.55 + py * q * 0.85;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + fx * nl, y + fy * nl); ctx.stroke();
          }
        }
        // the pale new growth at the shoot's tip
        ctx.strokeStyle = rgb(0.95, 0.80, 1, 0.62); ctx.lineWidth = 2.4;
        for (let q = -1; q <= 1; q += 2) {
          ctx.beginPath(); ctx.moveTo(w[2], w[3]);
          ctx.lineTo(w[2] + (ux * 0.8 + px * q * 0.5) * S * 0.03, w[3] + (uy * 0.8 + py * q * 0.5) * S * 0.03); ctx.stroke();
        }
      }
      ctx.restore();
    }

    clump(0, 0, false);
    clump(S, 0, true);
    sprig(0, S);
    sprig(S, S);
    // (where the four meet, one plain white patch: what has no leaf's outline, a bush's dark heart or a petal, is drawn off its middle)
    ctx.fillStyle = "#fff"; ctx.fillRect(S - 4, S - 4, 8, 8);
    return finishTexture(cv, false);
  }

  // BARK — long plates that part and close again, dark in the furrows between them, the grain running up each. Tiles both
  // ways: every mark is drawn again one period over in x and y.
  function paintBark() {
    const W = 512, H = 512, cv = makeCanvas(W, H);
    if (!cv) return null;
    const ctx = cv.getContext("2d");
    const rnd = vrng(0xba2c);
    ctx.fillStyle = "rgb(112,104,95)"; ctx.fillRect(0, 0, W, H);
    ctx.lineCap = "round";
    const tiled = function (fn) { for (let dx = -W; dx <= W; dx += W) for (let dy = -H; dy <= H; dy += H) { ctx.save(); ctx.translate(dx, dy); fn(); ctx.restore(); } };
    const tone = function (l, a) { return "rgba(" + Math.round(l) + "," + Math.round(l * 0.95) + "," + Math.round(l * 0.885) + "," + (a == null ? 1 : a) + ")"; };
    const N = 13, cw = W / N;
    for (let c = 0; c < N; c++) {
      let y = rnd() * 60, end = y + H; const list = [];
      while (y < end - 40) { const h = Math.min(90 + rnd() * 130, end - y); list.push([y, h]); y += h * 0.93; }
      for (const q of list) {
        const x = (c + 0.5) * cw + (rnd() - 0.5) * cw * 0.35, w = cw * (0.78 + rnd() * 0.30), h = q[1], L = 150 + rnd() * 38, k = (rnd() - 0.5) * cw * 0.5, side = [], n = 7;
        for (const e of [-1, 1]) for (let i = 0; i <= n; i++) { const t = i / n, f = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.94 + 0.03))), 0.42); side.push([e * w / 2 * f + k * Math.sin(t * 3.1) + (rnd() - 0.5) * 3.4, e < 0 ? t * h : (1 - t) * h]); }
        const grain = []; for (let i = 0; i < 9; i++) grain.push([(rnd() - 0.5) * w * 0.7, rnd() * h * 0.7, h * (0.12 + rnd() * 0.3), rnd()]);
        tiled(function () {
          ctx.translate(x, q[0]); const path = function (g) { ctx.beginPath(); side.forEach(function (p, i) { const a = p[0] * g, b = h / 2 + (p[1] - h / 2) * (g > 1 ? 1.02 : 0.97); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); }); ctx.closePath(); };
          path(1.05); ctx.fillStyle = tone(L * 0.80); ctx.fill(); path(0.80); ctx.fillStyle = tone(L * 0.94); ctx.fill(); path(0.45); ctx.fillStyle = tone(L * 1.05, 0.8); ctx.fill();
          for (const g of grain) { ctx.strokeStyle = g[3] < 0.62 ? tone(84, 0.42) : tone(205, 0.35); ctx.lineWidth = 1 + g[3] * 1.3; ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.lineTo(g[0] + (g[3] - 0.5) * 6, g[1] + g[2]); ctx.stroke(); }
        });
      }
    }
    // a bloom of lichen here and there
    for (let i = 0; i < 26; i++) { const x = rnd() * W, y = rnd() * H, r = 5 + rnd() * 20, a = 0.06 + rnd() * 0.10; tiled(function () { ctx.fillStyle = "rgba(176,184,160," + a.toFixed(3) + ")"; ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.5, 0, 0, 6.3); ctx.fill(); }); }
    return finishTexture(cv, true);
  }

  const tex = { leaf: undefined, bark: undefined };
  function leafTexture() { if (tex.leaf === undefined) tex.leaf = paintLeafAtlas(); return tex.leaf; }
  function barkTexture() { if (tex.bark === undefined) tex.bark = paintBark(); return tex.bark; }

  /* ======================================================================
     GEOMETRY HELPERS
  ====================================================================== */
  // a shape's box, and the ball about its middle, in one look at its corners (three's own make a vector's worth of numbers a corner)
  function bounds(g) {
    const p = g.attributes.position.array, N = p.length; let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity, q = 0;
    for (let i = 0; i < N; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z; }
    const X = (a + d) / 2, Y = (b + e) / 2, Z = (c + f) / 2; for (let i = 0; i < N; i += 3) { const x = p[i] - X, y = p[i + 1] - Y, z = p[i + 2] - Z, l = x * x + y * y + z * z; if (l > q) q = l; }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, Y, Z), Math.sqrt(q));
  }
  /* A baked underside-to-crown ramp gives a mass depth even when thousands of instances share one material (a vertex colour is multiplied
     by the instance's). What is there already is kept under it: the leaf cards come with their own hue and the shade they lie in. */
  function shadeByHeight(g, floor, power) {
    bounds(g);
    const p = g.attributes.position.array, c = g.attributes.color.array, y0 = g.boundingBox.min.y, dy = Math.max(0.001, g.boundingBox.max.y - y0);
    for (let i = 0; i < p.length; i += 3) { const v = floor + (1 - floor) * Math.pow(Math.min(1, (p[i + 1] - y0) / dy), power); c[i] *= v; c[i + 1] *= v; c[i + 2] *= v; }
    return g;
  }

  /* ======================================================================
     A TREE IS GROWN, NOT PUT TOGETHER.

     The way of ez-tree (https://github.com/dgreenheck/ez-tree, MIT License,
     Copyright (c) 2024 Daniel Greenheck), rewritten for these budgets: a
     branch is a chain of sections. Each section's heading wanders, more the
     thinner it gets, and is turned to the light, less the thicker it is; it
     tapers; what forks off it leaves at an even share of its length, a golden
     turn from the one before, and has a share of its parent's girth there.

     ONE SKELETON, every form of it: the near wood is all its branches, the
     mid wood the same stem and limbs with fewer rings and sides, and the
     crown's clumps of leaves sit on the very tips (boughCards). It is numbers
     in one array: four a node (x, y, z, girth).

     CONTRACTS: the stem's radius at y 0 is exactly rBase (the colliders are
     typed as 0.82 / 0.76 m), its top is at h, its foot in the middle.
  ====================================================================== */
  const grown = Object.create(null), _q = new Float64Array(7);
  // one branch; collar: how far it is inside its parent, where it is half as thick again
  function shoot(S, rnd, level, x, y, z, dx, dy, dz, len, r0, r1, n, gnarl, lift, collar) {
    const b = { at: S.n, n: n + 1, level: level, len: len, dx: 0, dy: 0, dz: 0 }, p = S.p; let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    for (let i = 0; i <= n; i++) {
      const r = r0 + (r1 - r0) * (collar ? Math.max(0, i - 1) / (n - 1) : i / n), o = S.n++ * 4;
      p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = collar && !i ? r * 1.5 : r; if (i === n) break;
      const step = collar ? (i ? (len - collar) / (n - 1) : collar) : len / n; x += dx * step; y += dy * step; z += dz * step;
      if (collar && !i) continue;
      const thin = Math.min(2.2, r0 / r), g = gnarl * Math.sqrt(thin);
      dx += (rnd() - 0.5) * 2 * g; dz += (rnd() - 0.5) * 2 * g; dy += (rnd() - 0.5) * g + lift * thin; l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    }
    b.dx = dx; b.dy = dy; b.dz = dz; S.b.push(b); return b;
  }
  // where a branch is at t of its nodes: x, y, z, girth, and its heading there, into _q
  function along(S, b, t) {
    const f = Math.min(b.n - 1.001, Math.max(0, t * (b.n - 1))), i = f | 0, u = f - i, o = (b.at + i) * 4, p = S.p;
    for (let k = 0; k < 4; k++) _q[k] = p[o + k] + (p[o + 4 + k] - p[o + k]) * u;
    const x = p[o + 4] - p[o], y = p[o + 5] - p[o + 1], z = p[o + 6] - p[o + 2], l = Math.hypot(x, y, z) || 1; _q[4] = x / l; _q[5] = y / l; _q[6] = z / l;
  }
  const tip = function (S, b, w) { const o = (b.at + b.n - 1) * 4; S.tips.push(S.p[o], S.p[o + 1], S.p[o + 2], b.dx, b.dy, b.dz, w); };
  /* o: { seed, h, rBase, rMid, rTop, flare (metres up), rings: [y ...], sway, limbs, lo, hi: where they leave the stem, wide, steep: the
     lowest's and the highest's angle from upright, len, share of the girth, gnarl, lift, kick: how far the stem leans from a limb it has thrown, roots, rootReach, slim } */
  function grow(o) {
    if (grown[o.seed]) return grown[o.seed];
    const rnd = vrng(o.seed), N = o.limbs, H = o.h, S = { p: new Float32Array(4 * (o.rings.length + N * 10 + 6 + (o.roots || 0) * 3)), n: 0, b: [], tips: [] };
    const Y = new Float64Array(N), A = new Float64Array(N), share = o.share || 0.56; let turn = rnd() * Math.PI * 2;
    for (let i = 0; i < N; i++) { Y[i] = o.lo + (o.hi - o.lo) * (i + 0.5 + (rnd() - 0.5) * 0.7) / N; A[i] = turn += GOLDEN + (rnd() - 0.5) * 0.5; }
    // the stem: thick up to its first limb, thinner past each, and leaning away from every one it has thrown
    const sa = rnd() * Math.PI * 2, sway = o.sway || 0, kick = o.kick || 0.07;
    const girth = function (y) {
      let r; y = Math.max(0, y);
      if (N) { r = o.rMid * (1 - (o.slim || 0.20) * Math.min(1, y / o.lo)); for (let i = 0; i < N; i++) if (y > Y[i]) r *= Math.sqrt(1 - share * share * 0.62); const u = Math.max(0, (y - o.hi) / (H - o.hi)); r += (o.rTop - r) * u; }
      else r = o.rTop + (o.rMid - o.rTop) * Math.pow(1 - y / H, 0.95);
      return r + (o.rBase - o.rMid) * Math.exp(-y / (o.flare || 0.9));
    };
    const stem = { at: 0, n: o.rings.length, level: 0, len: H, dx: 0, dy: 1, dz: 0 }; S.b.push(stem);
    for (const y of o.rings) {
      const off = sway * Math.sin(Math.max(0, y) / H * Math.PI * 0.9), q = S.n++ * 4; let x = Math.cos(sa) * off, z = Math.sin(sa) * off;
      for (let i = 0; i < N; i++) if (y > Y[i]) { x -= Math.cos(A[i]) * (y - Y[i]) * kick; z -= Math.sin(A[i]) * (y - Y[i]) * kick; }
      S.p[q] = x; S.p[q + 1] = y; S.p[q + 2] = z; S.p[q + 3] = y === 0 ? o.rBase : girth(y);
    }
    const onStem = function (y) { let i = 0; while (i < o.rings.length - 2 && o.rings[i + 1] < y) i++; along(S, stem, (i + (y - o.rings[i]) / (o.rings[i + 1] - o.rings[i])) / (o.rings.length - 1)); };
    for (let i = 0; i < N; i++) {
      const t = (Y[i] - o.lo) / (o.hi - o.lo), a = o.wide + (o.steep - o.wide) * t + (rnd() - 0.5) * 0.22, len = o.len * (1 - 0.38 * t) * (0.86 + rnd() * 0.28); onStem(Y[i]);
      const r = _q[3] * share, L = shoot(S, rnd, 1, _q[0], _q[1], _q[2], Math.cos(A[i]) * Math.sin(a), Math.cos(a), Math.sin(A[i]) * Math.sin(a), len, r, r * 0.38, 3, o.gnarl, o.lift, _q[3] * 1.2);
      tip(S, L, 1);
      for (let j = 0, s = rnd() < 0.5 ? 1 : -1; j < 2; j++, s = -s) {
        along(S, L, 0.50 + 0.24 * j + 0.08 * rnd()); const w = s * (0.65 + rnd() * 0.40), c = Math.cos(w), d = Math.sin(w), R = _q[3] * 0.72;
        tip(S, shoot(S, rnd, 2, _q[0], _q[1], _q[2], _q[4] * c - _q[6] * d, _q[5] * (0.55 + 0.5 * rnd()), _q[4] * d + _q[6] * c, len * (0.56 - 0.14 * j) * (0.85 + 0.3 * rnd()), R, R * 0.28, 2, o.gnarl * 1.3, o.lift, 0), 0.82);
      }
    }
    if (N) {
      // the leader forks too
      const a0 = rnd() * Math.PI * 2;
      for (let j = 0; j < 2; j++) { onStem(o.hi + (H - o.hi) * (0.25 + 0.30 * j)); const a = a0 + j * 2.6, R = _q[3] * 0.62; tip(S, shoot(S, rnd, 2, _q[0], _q[1], _q[2], Math.cos(a) * 0.75, 0.66, Math.sin(a) * 0.75, Math.min(o.len * 0.5, (H - _q[1]) * 1.1), R, R * 0.28, 2, o.gnarl, o.lift * 0.5, 0), 0.85); }
      tip(S, stem, 1.35);
    }
    // the roots run out of the flare, over a knee, into the ground
    for (let i = 0; i < (o.roots || 0); i++) {
      const a = (i + 0.3 * (rnd() - 0.5)) / o.roots * Math.PI * 2 + sa, R = o.rootReach * (0.8 + rnd() * 0.4), c = Math.cos(a), s = Math.sin(a), k = o.rBase, up = k * (1.1 + 0.5 * rnd());
      S.b.push({ at: S.n, n: 3, level: -1, len: R, dx: c, dy: 0, dz: s }); S.p.set([c * k * 0.25, up, s * k * 0.25, k * 0.42, c * (k * 0.80 + R * 0.14), up * 0.30, s * (k * 0.80 + R * 0.14), k * 0.34, c * R, -0.14, s * R, 0.07], S.n * 4); S.n += 3;
    }
    return (grown[o.seed] = S);
  }

  /* THE SKIN. Every strand is one tube, its ring carried along without a twist, the bark running up it; all of them go straight into the
     one mesh they are, counted first. strand: { S, b, pick: which of its nodes, sides, around: bark periods about it, metres to one
     along it, shade, foot: another girth for its first node }. tone(y): the light at a height. o.even: no slope in its light (a unit high stem that its planter stretches) */
  const _pick = [];
  function timber(strands, tone, o) {
    let nv = 0, ni = 0;
    for (const s of strands) { const n = s.pick ? s.pick.length : s.b.n; nv += n * (s.sides + 1); ni += (n - 1) * s.sides * 6; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = tone ? new Float32Array(nv * 3) : null, idx = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
    let v = 0, w = 0;
    for (const s of strands) {
      const p = s.S.p, row = s.sides + 1, N = s.pick ? s.pick.length : s.b.n; for (let i = 0; i < N; i++) _pick[i] = (s.b.at + (s.pick ? s.pick[i] : i)) * 4;
      let nx = 0, ny = 0, nz = 0, run = 0;
      for (let i = 0; i < N; i++) {
        const q = _pick[i], a = _pick[Math.max(0, i - 1)], b = _pick[Math.min(N - 1, i + 1)]; let tx = 0, ty = 0, tz = 0, l, slope = 0;
        if (b !== q) { const x = p[b] - p[q], y = p[b + 1] - p[q + 1], z = p[b + 2] - p[q + 2]; l = Math.hypot(x, y, z) || 1; tx += x / l; ty += y / l; tz += z / l; }
        if (a !== q) { const x = p[q] - p[a], y = p[q + 1] - p[a + 1], z = p[q + 2] - p[a + 2]; l = Math.hypot(x, y, z) || 1; tx += x / l; ty += y / l; tz += z / l; run += l; }
        l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        if (!i) { if (Math.abs(ty) < 0.9) { nx = -tz; ny = 0; nz = tx; } else { nx = 0; ny = tz; nz = -ty; } } else { const d = nx * tx + ny * ty + nz * tz; nx -= tx * d; ny -= ty * d; nz -= tz * d; }
        l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (!(o && o.even)) slope = Math.max(-1.2, Math.min(1.2, (p[a + 3] - p[b + 3]) / (Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]) || 1)));
        const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, r = !i && s.foot || p[q + 3], k = 1 / Math.sqrt(1 + slope * slope);
        for (let j = 0; j < row; j++, v++) {
          const t = j / s.sides * Math.PI * 2, c = Math.cos(t), d = Math.sin(t), x = nx * c + bx * d, y = ny * c + by * d, z = nz * c + bz * d, e = v * 3;
          pos[e] = p[q] + x * r; pos[e + 1] = p[q + 1] + y * r; pos[e + 2] = p[q + 2] + z * r;
          nrm[e] = (x + tx * slope) * k; nrm[e + 1] = (y + ty * slope) * k; nrm[e + 2] = (z + tz * slope) * k;
          uv[v * 2] = j / s.sides * s.around; uv[v * 2 + 1] = run / s.metres;
          if (col) { const f = tone(pos[e + 1]) * (s.shade || 1); col[e] = f; col[e + 1] = f * 0.99; col[e + 2] = f * 0.975; }
          if (i < N - 1 && j < s.sides) { idx[w++] = v; idx[w++] = v + 1; idx[w++] = v + row; idx[w++] = v + 1; idx[w++] = v + row + 1; idx[w++] = v + row; }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    bounds(g); return g;
  }

  /* THE WOODS' OWN. Limbs go up into the crown they carry: a bare one under the leaves is a dead one. The landscape bole is drawn at
     0.72 of its height (continent.js), its roots stay inside the 0.82 m seating samples. A spruce's boughs ARE its foliage
     (spireCards): its bole is a taper with roots and nothing else, and runs to 28 m because every planter stretches the spire's tip
     well above the wood's own 20. */
  const WOODS = {
    "mature-wood": { seed: 0x3a7e, h: 20, rBase: 0.82, rMid: 0.60, rTop: 0.07, rings: [0, 0.5, 1.5, 5.5, 10, 13, 16, 20], far: [0, 2, 3, 4, 6, 7], sway: 0.5, sides: 10, roots: 5, rootReach: 2.5, dim: [12, 16, 0.66],
      limbs: 6, lo: 9.8, hi: 15.8, wide: 0.76, steep: 0.52, len: 7.3, gnarl: 0.17, lift: 0.10, pow: 0.8 },
    "landscape-wood": { seed: 0x51d3, h: 20, rBase: 0.76, rMid: 0.52, rTop: 0.06, rings: [0, 0.5, 1.5, 5, 8.5, 12, 15.5, 20], far: [0, 2, 4, 5, 6, 7], sway: 0.4, sides: 8, roots: 4, rootReach: 0.95, dim: [9, 13, 0.66],
      limbs: 5, lo: 7.8, hi: 13.6, wide: 0.84, steep: 0.55, len: 8.4, gnarl: 0.17, lift: 0.15, pow: 0.82 },
    "conifer-wood": { seed: 0x7c19, h: 28, rBase: 0.76, rMid: 0.50, rTop: 0.04, rings: [0, 1.4, 13, 28], far: [0, 3], foot: 0.50, sway: 0.12, sides: 6, limbs: 0, roots: 3, rootReach: 0.80, dim: [3.5, 8, 0.40], pow: 0.85 },
  };
  const LIMB_FAR = [0, 2, 3], ROOT_FAR = [0, 2];
  function wood(kind, mid) {
    const o = WOODS[kind], S = grow(o), L = [], floor = 0.52;
    // the forks are the near form's, and the quality slider's upper half
    const fine = !mid && (CBZ.qScale ? CBZ.qScale(0, 1) : 1) >= 0.5;
    for (const b of S.b) {
      if (!b.level) L.push({ S: S, b: b, pick: mid ? o.far : null, foot: mid && o.foot, sides: mid ? (o.limbs ? o.sides - 2 : 5) : o.sides, around: 3, metres: 3.2 });
      else if (b.level === 1) L.push({ S: S, b: b, pick: mid ? LIMB_FAR : null, sides: mid ? 3 : 5, around: 1, metres: 2.6, shade: 0.88 });
      else if (b.level === 2 ? fine : !mid) L.push({ S: S, b: b, pick: b.level < 0 && !(fine && o.limbs) ? ROOT_FAR : null, sides: 3, around: 1, metres: 2.2, shade: b.level < 0 ? 1 : 0.74 });
    }
    const g = timber(L, function (y) { const d = o.dim; return (floor + (1 - floor) * Math.pow(Math.max(0, Math.min(1, y / o.h)), o.pow)) * (1 - (1 - d[2]) * Math.max(0, Math.min(1, (y - d[0]) / (d[1] - d[0])))); });      // (dim: in the shade of its own crown)
    g.name = "cbz-" + kind.replace("-", "-tree-") + (mid ? "-mid" : "");
    g.userData.vegetationArchetype = kind;
    return g;
  }

  /* A TREE SOMEBODY PLANTED: raised in a nursery with one straight clean stem, forking at head height into limbs that go up into
     the crown. Drawn whole, in metres. Five thousand stand in one of the big cities: 102 triangles each, 66 on a phone. */
  function plantedStem(o) {
    return grow({ seed: o.seed, h: o.top, rBase: o.r * 1.40, rMid: o.r, rTop: o.r * 0.16, flare: 0.16, slim: 0.28, rings: [-0.06, 0.30, o.fork, o.top], sway: 0.05, limbs: o.limbs, lo: o.fork * 0.97, hi: o.fork + (o.top - o.fork) * 0.42, wide: 0.66, steep: 0.44, len: (o.top - o.fork) * 0.92, share: 0.62, gnarl: 0.13, lift: 0.07 });
  }
  function plantedWood(o) {
    const S = plantedStem(o), small = !!CBZ.isMobileDevice, f = o.fork, L = [{ S: S, b: S.b[0], sides: small ? 5 : 7, around: 1, metres: 0.9 }]; let n = small ? 3 : 9;
    for (const b of S.b) if (b.level === 1 && n-- > 0) L.push({ S: S, b: b, pick: LIMB_FAR, sides: 3, around: 1, metres: 0.9 });
    return timber(L, function (y) { return (0.72 + 0.28 * Math.min(1, Math.max(0, y) / 0.7)) * (1 - (o.dim || 0.38) * Math.max(0, Math.min(1, (y - f) / 1.2))); });
  }
  /* THE TREES A TOWN PLANTS, one record a kind for every street, yard and park: where the crown is seated, how wide and how high it
     is, its stem, and the greens it comes in. planted(kind) => { seat, r, h, bole, wood, crown, hex: [..], bark, grown } */
  const STEM = { seed: 0x9a17, r: 0.10, fork: 2.3, top: 4.5, limbs: 5 };
  const PLANTED = {
    street: { seat: 2.15, r: 1.62, h: 3.5, bole: 0.10, crown: { n: 6, cards: 10, floor: 0.50, pow: 0.7, seed: 3 }, stem: STEM },
    big: { seat: 2.9, r: 2.7, h: 5.2, bole: 0.135, grown: 1.35, crown: { n: 8, cards: 11, floor: 0.48, pow: 0.68, seed: 11 }, stem: STEM },
    fir: { seat: 1.0, r: 1.35, h: 5.4, bole: 0.11, crown: { spire: true, floor: 0.55, pow: 0.7, seed: 5 }, stem: { seed: 0x9a18, r: 0.11, fork: 1.1, top: 6.2, limbs: 0, dim: 0.6 } },
  }, LEAF = [0x6f8a4e, 0x7f975a], NEEDLE = [0x5c6a50, 0x687459], BARK = 0x85796b, PUT = Object.create(null);
  function planted(kind) {
    if (PUT[kind]) return PUT[kind]; const d = PLANTED[kind] || PLANTED.street, k = d.grown || 1;
    // (a grown one is the street's own stem, so many times as large: who draws both kinds draws one stem)
    const wood = d.grown ? planted("street").wood.clone().scale(k, k, k) : plantedWood(d.stem);
    wood.name = "cbz-planted-stem"; wood.userData.vegetationArchetype = "planted-wood";
    const on = d.crown.spire ? null : { S: plantedStem(d.stem), kx: k, ky: k, y: -d.seat };
    return (PUT[kind] = { grown: k, seat: d.seat, r: d.r, h: d.h, bole: d.bole, conifer: !!d.crown.spire, bark: BARK, hex: d.crown.spire ? NEEDLE : LEAF, wood: wood, crown: customCrown(Object.assign({ r: d.r, h: d.h, on: on }, d.crown)) });
  }

  /* ======================================================================
     THE LEAF CARD SET — one non-indexed buffer of quads, each written in
     both windings, with authored lighting normals and atlas uvs. It writes
     into arrays of the size it is told (n cards), and grows if it must.
  ====================================================================== */
  const ATLAS_INSET = 0.012, FACES = [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], CARD = FACES.length;      // front, and back: same normal, same uv
  const _P = new Float64Array(12), _N = new Float64Array(12), _T = new Float64Array(8), _D = new Float64Array(4), WHITE = [1, 1, 1];
  function CardSet(n) { this.cards = 0; this.room = n || 64; this.pos = new Float32Array(this.room * CARD * 3); this.nrm = new Float32Array(this.pos.length); this.col = new Float32Array(this.pos.length); this.uv = new Float32Array(this.room * CARD * 2); }
  CardSet.prototype.write = function (occ, tint) {
    if (this.cards === this.room) { this.room *= 2; for (const k of ["pos", "nrm", "col", "uv"]) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; } }
    let o = this.cards * CARD * 3, t = this.cards * CARD * 2;
    for (let k = 0; k < CARD; k++, o += 3, t += 2) {
      const i = FACES[k], j = i * 3, s = occ * _D[i];
      for (let c = 0; c < 3; c++) { this.pos[o + c] = _P[j + c]; this.nrm[o + c] = _N[j + c]; this.col[o + c] = s * tint[c]; }
      this.uv[t] = _T[i * 2]; this.uv[t + 1] = _T[i * 2 + 1];
    }
    this.cards++;
  };
  // light: {x,y,z,rx,ry,up} crown-centred, or {axis:true,rx,up}; with an
  // optional CLUMP {cx,cy,cz,cr,cw}: the normal then blends the crown's
  // sphere with the clump's own, so each clump is lit on top and shaded
  // underneath — the cauliflower read of a real canopy instead of one ball.
  // light.deep: and the corners toward its underside and its heart lie in its
  // own shade, by so much (an axis: toward the stem).
  CardSet.prototype.add = function (c, ax, ay, w, h, tile, flip, light, occ, tint) {
    const tu = (tile & 1) * 0.5, tv = tile < 2 ? 0.5 : 0, deep = light.deep || 0;
    for (let k = 0; k < 4; k++) {
      const sx = (k === 1 || k === 2 ? 1 : -1) * w * 0.5, sy = (k >= 2 ? 1 : -1) * h * 0.5;
      const x = c.x + ax.x * sx + ay.x * sy, y = c.y + ax.y * sx + ay.y * sy, z = c.z + ax.z * sx + ay.z * sy;
      let nx, ny, nz, s = 1;
      if (light.axis) { nx = x / light.rx; ny = light.up; nz = z / light.rx; if (deep) s = Math.min(1, 1 - deep + deep * Math.hypot(x, z) / light.at); }
      else { nx = (x - light.x) / light.rx; ny = (y - light.y) / light.ry + light.up; nz = (z - light.z) / light.rx; }
      if (light.cr) {
        const cw = light.cw, ex = x - light.cx, ey = y - light.cy, ez = z - light.cz, cl = Math.hypot(ex, ey, ez) || 1, ol = Math.hypot(nx, ny, nz) || 1;
        if (deep) s = 1 - deep * Math.max(0, Math.min(1, 0.55 - 0.5 * (ey + 0.6 * (ex * nx + ez * nz) / ol) / light.cr));
        nx = nx / ol * (1 - cw) + ex / cl * cw;
        ny = ny / ol * (1 - cw) + ey / cl * cw + light.up * 0.4;
        nz = nz / ol * (1 - cw) + ez / cl * cw;
      }
      const nl = Math.hypot(nx, ny, nz) || 1, j = k * 3;
      _P[j] = x; _P[j + 1] = y; _P[j + 2] = z; _N[j] = nx / nl; _N[j + 1] = ny / nl; _N[j + 2] = nz / nl; _D[k] = s;
      let u = (k === 1 || k === 2) ? 1 : 0; if (flip) u = 1 - u;
      _T[k * 2] = tu + ATLAS_INSET + u * (0.5 - 2 * ATLAS_INSET); _T[k * 2 + 1] = tv + ATLAS_INSET + (k >= 2 ? 1 : 0) * (0.5 - 2 * ATLAS_INSET);
    }
    this.write(occ, tint || WHITE);
  };
  // four corners in one plain colour, no leaf on them; n a light for all four, or one each
  CardSet.prototype.plain = function (P, N, occ, tint) {
    for (let i = 0; i < 4; i++) { const p = P[i], n = N.isVector3 ? N : N[i], j = i * 3; _P[j] = p.x; _P[j + 1] = p.y; _P[j + 2] = p.z; _N[j] = n.x; _N[j + 1] = n.y; _N[j + 2] = n.z; _D[i] = 1; _T[i * 2] = _T[i * 2 + 1] = 0.5; }
    this.write(occ, tint);
  };
  CardSet.prototype.geometry = function () {
    const g = new THREE.BufferGeometry(), n = this.cards * CARD, whole = this.cards === this.room, cut = function (a, z) { return new THREE.BufferAttribute(whole ? a : a.slice(0, n * z), z); };
    g.setAttribute("position", cut(this.pos, 3)); g.setAttribute("normal", cut(this.nrm, 3)); g.setAttribute("uv", cut(this.uv, 2)); g.setAttribute("color", cut(this.col, 3));
    g.userData.leafCards = this.cards;
    return g;
  };

  // an orthonormal (ax, ay) pair for a card whose plane normal is n
  function frame(n, roll) {
    const helper = Math.abs(n.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
    const ax = new THREE.Vector3().crossVectors(helper, n).normalize();
    const ay = new THREE.Vector3().crossVectors(n, ax).normalize();
    if (roll) { ax.applyAxisAngle(n, roll); ay.applyAxisAngle(n, roll); }
    return { ax: ax, ay: ay };
  }
  function randomUnit(rnd) {
    const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - z * z));
    return new THREE.Vector3(Math.cos(a) * r, z, Math.sin(a) * r);
  }

  /* ======================================================================
     NO TWO TREES ARE THE SAME MESH — the variant set.

     One geometry per archetype would make every stand a crop: the eye finds
     the repeat long before it can name it. This renderer draws vegetation as
     InstancedMesh, so the affordable form is a small VARIANT SET: K
     structurally different crowns per archetype, dealt out by a POSITION
     hash, so a stand is a mix and a consumer pays K draw calls instead of
     one. K is quality-scaled and is 1 at tier 0.

     THE GRAMMAR. A crown is a core lobe over the trunk axis plus arms placed
     on a golden-angle spiral, their reach set by a CROWN ENVELOPE (the
     radius profile of the species as a function of height) and skewed by a
     per-variant LIGHT-COMPETITION bias so one flank carries the long arms,
     exactly as a tree that grew beside a gap does. Each lobe is then FILLED
     WITH LEAF CARDS rather than drawn as a polyhedron.

     TWO INVARIANTS, both load-bearing, both enforced by normalise():
       1. EVERY VARIANT SHARES THE ARCHETYPE'S BOUNDING BOX. Consumers scale
          a crown by (folR, folH, folR) and seat it at folY; the tree
          CONNECTION LAW (world/treeaudit.js) then proves the canopy AABB
          overlaps the trunk's.
       2. EVERY VARIANT COVERS ITS OWN AXIS. The core lobe is centred on
          (0, ·, 0), far wider than any bole this kit publishes.

     TRUNKS ARE DELIBERATELY NOT VARIED: `mature-wood` / `landscape-wood`
     size the BIOME_SOLID_TRUNKS collider from the geometry's own base radius
     (CBZ.treeGeoBounds).
  ====================================================================== */
  const VARIABLE = {
    // (on: the wood it grows on, and how its planters set the two together: crown = wood x k + y)
    "mature-crown":    { r: 9.3,  h: 12.8, n: 5, cards: 12, on: "mature-wood", kx: 1, ky: 1.04, y: -13.5, floor: 0.46, pow: 0.62, salt: 0x1a3 },
    "landscape-crown": { r: 8.1,  h: 11.4, n: 4, cards: 11, full: 0.908, on: "landscape-wood", kx: 0.78, ky: 0.75, y: -7.0, floor: 0.46, pow: 0.64, salt: 0x1a7 },
    subcanopy:         { r: 4.8,  h: 5.9,  n: 4, cards: 9, full: 0.75, tree: true, sink: 0.10, floor: 0.44, pow: 0.68, salt: 0x1ab },
    "canopy-patch":    { r: 7.8,  h: 5.6,  n: 4, cards: 9,  shape: "flat",      floor: 0.36, pow: 0.58, salt: 0x1af },
    thicket:           { r: 4.0,  h: 4.3,  n: 5, cards: 8,  shape: "dome", even: true, floor: 0.34, pow: 0.75, salt: 0x1b3, sink: 0.3 },
    krummholz:         { r: 2.15, h: 1.24, n: 4, cards: 6,  shape: "flat", even: true, floor: 0.36, pow: 0.80, salt: 0x1b7, sink: 0.24 },
    "conifer-spire":   { spire: true, r: 3.15, h: 23, floor: 0.52, pow: 0.7, salt: 0x1bb },
  };

  // CROWN ENVELOPE — radius as a fraction of the crown's widest, at height
  // fraction t (0 = crown base, 1 = crown top).
  function envelope(shape, t) {
    if (t < 0) t = 0; else if (t > 1) t = 1;
    switch (shape) {
      case "cone":      return 0.20 + 0.80 * Math.pow(1 - t, 0.9);
      case "ellipsoid": return Math.max(0.30, Math.sin(Math.PI * (0.10 + 0.86 * t)));
      case "column":    return 0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.15));
      case "flat":      return Math.max(0.34, Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.6))));
      case "irregular": return 0.34 + 0.66 * Math.abs(Math.sin(t * 9.7 + 1.3)) * (1 - t * 0.4);
      default:          return Math.max(0.32, Math.sqrt(Math.max(0, 1 - t * t * 0.92)));  // dome
    }
  }

  function cardDensity() {
    // tier 0 draws half the cards; the far-mip body keeps the crown solid
    const d = CBZ.qScale ? CBZ.qScale(0.5, 1) : 1;
    return d > 0 ? d : 1;
  }

  // The lobe layout: where the mass is. Returns [{x,y,z,rx,ry,rz}].
  function lobeLayout(spec, rnd) {
    const R = spec.r, H = spec.h;
    let n = spec.n + (rnd() < 0.42 ? 1 : 0) - (rnd() < 0.28 ? 1 : 0);
    if (n < 2) n = 2;
    const bias = rnd() * Math.PI * 2;
    const asym = 0.16 + rnd() * 0.30;
    const lobes = [];
    // (what stands in the open, or is clipped, is full on every side)
    if (spec.even) {
      lobes.push({ x: 0, y: H * 0.44, z: 0, rx: R * 0.66, ry: H * 0.40, rz: R * 0.66 }); let a = rnd() * Math.PI * 2;
      for (let i = 1; i < n; i++) { a += GOLDEN + (rnd() - 0.5) * 0.3; const t = 0.24 + (i - 1) / Math.max(1, n - 2) * 0.52, e = envelope(spec.shape, t), lr = R * e * (0.54 + rnd() * 0.10), off = R * e * (0.40 + rnd() * 0.08); lobes.push({ x: Math.cos(a) * off, y: H * t, z: Math.sin(a) * off, rx: lr, ry: H * (0.24 + rnd() * 0.05), rz: lr }); }
      return lobes;
    }
    const coreT = 0.30 + rnd() * 0.14;
    const coreR = R * envelope(spec.shape, coreT) * (0.62 + rnd() * 0.12);
    lobes.push({ x: 0, y: H * coreT, z: 0, rx: coreR, ry: H * (0.30 + rnd() * 0.12), rz: coreR * (0.90 + rnd() * 0.18) });
    let az = rnd() * Math.PI * 2;
    for (let i = 1; i < n; i++) {
      az += GOLDEN + (rnd() - 0.5) * 0.9;
      const t = Math.min(0.94, Math.max(0.10, 0.20 + (i / n) * 0.66 + (rnd() - 0.5) * 0.14));
      const env = envelope(spec.shape, t);
      const k = 1 + asym * Math.cos(az - bias);
      const lr = R * env * (0.40 + rnd() * 0.18) * k;
      const off = Math.max(0, R * env * k - lr * 0.60);
      lobes.push({
        x: Math.cos(az) * off, y: H * t + (rnd() - 0.5) * H * 0.07, z: Math.sin(az) * off,
        rx: lr, ry: H * (0.22 + rnd() * 0.14), rz: lr * (0.84 + rnd() * 0.30),
      });
    }
    return lobes;
  }

  // each spray its own hue: outer, upper ones sun-warm and yellower, inner, lower ones cool, every one a little off its neighbour
  const _tint = [1, 1, 1];
  function tintFor(rnd, H, y, depth) {
    const hi = Math.max(0, Math.min(1, (y - H * 0.2) / (H * 0.8))), sun = Math.max(0, depth) * (0.4 + 0.6 * hi), j = (rnd() - 0.5) * 0.14, jg = (rnd() - 0.5) * 0.06;
    _tint[0] = (0.90 + 0.20 * sun) * (1 + j); _tint[1] = (0.97 + 0.07 * sun) * (1 + jg); _tint[2] = (1.06 - 0.22 * sun) * (1 - j * 0.6);
    return _tint;
  }
  // how many sprays a crown of n limbs is: the budget, whatever shape it takes
  function sprays(spec) {
    const d = cardDensity(), n = spec.n * (Math.max(2, Math.round((spec.cards / 2.5) * (0.6 + 0.4 * d))) * (d < 0.75 ? 3 : 4) + (d < 0.75 ? 1 : 3));
    return Math.round(n * (spec.full || 1));
  }

  /* THE CROWN OF A TREE — a clump of sprays on the tip of every limb and bough of the very skeleton its wood is drawn from, so leaves are
     where a limb leads and sky is where none does. Each clump is a small dome, its sprays laid outward from the twig, lit on top and in
     its own shade beneath; some limbs are in full leaf and some are poor, another lot in each variant. A few dark sprays round the
     forks: nobody looks through the middle. on: { S, kx, ky, y } a point of the wood in the crown's own measure. */
  const _c = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3();
  function boughCards(set, spec, rnd, on) {
    const R = spec.r, H = spec.h, total = sprays(spec), dark = Math.round(total * 0.10); let T = on.S.tips, n = T.length / 7;
    if (total / n < 3.2) { T = T.filter(function (v, i) { return T[i - i % 7 + 6] >= 1; }); n = T.length / 7; }      // (few sprays: the limbs' own tips alone)
    const dome = 0.72 * Math.min(1, 1.25 * R / H), W = new Float32Array(n), cy0 = H * 0.5, ry0 = H * 0.55, tile = rnd() < 0.5 ? 0 : 1;
    let all = 0, lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { all += W[i] = T[i * 7 + 6] * (0.72 + 0.56 * rnd()); lo = Math.min(lo, T[i * 7 + 1]); hi = Math.max(hi, T[i * 7 + 1]); }
    const placed = [], light = { x: 0, y: cy0, z: 0, rx: R, ry: ry0, up: 0.26, cx: 0, cy: 0, cz: 0, cr: 1, cw: 0.58, deep: 0.48 };
    let due = 0, laid = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 7, cr = Math.min(R * 0.50, H * 0.38, R * 0.345 * Math.pow(20 / n, 0.35) * W[i]), c = _c.set(T[o] * on.kx + T[o + 3] * cr * 0.5, T[o + 1] * on.ky + on.y + T[o + 4] * cr * 0.5, T[o + 2] * on.kx + T[o + 5] * cr * 0.5);
      // (the young shoots over the forks stand highest and the long low limbs hang: a dome. It stays in the crown's box, and hangs together with one that is there)
      const q = Math.hypot(c.x, c.z), far = R - cr * 1.12, e0 = cr * 1.12, e1 = H - cr * 1.12; if (q > far) { c.x *= far / q; c.z *= far / q; }
      c.y = e0 + (e1 - e0) * Math.max(0, Math.min(1, (1.14 - dome) * (T[o + 1] - lo) / (hi - lo) + (T[o + 4] ? dome * (1 - Math.pow(Math.min(1, q / far), 1.6)) - 0.10 : 0)));
      let best = null, gap = 0; for (const e of placed) { const g = Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z) - 0.78 * (cr + e.r); if (!best || g < gap) { best = e; gap = g; } }
      if (best && gap > 0) { const k = gap / (gap + 0.78 * (cr + best.r)); c.x += (best.x - c.x) * k; c.y += (best.y - c.y) * k; c.z += (best.z - c.z) * k; }
      placed.push({ x: c.x, y: c.y, z: c.z, r: cr }); const cx = c.x, cy = c.y, cz = c.z;
      light.cx = cx; light.cy = cy - cr * 0.20; light.cz = cz; light.cr = cr; const depth = Math.min(1, Math.hypot(cx / R, (cy - cy0) / ry0, cz / R) + 0.25);
      due += (total - dark) * W[i] / all; const m = Math.round(due) - laid; laid += m; let az = rnd() * 6.283;
      for (let k = 0; k < m; k++) {
        az += GOLDEN + (rnd() - 0.5) * 0.5; const e = 1 - 1.30 * (k + 0.5) / m, s = Math.sqrt(Math.max(0, 1 - e * e)), d = _d.set(Math.cos(az) * s, e, Math.sin(az) * s);
        // it faces out and is turned a little any way; its stem comes from the twig
        const nn = _m.set(d.x + (rnd() - 0.5) * 1.5, d.y + (rnd() - 0.5) * 1.1, d.z + (rnd() - 0.5) * 1.5).normalize();
        _ay.set(d.x + T[o + 3] * 0.5 + (rnd() - 0.5), d.y + 0.25 + (rnd() - 0.5), d.z + T[o + 5] * 0.5 + (rnd() - 0.5)).addScaledVector(nn, -_ay.dot(nn)); if (_ay.lengthSq() < 1e-4) _ay.set(nn.y, -nn.x, 0); _ay.normalize(); _ax.crossVectors(_ay, nn).normalize();
        const size = cr * (1.48 + 0.55 * rnd()); _c.set(cx + d.x * cr * 0.46, cy + d.y * cr * 0.36, cz + d.z * cr * 0.46);
        set.add(_c, _ax, _ay, size, size * (0.90 + 0.22 * rnd()), (tile + (rnd() < 0.3 ? 1 : 0)) & 1, rnd() < 0.5, light, 0.72 + 0.28 * depth, tintFor(rnd, H, _c.y, depth));
      }
    }
    const inner = { x: 0, y: cy0, z: 0, rx: R, ry: ry0, up: 0.30 };
    for (let k = 0; k < dark; k++) {
      const q = placed[Math.floor(rnd() * n)], f = frame(randomUnit(rnd), rnd() * 6.283), u = 0.35 + 0.3 * rnd(), size = R * (0.52 + 0.20 * rnd()); _c.set(q.x * u, q.y * 0.55 + H * 0.17, q.z * u);
      if (on.S.own && k < 3) { _c.set(0, R * 0.30, 0); f.ax.set(Math.cos(k * 1.05), 0, Math.sin(k * 1.05)); f.ay.copy(UP); }      // (the pole goes in between these)
      set.add(_c, f.ax, f.ay, size, size, tile, rnd() < 0.5, inner, (on.S.own ? 0.68 : 0.55) + rnd() * 0.08, tintFor(rnd, H, _c.y, 0.1));
    }
  }
  // (what has no wood of the kit's under it: a skeleton of its own, as wide and as high as the crown asks, in leaf down its stem too, where
  // its planter's pole goes in)
  const ownBoughs = function (spec, seed) {
    const S = grow(Object.assign({}, WOODS["mature-wood"], { seed: seed, roots: 0, limbs: Math.max(3, Math.min(6, spec.n || 4)) }));
    if (!S.own) { S.own = true; S.tips.push(0, 12, 0, 0, 0, 0, 1.1); }
    return { S: S, kx: spec.r / 8.6, ky: spec.h / 11, y: -spec.h };
  };

  /* WHAT GROWS LOW, OR IS A ROOF OF LEAVES — lobes of CLUMPS of leaf sprays: a few big masses, each made of smaller clumps on its outer
     shell, each a handful of sprays; a few dark ones fill the interior so it never reads hollow. */
  function broadleafCards(set, spec, rnd) {
    const R = spec.r, H = spec.h;
    const lobes = lobeLayout(spec, rnd);
    const dens = cardDensity();
    const nClump = Math.max(2, Math.round((spec.cards / 2.5) * (0.6 + 0.4 * dens)));
    const perClump = dens < 0.75 ? 3 : 4;
    const inner = dens < 0.75 ? 1 : 3;
    const tileBase = rnd() < 0.5 ? 0 : 1;
    const cy0 = H * 0.5, ry0 = H * 0.55;
    // NO CLUMP HANGS BY ITSELF: each is drawn in until it overlaps one already there, a low bush's further than a tree's, which shows some sky
    const placed = [], hold = spec.sink ? 0.55 : spec.even ? 0.66 : 0.80;
    const tie = function (c, r) {
      let best = null, gap = 0;
      for (const q of placed) { const g = Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z) - hold * (r + q.r); if (!best || g < gap) { best = q; gap = g; } }
      if (best && gap > 0) { const k = gap / (gap + hold * (r + best.r)); c.x += (best.x - c.x) * k; c.y += (best.y - c.y) * k; c.z += (best.z - c.z) * k; }
      placed.push({ x: c.x, y: c.y, z: c.z, r: r });
    };
    for (let li = 0; li < lobes.length; li++) {
      const L = lobes[li];
      tie(L, (L.rx + L.ry + L.rz) / 3 * 0.55);
      const LC = new THREE.Vector3(L.x, L.y, L.z);
      const mean = (L.rx + L.ry + L.rz) / 3;
      // clumps on the lobe's shell, biased up and out (the light side)
      for (let ci = 0; ci < nClump; ci++) {
        const d = randomUnit(rnd);
        d.y = d.y * 0.8 + 0.28; d.x += Math.sign(L.x || 1e-3) * 0.15; d.z += Math.sign(L.z || 1e-3) * 0.15; d.normalize();
        const rho = 0.55 + rnd() * 0.32;
        const cc = new THREE.Vector3(L.x + d.x * rho * L.rx, L.y + d.y * rho * L.ry, L.z + d.z * rho * L.rz);
        const cr = mean * (0.46 + rnd() * 0.16); tie(cc, cr);
        const gx = cc.x / R, gy = (cc.y - cy0) / ry0, gz = cc.z / R;
        const depth = Math.min(1, Math.hypot(gx, gy, gz));
        const light = { x: 0, y: cy0, z: 0, rx: R, ry: ry0, up: 0.30, cx: cc.x, cy: cc.y - cr * 0.25, cz: cc.z, cr: cr, cw: 0.5 };
        for (let k = 0; k < perClump; k++) {
          const o = randomUnit(rnd);
          const c = new THREE.Vector3(cc.x + o.x * cr * 0.55, cc.y + o.y * cr * 0.45, cc.z + o.z * cr * 0.55);
          const out = c.clone().sub(LC).normalize();
          const n = randomUnit(rnd).multiplyScalar(0.55).add(out.multiplyScalar(0.45)).normalize();
          const f = frame(n, rnd() * Math.PI * 2);
          const size = cr * (1.9 + rnd() * 0.7);
          const occ = 0.60 + 0.40 * depth;
          set.add(c, f.ax, f.ay, size, size * (0.88 + rnd() * 0.24), (tileBase + (rnd() < 0.3 ? 1 : 0)) & 1, rnd() < 0.5,
            light, occ, tintFor(rnd, H, c.y, depth));
        }
      }
      // the dark interior: big cards near the lobe core so it is never hollow
      const lightIn = { x: 0, y: cy0, z: 0, rx: R, ry: ry0, up: 0.30 };
      for (let k = 0; k < inner; k++) {
        const o = randomUnit(rnd), rho = 0.15 + rnd() * 0.35;
        const c = new THREE.Vector3(L.x + o.x * rho * L.rx, L.y + o.y * rho * L.ry, L.z + o.z * rho * L.rz);
        const f = frame(randomUnit(rnd), rnd() * Math.PI * 2);
        const size = mean * (1.1 + rnd() * 0.4);
        set.add(c, f.ax, f.ay, size, size, tileBase, rnd() < 0.5, lightIn, 0.50 + rnd() * 0.08, tintFor(rnd, H, c.y, 0.1));
      }
    }
  }

  /* THE SPRUCE — BOUGHS, each ONE card hung from the axis, its twig at the stem and its tip out and down. They go round and up in one
     long spiral, no two at a height, so the outline is a serration of boughs and not a stack of plates; each is rolled about its own
     length as its shoots hang from it, now to one side, now to the other. Long old ones low down droop, the young ones near the top
     reach up. Near the stem they lie in the tree's own shade. A crossed leader tops it. */
  function spireCount(spec) { const d = cardDensity(), levels = Math.max(7, Math.round((spec.levels || 13) * d)), per = d < 0.75 ? 5 : 6; return levels * per + Math.ceil(levels * 0.5) + 2; }
  function spireCards(set, spec, rnd) {
    const R = spec.r, H = spec.h, light = { axis: true, rx: R, up: 0.45, deep: 0.42, at: R }, white = { axis: true, rx: R, up: 1.1 }, NEEDLE = [0.28, 0.39, 0.31];
    const n = spireCount(spec) - 2, tint = [1, 1, 1], span = H * 0.90; let az = rnd() * 6.283, laid = 0;
    for (let i = 0; i < n; i++) {
      // (closer together toward the top, where they are short)
      const t = 1 - Math.pow(1 - (i + 0.5) / n, 1.16), c0 = Math.cos(az += GOLDEN + (rnd() - 0.5) * 0.7), s0 = Math.sin(az);
      const len = R * (0.17 + 0.83 * Math.pow(1 - t, 0.82)) * (0.74 + 0.36 * rnd()), droop = 0.50 * (1 - t) - 0.16 * t + (rnd() - 0.3) * 0.22;
      const dir = _d.set(c0, -droop, s0).normalize(), side = _ax.set(-s0, 0, c0).applyAxisAngle(dir, (i & 1 ? 1 : -1) * (0.52 + 0.45 * rnd())), up = _ay.copy(dir).negate(), y = H * 0.07 + t * span * 0.97;
      const c = _c.set(dir.x * len * 0.52, y + dir.y * len * 0.52, dir.z * len * 0.52), j = (rnd() - 0.5) * 0.14, w = spec.snow ? len * 0.95 : R * 0.24 + len * 0.82;
      tint[0] = (0.94 + 0.10 * t) * (1 + j); tint[1] = 1 + j * 0.4; tint[2] = (1.04 - 0.08 * t) * (1 - j * 0.5); if (spec.snow) for (let q = 0; q < 3; q++) tint[q] *= NEEDLE[q];
      light.at = Math.max(0.1, len * 0.9);
      set.add(c, side, up, w, len * 1.16, 2 + (i & 1), rnd() < 0.5, light, 0.78 + 0.22 * t, tint);
      // snow lies along the top of every second bough, short of its tip (bough, snow, bough: every other card, the mid form, keeps a third of them white)
      if (spec.snow && !(laid++ & 1)) {
        const s = 0.90 + 0.10 * t; side.set(-s0, 0, c0).applyAxisAngle(dir, (rnd() - 0.5) * 0.5); c.y += len * 0.07; c.addScaledVector(dir, -len * 0.04);
        set.add(c, side, up, w * 0.86, len * 1.04, 2 + (i & 1), rnd() < 0.5, white, 1, [2.05 * s, 1.52 * s, 2.15 * s]);
      }
    }
    const tipH = H * 0.11; light.at = R * 0.1;
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI / 2 + 0.3;
      set.add(_c.set(0, H - tipH * 0.5, 0), _ax.set(Math.cos(a), 0, Math.sin(a)), UP, R * 0.42, tipH, 2 + k, false, light, 1, spec.snow ? (k ? [1.9, 1.45, 2.0] : NEEDLE) : null);
    }
  }

  // THE CROWN. Layout → cards → boxed and seated → shaded.
  function cardCrown(spec, seed) {
    const rnd = vrng(seed);
    const low = !spec.tree && (spec.sink || spec.even || spec.shape === "flat"), set = new CardSet(spec.spire ? spireCount(spec) : low ? 0 : sprays(spec));
    if (spec.spire) spireCards(set, spec, rnd); else if (low) broadleafCards(set, spec, rnd);
    else boughCards(set, spec, rnd, spec.on ? spec.on.S ? spec.on : { S: grow(WOODS[spec.on]), kx: spec.kx, ky: spec.ky, y: spec.y } : ownBoughs(spec, seed));
    return normalise(set.geometry(), spec);
  }

  // INVARIANT 1 — seat the crown on y=0 and squeeze it into the archetype's
  // nominal box. Uniform in x/z (an anisotropic squeeze would print an
  // ellipse from above); y independently.
  /* A BUSH HAS NO BOLE TO STAND ON, AND A SAPLING'S IS A POLE (spec.sink): seated by its one lowest leaf it hung half a metre over the
     grass. That share of it goes into the ground, or down the pole, and what is left is as tall as before. */
  function normalise(g, spec) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, N = p.length;
    let rad = 1e-4, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < N; i += 3) { rad = Math.max(rad, Math.abs(p[i]), Math.abs(p[i + 2])); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const sink = spec.sink || 0, sx = spec.r / rad, tall = spec.h / (1 - sink), sy = tall / Math.max(1e-4, y1 - y0), low = -sink * tall, span = 1 / Math.max(1e-4, y1 - y0), pow = spec.pow || 0.72;
    for (let i = 0; i < N; i += 3) {
      const t = (p[i + 1] - y0) * span, v = spec.floor + (1 - spec.floor) * Math.pow(t > 0 ? t < 1 ? t : 1 : 0, pow), a = n[i] / sx, b = n[i + 1] / sy, d = n[i + 2] / sx, l = 1 / (Math.sqrt(a * a + b * b + d * d) || 1);
      p[i] *= sx; p[i + 1] = low + t * tall; p[i + 2] *= sx; n[i] = a * l; n[i + 1] = b * l; n[i + 2] = d * l; c[i] *= v; c[i + 1] *= v; c[i + 2] *= v;
    }
    bounds(g); return g;
  }

  // ---- the public variant surface ---------------------------------------
  const counts = Object.create(null);
  function variantCount(kind) {
    if (counts[kind] != null) return counts[kind];
    let k = 1;
    if (CFG.VEG_VARIANTS !== false && VARIABLE[kind]) {
      const hi = Math.max(1, CFG.VEG_VARIANT_MAX | 0);
      k = CBZ.qScale ? Math.round(CBZ.qScale(1, hi)) : hi;
      if (k < 1) k = 1; else if (k > hi) k = hi;
    }
    counts[kind] = k;
    return k;
  }

  // WHICH variant stands here. A pure position hash, so it consumes nothing
  // from any caller's sequential rng stream and two biomes meeting at a
  // border agree about the tree on the seam.
  function variantAt(x, z, kind) {
    const k = variantCount(kind);
    if (k <= 1) return 0;
    const spec = VARIABLE[kind];
    const h = CBZ.hash01 ? CBZ.hash01(x, z, (spec && spec.salt) || 0x1c1) : 0.5;
    const v = Math.floor(h * k);
    return v < 0 ? 0 : (v >= k ? k - 1 : v);
  }

  const usage = Object.create(null);   // site → kind → Set(variant) + count
  function noteUse(site, kind, variant, count) {
    if (!site) return;
    const bySite = usage[site] || (usage[site] = Object.create(null));
    const rec = bySite[kind] || (bySite[kind] = { used: Object.create(null), n: 0 });
    rec.used[variant | 0] = true;
    rec.n += count == null ? 1 : count;
  }

  const builders = {
    "mature-wood": function () { return wood("mature-wood", false); },
    "landscape-wood": function () { return wood("landscape-wood", false); },
    "conifer-wood": function () { return wood("conifer-wood", false); },
  };

  function geometry(kind, variant) {
    let v = variant == null ? 0 : (variant | 0);
    const spec = VARIABLE[kind];
    if (!spec) {
      if (!cache[kind]) {
        const fn = builders[kind];
        if (!fn) throw new Error("unknown vegetation archetype: " + kind);
        cache[kind] = fn();
      }
      return cache[kind];
    }
    if (v < 0 || v >= variantCount(kind)) v = 0;
    const key = kind + "#" + v;
    if (!cache[key]) {
      // salt by BOTH archetype and index: two archetypes must never grow the
      // same variant geometry under a different name.
      const seed = (spec.salt * 2654435761 + v * 0x9e3779b1) | 0;
      const g = cardCrown(spec, seed);
      g.name = "cbz-" + kind + "-v" + v;
      g.userData.vegetationArchetype = kind;
      g.userData.vegetationVariant = v;
      cache[key] = g;
    }
    return cache[key];
  }

  // A one-off crown for a caller with its own metres (the street planter,
  // wildnature's far species, the island grove) — the ONE TREE GRAMMAR's
  // treeCrownGeo routes here with leaf:true. Cached by its numbers.
  function customCrown(o) {
    const spire = !!o.spire;
    const key = "custom#" + (spire ? "s" : "b") + "#" + o.r + "#" + o.h + "#" + (o.n || 0) + "#" + (o.cards || 0) + "#" + (o.seed | 0) + (o.shape || "") + (o.even ? "even" : "") + (o.snow ? "snow" : "") + (o.levels || "");
    if (cache[key]) return cache[key];
    const spec = {
      spire: spire, r: o.r, h: o.h, n: o.n || 3, cards: o.cards || 9, shape: o.shape || "dome", even: !!o.even, snow: !!o.snow, levels: o.levels,
      floor: o.floor == null ? 0.42 : o.floor, pow: o.pow == null ? 0.66 : o.pow, on: o.on || null,
    };
    const g = cardCrown(spec, (o.seed | 0) ^ 0x5eed);
    g.name = "cbz-custom-crown";
    g.userData.vegetationArchetype = spire ? "conifer-spire" : "custom-crown";
    cache[key] = g;
    return g;
  }

  /* WHAT IS CUT TO A SHAPE, OR GROWS LOW (a hedge is city/facades/house_skin.js's): one unit each, its foot on y 0, in the leaf cards of every tree. The cards lie in the
     surface the shears left, so the outline is sharp from across a road and leaves from a step away; a few dark ones stand inside,
     and nobody sees through it. A card's light is the surface's own, not a ball's. In flower: blossoms in clusters among the leaves.
     shrub(kind) => { geometry, w, h, d, hex }     kind: cone | ball | column | bush | posy | scrub, and " white" | " pink" | " yellow" after it */
  const BLOOM = { white: [0.86, 0.84, 0.76], pink: [0.80, 0.34, 0.46], yellow: [0.84, 0.62, 0.12] };
  const SHRUBS = {
    cone: { w: 0.96, h: 1.75, d: 0.96, hex: 0x566c47, n: 44, card: 0.33 },
    ball: { w: 1, h: 0.96, d: 1, hex: 0x5f7848, n: 34, card: 0.38 }, column: { w: 1.1, h: 3.4, d: 1.1, hex: 0x54684a, n: 62, card: 0.52 },
    bush: { w: 1, h: 0.86, d: 1, hex: 0x6d8650, n: 30, card: 0.46, loose: 0.5 }, scrub: { w: 1.4, h: 0.66, d: 1.4, hex: 0xb09f98, n: 34, card: 0.40, loose: 0.75 },
    posy: { w: 0.36, h: 0.25, d: 0.36, hex: 0x6d8650, n: 13, card: 0.19, loose: 0.6, sprays: 9, petal: 0.0165 },
  }, SHRUB = Object.create(null);
  function shrub(named) {
    if (SHRUB[named]) return SHRUB[named];
    const kind = named.split(" ")[0], bloom = BLOOM[named.split(" ")[1]] || null, lite = CBZ.deviceClass === "phone", d0 = SHRUBS[kind] || SHRUBS.ball, d = lite ? Object.assign({}, d0, { n: Math.ceil(d0.n * 0.5), card: d0.card * 1.35 }) : d0, rnd = vrng(0x51ab ^ (d.n * 977 + Math.round(d.h * 100))), set = new CardSet(), R = d.w / 2, H = d.h, loose = d.loose || 0;
    const p = new THREE.Vector3(), n = new THREE.Vector3(), at = {
      cone: function (i, k) { const t = 1 - Math.sqrt(1 - k * 0.985), a = i * GOLDEN, r = R * (0.92 * (1 - t) + 0.05); p.set(Math.cos(a) * r, H * (0.03 + 0.93 * t), Math.sin(a) * r); n.set(Math.cos(a), R / H, Math.sin(a)); },
      column: function (i, k) { const t = k, a = i * GOLDEN, r = R * (0.60 + 0.40 * Math.sin(Math.min(1, t * 2.6) * Math.PI / 2)) * Math.pow(1 - Math.pow(t, 2.6), 0.62) * 0.9; p.set(Math.cos(a) * r, H * (0.03 + 0.94 * t), Math.sin(a) * r); n.set(Math.cos(a), t * t * 0.9, Math.sin(a)); },
      ball: function (i, k) { const y = 1 - 1.72 * k, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * GOLDEN; n.set(Math.cos(a) * r, y, Math.sin(a) * r); p.set(n.x * R * 0.92, H * 0.5 + y * H * 0.47, n.z * R * 0.92); },
    }[d.loose ? "ball" : kind] || null;
    const tint = [1, 1, 1], tone = function (y) { const j = (rnd() - 0.5) * 0.18, up = y / H; tint[0] = (0.90 + 0.16 * up) * (1 + j); tint[1] = 1 + j * 0.5; tint[2] = (1.04 - 0.14 * up) * (1 - j * 0.4); return tint; };
    if (kind === "scrub") for (let i = 0; i < d.n; i++) {       // dry brush: every spray on its own stem out of one root, air between
      const a = i * GOLDEN, el = 0.10 + 1.15 * Math.pow((i + 0.5) / d.n, 1.4), dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), l = (R * Math.cos(el) + H * Math.sin(el)) * (0.80 + 0.28 * rnd()), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(dir, (rnd() - 0.5) * 2.2);
      p.copy(dir).multiplyScalar(l * 0.5); p.y += 0.01; set.add(p, side, dir, d.card * (0.8 + 0.4 * rnd()), l, i & 1, rnd() < 0.5, { x: 0, y: H * 0.3, z: 0, rx: R, ry: H, up: 0.35 }, 0.66 + 0.34 * rnd(), tone(p.y));
    } else for (let i = 0; i < d.n; i++) {
      at(i, (i + 0.5) / d.n); n.normalize(); if (loose) p.multiplyScalar(1 - loose * 0.42 * rnd());
      const lie = 0.24 + loose * 1.3, m = randomUnit(rnd).multiplyScalar(lie).add(n).normalize(), f = frame(m, rnd() * 6.283), s = d.card * (0.86 + 0.34 * rnd());
      set.add(p, f.ax, f.ay, s, s, i & 1, rnd() < 0.5, { x: 0, y: H * 0.4, z: 0, rx: R, ry: H * 0.6, up: 0.16, cx: p.x - n.x, cy: p.y - n.y, cz: p.z - n.z, cr: 1, cw: loose ? 0.6 : 0.88 }, 0.80 + 0.20 * rnd(), tone(p.y));
    }
    // its heart: a lump of shade well inside the leaves
    if (kind !== "scrub") {
      const U = kind === "posy" ? 5 : 7, tall = kind === "cone" || kind === "column", rows = kind === "posy" ? [[0.02, 0.34], [0.55, 0.26]] : kind === "cone" ? [[0.03, 0.66], [0.40, 0.42], [0.74, 0.12]] : tall ? [[0.02, 0.46], [0.34, 0.68], [0.70, 0.52], [0.90, 0.12]] : [[0.08, 0.36], [0.42, 0.66], [0.76, 0.36]];
      const ring = rows.map(function (q, r) { const L = []; for (let i = 0; i < U; i++) { const a = (i + 0.5 * (r & 1)) / U * Math.PI * 2, f = R * q[1] * (0.9 + 0.2 * rnd()); L.push(new THREE.Vector3(Math.cos(a) * f, H * q[0], Math.sin(a) * f)); } return L; }), out = function (p) { return new THREE.Vector3(p.x / R, 0.25, p.z / R).normalize(); };
      for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < U; i++) { const A = ring[r][i], B = ring[r][(i + 1) % U], D = ring[r + 1][i], C = ring[r + 1][(i + 1) % U], Q = [A, D, C, B]; set.plain(Q, Q.map(out), 1, [0.055, 0.078, 0.042]); }
      const T = ring[ring.length - 1]; for (let i = 0; i + 2 < U; i += 2) { const Q = [T[0], T[Math.min(U - 1, i + 3)], T[i + 2], T[i + 1]]; set.plain(Q, UP, 1, [0.050, 0.070, 0.038]); }
    }
    // blossoms, six to a cluster, the clusters on the sunny side of it (the instance's green is taken out of their colour again)
    if (bloom) {
      const hx = new THREE.Color(d.hex), z = (d.petal || 0.026) * (lite ? 2.1 : 1), N = Math.ceil((d.sprays || 16) * (lite ? 0.6 : 1));
      for (let i = 0; i < N; i++) {
        const k = (i + 0.5) / N, y = 0.96 - 1.05 * k, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * GOLDEN + 0.7 * rnd(), o = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), c = new THREE.Vector3(o.x * R * 1.0, H * 0.5 + o.y * H * 0.52, o.z * R * 1.0), F = frame(o, rnd() * 6.283), sh = 0.86 + 0.22 * rnd();
        for (let j = 0; j < (lite ? 1 : 6); j++) {      // (a phone: one blossom, as big as the six)
          const b = j * 1.2566 + 0.5 * rnd(), e = j ? z * 0.95 : 0, m = o.clone().addScaledVector(F.ax, Math.cos(b) * (j ? 0.75 : 0.1)).addScaledVector(F.ay, Math.sin(b) * (j ? 0.75 : 0.1)).normalize(), q = c.clone().addScaledVector(F.ax, Math.cos(b) * e).addScaledVector(F.ay, Math.sin(b) * e).addScaledVector(o, j ? 0 : z * 0.5), G = frame(m, rnd() * 6.283), w = z * (0.52 + 0.14 * rnd());
          const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (t, l) { return q.clone().addScaledVector(G.ax, t[0] * w * (l & 1 ? 1.12 : 0.62)).addScaledVector(G.ay, t[1] * w * (l & 1 ? 1.12 : 0.62)).addScaledVector(m, l & 1 ? z * 0.3 : 0); }), t = sh * (j ? 0.80 + 0.24 * rnd() : 1.08);
          set.plain(Q, new THREE.Vector3(m.x, m.y + 0.35, m.z).normalize(), 1, [bloom[0] * t / hx.r, bloom[1] * t / hx.g, bloom[2] * t / hx.b]);
        }
      }
    }
    const g = set.geometry();
    shadeByHeight(g, 0.50, 0.75); g.name = "cbz-shrub-" + named; g._shared = true; g.userData.vegetationArchetype = "custom-crown";
    return (SHRUB[named] = { geometry: g, w: d.w, h: d.h, d: d.d, hex: d.hex });
  }
  // so many of a kind at [[x, y, z, turn, sx, sy, sz, hex], ...] in one pool, each a little off the others' green
  function shrubs(root, kind, list, hex, cast) {
    if (!root || !list.length) return null; const S = shrub(kind), L = leaves(S.geometry, null), im = new THREE.InstancedMesh(L.geometry, L.material, list.length), o = new THREE.Object3D(), c = new THREE.Color(), base = hex == null ? S.hex : hex;
    list.forEach(function (q, i) { o.position.set(q[0], q[1], q[2]); o.rotation.set(0, q[3] || 0, 0); o.scale.set(q[4] || 1, q[5] || q[4] || 1, q[6] || q[4] || 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHex(q[7] == null ? base : q[7]).multiplyScalar(0.9 + 0.2 * CBZ.hash01(q[0], q[2], 0x5b))); });
    im.name = "shrub-" + kind; im.castShadow = !!cast; im.receiveShadow = true; const dm = cast && depthMaterial("foliage"); if (dm) im.customDepthMaterial = dm;
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; if (im.computeBoundingSphere) im.computeBoundingSphere(); root.add(im); return im;
  }

  /* ======================================================================
     THE MID FORM — the same tree, simplified, for the middle distance
     (world/treelod.js owns the distances and the crossfades; past them the
     tree is an octahedral impostor baked from the NEAR form).

     Owner, 2026-10-12, on the far crowns that stood here: trunkless half-leaf
     crowns are not the tree. A mid form is a faithful simplified copy:
       • CROWN: cut FROM the near crown, never drawn anew: same variant, same
         lobes, same cards in the same places with the same uvs, lighting
         normals and baked shade. Every other card is kept and grown 1.3x
         about its own centre, so the silhouette and coverage stay where they
         were while the overlapping interior cards (what only a close eye
         resolves) halve. ~88 instead of ~176 triangles.
       • WOOD: the same bole, same taper, same limbs, with fewer sides; the
         ground roots (sub-pixel there) go. The trunk stays: a crown floating
         over bare ground was exactly what the owner saw.
     midOf(g) applies the crown cut to any leaf-card crown (the kit's custom
     crowns: wildnature, the island grove); null for anything else, whose
     near form is already cheap enough to carry the mid range itself. */
  const midCache = Object.create(null);
  function midOf(near) {
    if (!near || !near.attributes || !near.attributes.position) return null;
    const key = near.uuid;
    if (midCache[key] !== undefined) return midCache[key];
    const P = near.attributes.position, N = near.attributes.normal, T = near.attributes.uv, C = near.attributes.color;
    const per = near.userData.thin ? 6 : 12;                         // a card: front + back quad, non-indexed (thin: the front alone)
    const cards = (P.count / per) | 0;
    if (near.index || !N || !T || !C || !near.userData.leafCards || cards < 4 || P.count % per) { midCache[key] = null; return null; }
    const keep = [];
    for (let c = 0; c < cards; c += 2) keep.push(c);
    const n = keep.length * per;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    const GROW = 1.3;
    let w = 0;
    for (const c of keep) {
      const v0 = c * per;
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < per; k++) { cx += P.getX(v0 + k); cy += P.getY(v0 + k); cz += P.getZ(v0 + k); }
      cx /= per; cy /= per; cz /= per;
      for (let k = 0; k < per; k++, w++) {
        const i = v0 + k;
        pos[w * 3] = cx + (P.getX(i) - cx) * GROW;
        pos[w * 3 + 1] = cy + (P.getY(i) - cy) * GROW;
        pos[w * 3 + 2] = cz + (P.getZ(i) - cz) * GROW;
        nrm[w * 3] = N.getX(i); nrm[w * 3 + 1] = N.getY(i); nrm[w * 3 + 2] = N.getZ(i);
        uv[w * 2] = T.getX(i); uv[w * 2 + 1] = T.getY(i);
        col[w * 3] = C.getX(i); col[w * 3 + 1] = C.getY(i); col[w * 3 + 2] = C.getZ(i);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    bounds(g);
    g.name = (near.name || "cbz-crown") + "-mid";
    g.userData.vegetationArchetype = near.userData.vegetationArchetype;
    g.userData.vegetationVariant = near.userData.vegetationVariant;
    g.userData.leafCards = keep.length; g.userData.thin = near.userData.thin;
    g.userData.midOf = near.name || "";
    g._shared = true;
    midCache[key] = g;
    return g;
  }
  function midGeometry(kind, variant) {
    if (WOODS[kind]) {
      const key = kind + "#mid";
      if (!cache[key]) { cache[key] = wood(kind, true); cache[key]._shared = true; }
      return cache[key];
    }
    return midOf(geometry(kind, variant)) || geometry(kind, variant);
  }

  /* THE RATCHET. `cloned` counts SITES that drew a real stand out of a single
     variant while the kit was offering more than one. It may only go down. */
  const CLONE_MIN = 40;
  function variantAudit() {
    const out = {
      enabled: CFG.VEG_VARIANTS !== false,
      tier: CBZ.qualityLevel == null ? 4 : CBZ.qualityLevel,
      archetypes: 0, variants: 0, sites: 0, instances: 0, cloned: 0, clonedSites: [], byKind: {},
    };
    for (const kind in VARIABLE) {
      out.archetypes++;
      out.byKind[kind] = variantCount(kind);
      out.variants += variantCount(kind);
    }
    for (const site in usage) {
      out.sites++;
      for (const kind in usage[site]) {
        const rec = usage[site][kind];
        out.instances += rec.n;
        let used = 0;
        for (const k in rec.used) if (rec.used[k]) used++;
        if (rec.n >= CLONE_MIN && variantCount(kind) > 1 && used < 2) {
          out.cloned++;
          out.clonedSites.push(site + ":" + kind + " (" + rec.n + " from 1 of " + variantCount(kind) + ")");
        }
      }
    }
    return out;
  }

  /* ======================================================================
     MATERIALS — one per kind (and per tint for callers that colour by
     material rather than by instance). Smooth-shaded: the crown's lighting
     lives in its authored normals, the bole's in its cylinder normals.
  ====================================================================== */
  function isWood(kind) { return /wood$/.test(kind); }
  function material(kind, color) {
    const wood = isWood(kind);
    const key = (wood ? "wood" : "foliage") + (color == null ? "" : "#" + color);
    if (mats[key]) return mats[key];
    const opts = { color: color == null ? 0xffffff : color, vertexColors: true };
    const map = wood ? barkTexture() : leafTexture();
    if (map) opts.map = map;
    if (!wood && map) { opts.alphaTest = LEAF_CUTOFF; opts.side = THREE.FrontSide; }
    const m = new THREE.MeshLambertMaterial(opts);
    m.name = "CBZ vegetation " + key; m._shared = true;
    mats[key] = m;
    return m;
  }
  /* A LEAF CARD IS SENT ONCE. Its back is the same four corners as its front, with the same light on them, wound the other way:
     two thirds of nothing, since only one of the two is ever drawn. thin(g) keeps the fronts, thinMaterial draws them from both
     sides and does not turn their light round (three does that for a face seen from behind). The same picture, half the corners. */
  const thinned = Object.create(null);
  function thin(g) {
    if (!g || g.index || !g.userData.leafCards || !g.attributes.position || g.attributes.position.count % 12) return null;
    if (thinned[g.uuid] !== undefined) return thinned[g.uuid];
    const o = new THREE.BufferGeometry(), n = g.attributes.position.count;
    for (const k in g.attributes) {
      const a = g.attributes[k], z = a.itemSize; if (!a.array) return (thinned[g.uuid] = null);
      const d = new a.array.constructor(n / 2 * z); for (let i = 0, w = 0; i < n; i += 12) for (let j = 0; j < 6 * z; j++) d[w++] = a.array[i * z + j];
      o.setAttribute(k, new THREE.BufferAttribute(d, z, a.normalized));
    }
    bounds(o); o.name = (g.name || "cbz-crown") + "-thin"; Object.assign(o.userData, g.userData); o.userData.thin = true; o._shared = true;
    return (thinned[g.uuid] = o);
  }
  function thinMaterial(color) {
    const key = "thin" + (color == null ? "" : "#" + color); if (mats[key]) return mats[key];
    const m = material("foliage", color).clone(); m.side = THREE.DoubleSide; m.name = "CBZ vegetation " + key; m._shared = true;
    m.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")); };
    m.customProgramCacheKey = function () { return "cbz-leaf-thin-1"; };
    return (mats[key] = m);
  }
  // the crown and its material for whoever plants one: on a phone each leaf once, else as they are
  function leaves(g, color) {
    const t = CBZ.deviceClass === "phone" ? thin(g) : null;
    return t ? { geometry: t, material: thinMaterial(color) } : { geometry: g, material: material("foliage", color) };
  }
  // Shadow caster for leaf cards: without this the shadow pass draws every
  // card as a solid rectangle.
  function depthMaterial(kind) {
    if (isWood(kind)) return null;
    if (mats.depth !== undefined) return mats.depth;
    const map = leafTexture();
    mats.depth = map ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: map, alphaTest: LEAF_CUTOFF }) : null;
    if (mats.depth) mats.depth._shared = true;
    return mats.depth;
  }

  // Small shared assembly seam. Ecology owners provide placement and colour;
  // this owns the repetitive InstancedMesh wiring and publishes the layer so
  // browser QA can inspect scale/count without scraping anonymous scene nodes.
  const layers = (CBZ.vegetationLayers = CBZ.vegetationLayers || []);
  function instanceLayer(root, spec, items) {
    spec = spec || {}; items = items || [];
    if (!root || !items.length) return null;
    const kind = spec.kind || "canopy-patch";
    const mesh = new THREE.InstancedMesh(spec.geometry || geometry(kind), spec.material || material(kind), items.length);
    mesh.name = spec.name || ("vegetation-" + kind);
    mesh.castShadow = !!spec.castShadow;
    if (mesh.castShadow) { const dm = depthMaterial(kind); if (dm) mesh.customDepthMaterial = dm; }
    mesh.receiveShadow = spec.receiveShadow !== false;
    mesh.frustumCulled = spec.frustumCulled === true;
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    const colors = new Float32Array(items.length * 3);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (spec.transform) spec.transform(dummy, it, i);
      else {
        dummy.position.set(it.x || 0, it.y || 0, it.z || 0);
        dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
        dummy.scale.set(it.sx == null ? (it.s == null ? 1 : it.s) : it.sx,
          it.sy == null ? (it.s == null ? 1 : it.s) : it.sy,
          it.sz == null ? (it.s == null ? 1 : it.s) : it.sz);
      }
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      if (spec.color) spec.color(color, it, i);
      else if (it.color != null) color.set(it.color);
      else color.set(0xffffff);
      colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.vegetationLayer = kind;
    mesh.userData.sceneryScale = true;
    mesh.userData.instanceCount = items.length;
    if (spec.owner) mesh.userData.vegetationOwner = spec.owner;
    root.add(mesh);
    layers.push(mesh);
    return mesh;
  }

  /* THE PALM (moved here from world/disaster_arena.js, 2026-09-27, so the
     island and any Gang Life coast plant ONE palm, not two forks). Both
     return cached geometries with a white-ish vertex colour ramp (the kit
     materials run vertexColors); the trunk's geometry.userData.top is its
     bent tip at unit height, where the crown hub sits. Wear them with
     material("wood") for the trunk and a DoubleSide vertex-colour Lambert
     for the fronds (a frond is a comb of leaflet triangles, not a card). */
  const palmCache = Object.create(null);
  function palmOnce(key, fn) { return palmCache[key] || (palmCache[key] = fn()); }
  function h01(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  function palmRamp(g, low) {
    g.computeBoundingBox();
    const p = g.attributes.position, y0 = g.boundingBox.min.y, dy = Math.max(0.001, g.boundingBox.max.y - y0);
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, (p.getY(i) - y0) / dy));
      const val = low + (1 - low) * Math.sqrt(t);
      c[i * 3] = val; c[i * 3 + 1] = val; c[i * 3 + 2] = val;
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
  }
  /* A COCONUT PALM, in two meshes. The trunk is a leaning curve (slender,
     swelling at the foot, banded by the dark leaf-scar collars a palm trunk
     is read by — vertex colour, not extra meshes); the crown is 11 pinnate
     fronds — a spine that leaves the hub near level and hangs over its
     length, with a leaflet pair at every step — merged into ONE geometry.
     Geometry, not a texture: a frond's read is its comb of leaflets
     against the sky. */
  function palmTrunk(v) {
    return palmOnce("pt" + v, function () {
      // A coconut stem: a swollen bole at the foot, a long slender column
      // that curves toward the light, and the ring of leaf scars every
      // 10-15 cm that is the trunk's whole texture — carved into the
      // silhouette (alternating ring radii), not only painted. Unit height
      // (consumers scale y by the palm's height), radii in metres.
      const bend = [0.10, 0.16, 0.06][v];
      const RINGS = 26, p4 = new Float32Array((RINGS + 1) * 4);
      for (let i = 0; i <= RINGS; i++) {
        const t = i / RINGS;
        const base = 0.17 - 0.045 * t + 0.11 * Math.exp(-t / 0.035);          // the bulb at the foot
        const scar = (i % 2 === 0 && i > 1 && i < RINGS) ? 1.06 : 1.0;          // a collar per scar
        p4[i * 4] = bend * Math.pow(t, 1.8); p4[i * 4 + 1] = t; p4[i * 4 + 3] = base * scar;
      }
      const g = timber([{ S: { p: p4 }, b: { at: 0, n: RINGS + 1 }, sides: 9, around: 1.5, metres: 0.4 }], null, { even: true });
      palmRamp(g, 0.62);
      const p = g.attributes.position, col = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const ring = Math.floor(i / 10);
        const k = (ring % 2 === 0) ? 0.78 : 1.0;                               // dark scar collars
        const crownshaft = p.getY(i) > 0.95 ? 0.82 : 1;                        // the fibrous boss under the fronds
        col.setXYZ(i, col.getX(i) * k * crownshaft, col.getY(i) * k * 0.98 * crownshaft, col.getZ(i) * k * 0.92);
      }
      g.userData.top = new THREE.Vector3(bend, 1, 0);
      g.computeBoundingSphere();
      return g;
    });
  }
  /* THE COCONUT CROWN. A living crown is three things: the YOUNG fronds
     near the centre, rising steeply; the MATURE fronds, leaving the hub
     near level and arching over into a hang; the OLD fronds, hanging close
     down the trunk and going yellow-brown. Each frond is a rachis that
     integrates its pitch (a real arc), with a leaflet pair at every step
     whose blades hang in a V off the rachis, longest at mid-frond. A
     cluster of nuts sits in the leaf axils under the hub. Colours are
     vertex colours multiplied by the caller's leaf material, so the nuts
     and dead fronds read warmer than the live leaflets in any tint. */
  function palmCrown(v) {
    return palmOnce("pc" + v, function () {
      const pos = [], col = [];
      const SEG = 18;
      function tri(a, b, c, ca, cb, cc, rgb) {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        const r = rgb ? rgb[0] : 1, gg = rgb ? rgb[1] : 1, bb = rgb ? rgb[2] : 0.85;
        col.push(ca * r, ca * gg, ca * bb, cb * r, cb * gg, cb * bb, cc * r, cc * gg, cc * bb);
      }
      const fronds = [];
      // [count, lift, hang, len, colour]
      const rings = [
        [3, 0.85, 0.55, 0.66, null],                              // young, rising
        [9, 0.10, 1.55, 1.00, null],                              // mature, arching
        [2, -0.55, 1.15, 0.85, [1.35, 0.95, 0.40]],               // old, hanging, yellowing
      ];
      let fi = 0;
      for (let r = 0; r < rings.length; r++) {
        const R = rings[r];
        for (let k = 0; k < R[0]; k++, fi++) {
          fronds.push({
            yaw: ((k + (r & 1) * 0.5) / R[0]) * Math.PI * 2 + (h01(fi, v, 0x9a1) - 0.5) * 0.5,
            len: (3.4 + h01(fi, v, 0x9a2) * 1.2) * R[3],
            lift: R[1] + (h01(fi, v, 0x9a3) - 0.5) * 0.35,
            hang: R[2] * (0.8 + h01(fi, v, 0x9a4) * 0.45),
            rgb: R[4],
          });
        }
      }
      for (const F of fronds) {
        const dx = Math.cos(F.yaw), dz = Math.sin(F.yaw);
        const sx = -dz, sz = dx;
        const pts = [new THREE.Vector3(dx * 0.12, 0, dz * 0.12)];
        const STEPS = 18;
        for (let s = 1; s <= STEPS; s++) {
          const u = (s - 0.5) / STEPS, ang = F.lift - F.hang * u * u, dl = F.len / STEPS;
          const q = pts[s - 1];
          pts.push(new THREE.Vector3(q.x + dx * Math.cos(ang) * dl, q.y + Math.sin(ang) * dl, q.z + dz * Math.cos(ang) * dl));
        }
        const spine = function (u) {
          const f2 = u * STEPS, i0 = Math.min(STEPS - 1, Math.floor(f2));
          return pts[i0].clone().lerp(pts[i0 + 1], f2 - i0);
        };
        // the rachis itself, a thin ribbon so the frond has a spine
        for (let i = 0; i < 6; i++) {
          const a = spine(i / 6), b = spine((i + 1) / 6), wv = 0.05 * (1 - i / 6);
          const a2 = a.clone(); a2.y -= wv; const b2 = b.clone(); b2.y -= wv * 0.8;
          tri(a, b, a2, 0.75, 0.75, 0.6, [1.15, 1.05, 0.6]); tri(b, b2, a2, 0.75, 0.6, 0.6, [1.15, 1.05, 0.6]);
        }
        const fold = F.rgb ? 0.9 : 0.62;                    // dead leaflets hang slack
        for (let i = 0; i < SEG; i++) {
          const u0 = 0.08 + (i / SEG) * 0.92, u1 = 0.08 + ((i + 1) / SEG) * 0.92;
          const a = spine(u0), b = spine(u0 + (u1 - u0) * 0.55);
          const w = (1.05 * Math.sin(Math.PI * Math.min(1, 0.10 + u0 * 0.92)) + 0.10) * (F.len / 4);
          const shade = 0.58 + 0.42 * u0;
          for (let sgn = -1; sgn <= 1; sgn += 2) {
            const tip = new THREE.Vector3(
              (a.x + b.x) / 2 + sx * sgn * w * 0.92 + dx * w * 0.42,
              (a.y + b.y) / 2 - w * fold,
              (a.z + b.z) / 2 + sz * sgn * w * 0.92 + dz * w * 0.42);
            tri(a, b, tip, shade * 0.85, shade * 0.95, shade * 1.12, F.rgb);
          }
        }
      }
      // the nuts: a cluster of 5-7 low spheres in the axils under the hub
      const nuts = 5 + ((h01(v, 3, 0x9a5) * 3) | 0);
      for (let n = 0; n < nuts; n++) {
        const a = (n / nuts) * Math.PI * 2 + h01(n, v, 0x9a6), rr = 0.20 + h01(n, v, 0x9a7) * 0.08;
        const c = new THREE.Vector3(Math.cos(a) * rr, -0.22 - h01(n, v, 0x9a8) * 0.18, Math.sin(a) * rr);
        const sph = new THREE.IcosahedronGeometry(0.14, 0);          // r128 polyhedra are already triangle soup
        const P = sph.attributes.position;
        for (let i = 0; i < P.count; i += 3) {
          const q = [0, 1, 2].map(function (j) { return new THREE.Vector3(P.getX(i + j) + c.x, P.getY(i + j) * 1.15 + c.y, P.getZ(i + j) + c.z); });
          tri(q[0], q[1], q[2], 0.85, 0.85, 0.85, [1.5, 1.15, 0.45]);
        }
        sph.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      // lighting normals point OUT of the crown, up-biased, so both faces
      // of a leaflet shade as part of the canopy mass, not as a flipped card
      const nrm = new Float32Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1] + 0.8, z = pos[i + 2];
        const l = Math.hypot(x, y, z) || 1;
        let nx = x / l * 0.55, ny = y / l * 0.55 + 0.45, nz = z / l * 0.55;
        const m = Math.hypot(nx, ny, nz) || 1;
        nrm[i] = nx / m; nrm[i + 1] = ny / m; nrm[i + 2] = nz / m;
      }
      g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      g.computeBoundingSphere();
      return g;
    });
  }

  CBZ.vegetationKit = {
    grow: grow, timber: timber,
    palmTrunk: palmTrunk,
    palmCrown: palmCrown,
    geometry: geometry,
    midGeometry: midGeometry,
    midOf: midOf,
    thin: thin, thinMaterial: thinMaterial, leaves: leaves,
    customCrown: customCrown,
    shrub: shrub,
    shrubs: shrubs,
    planted: planted,
    material: material,
    depthMaterial: depthMaterial,
    leafTexture: leafTexture,
    barkTexture: barkTexture,
    instanceLayer: instanceLayer,
    variantCount: variantCount,
    variantAt: variantAt,
    noteUse: noteUse,
    nominal: {
      matureWoodHeight: 20,
      matureCrownBase: 13,
      matureCrownHeight: 14,
      matureCrownRadius: 8.9,
      subcanopyHeight: 7,
      canopyPatchRadius: 7.8,
      thicketHeight: 4.3,
      spireHeight: 23,
      spireRadius: 3.15,
      krummholzHeight: 1.2,
    },
  };
  CBZ.vegetationInstanceLayer = instanceLayer;
  CBZ.vegetationVariantAudit = variantAudit;
})();
