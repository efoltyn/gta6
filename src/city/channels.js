/* ============================================================
   city/channels.js — WHAT IS ON.

   Each programme here is a painter for city/television.js, and each reads the
   world and nothing else: what happened (city/newsroom.js), the sky as it is
   (systems/weather.js, the hour), where the police and the fires are, who has
   a price on his head. Nobody here makes anything up. When there is nothing to
   say, the programme shows the place as it lies there, and says so.

     1  NEWS ONE    the studio, its reporter on the spot, the place from the
                    air, and what else happened running along the bottom
     2  BAROMETER   the weather: the map, somebody before it, the coming hours
     3  EAGLE 3     the helicopter: over the chase, the fire, the last thing that
                    happened, else over the towns, one after the other. By night
                    it sees by heat
     4  CASEBOOK    who is wanted, for what, and where he was seen last; what
                    nobody has been caught for. Off the air from two till six

   A picture is made of the kit in television.js (type, faces from the photo
   booth, flags) and of city/aerial.js (a true place, drawn from the air).
   Whatever paints more than a few shapes is a generator (function*): it stops
   between them, and television.js gives it a slice of each frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, TV = CBZ && CBZ.tv;
  if (!TV) return;
  const g = CBZ.game || (CBZ.game = {}), K = TV.kit, W = K.W, H = K.H, C = K.COND, safe = K.safe;
  const News = function () { return CBZ.news; }, Air = function () { return CBZ.aerial; }, NS = function () { return CBZ.newsStudio; };
  const say = function (s) { return News().text.clean(s); };
  const hyp = Math.hypot, day = function () { return Air() ? Air().light() : 1; };
  const REPORTER = "Sam Porter", FORECASTER = "Grace Lane";

  // ---------------------------------------------------------------- what a story is about
  function sayOf(s) { if (s.say) return say(s.say); const sub = s.sub && s.sub !== s.h ? s.sub : ""; return say(s.h) + "." + (sub ? " " + say(sub) + "." : ""); }
  function ago(s) { if (s == null || s.t == null) return ""; const a = News().age(s); return a < 90 ? "Just now" : a < 3600 ? Math.round(a / 60) + " minutes ago" : "Earlier today"; }
  function whereWhen(p, a) { return p && a ? p + ", " + a.charAt(0).toLowerCase() + a.slice(1) : p || a; }
  function placeName(s) { return s.place || (s.at ? Air()?.locate(s.at.x,s.at.z) : "") || ""; }
  /* THE PERSON IN IT: given (a ped, a name, a look), or the one its words name,
     when he is somebody who lives here */
  function whoOf(s) {
    if (s._who !== undefined) return s._who;
    const L = CBZ.cityPeds || [], by = function (n) { for (const p of L) if (p && p.name === n) return p; return null; };
    let r = null;
    if (s.who && typeof s.who === "object") r = s.who.pos || s.who.char ? { id: "p:" + (s.who._sid || s.who.name), name: s.who.name || "", spec: { ped: s.who } } : { id: "l:" + (s.who.name || s.h), name: s.who.name || "", spec: s.who };
    else {
      const t = typeof s.who === "string" ? s.who : null, p = t ? by(t) : null;
      if (p) r = { id: "p:" + t, name: t, spec: { ped: p } };
      else { const q = s.h + " " + (s.sub || ""); for (const v of L) if (v && v.name && v.name.length > 6 && v.name.indexOf(" ") > 0 && q.indexOf(v.name) >= 0) { r = { id: "p:" + v.name, name: v.name, spec: { ped: v } }; break; } }
    }
    try { Object.defineProperty(s, "_who", { value: r, enumerable: false, writable: true }); } catch (e) {}
    return r;
  }
  const near_ = (s, r) => r || (s.at.about || s.look === "nuke" ? 210 : 125);
  // No invented fire or camera pass. The newsroom has either a picture
  // or the actual street plan, with a scale and the reported location.
  function* overPlace(c, x, y, w, h, s, e, r) {
    if (s.photo && K.cover(c, s.photo, x, y, w, h)) return true;
    if (!Air() || !s.at) return false;
    const a = s.at;
    let radius = near_(s, r);
    let q;
    try { q = yield* Air().read(a.x, a.z, radius); } catch (err) { return false; }
    if (!q) return false;
    // Outside a developed area, pull back to the surrounding roads.
    const inFrame = (x,z) => Math.abs(x - a.x) < radius * 0.9 && Math.abs(z - a.z) < radius * 0.4;
    if (!q.boxes.some(b => inFrame(b.x,b.z)) && !q.roads.some(d => inFrame(d[0],d[1]))) {
      radius *= 4;
      q = yield* Air().read(a.x, a.z, radius);
    }
    const scale = w / (2 * radius);
    c.save();
    try {
      c.beginPath(); c.rect(x, y, w, h); c.clip();
      c.fillStyle = "#203848"; c.fillRect(x, y, w, h);
      c.translate(x + w / 2, y + h * 0.39); c.scale(scale, scale); c.translate(-a.x, -a.z);
      const cell = 2 * q.R / q.n;
      for (const d of q.cells) {
        const k = d.j * (q.n + 1) + d.i;
        const grade = ((q.hs[k+1] - q.hs[k]) + (q.hs[k+q.n+1] - q.hs[k])) / cell;
        const shade = Math.round(Math.max(-18, Math.min(32, grade * 45)));
        c.fillStyle = d.w ? "#115679" : "rgb(" + (32+shade) + "," + (56+shade) + "," + (72+shade) + ")";
        c.fillRect(q.x - q.R + d.i * cell, q.z - q.R + d.j * cell, cell + 0.5, cell + 0.5);
      }
      c.lineCap = "round";
      for (const road of q.roads) {
        c.strokeStyle = road[5] ? "#c5b384" : "#758a96";
        c.lineWidth = Math.max(1 / scale, road[4] * 0.72);
        c.beginPath(); c.moveTo(road[0],road[1]); c.lineTo(road[2],road[3]); c.stroke();
      }
      for (const b of q.boxes) {
        c.save(); c.transform(b.k, -b.s, b.s, b.k, b.x, b.z);
        c.fillStyle = b.h >= 14 ? "#7993a1" : "#466476"; c.fillRect(-b.w/2,-b.d/2,b.w,b.d); c.restore();
      }
      if (!a.about) {
        c.translate(a.x, a.z);
        c.fillStyle = "rgba(241,79,51,.22)"; c.strokeStyle = "#ff8463"; c.lineWidth = 1.6 / scale;
        c.beginPath(); c.arc(0,0,radius * 0.12,0,2*Math.PI); c.fill(); c.stroke();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(0,0,4/scale,0,2*Math.PI); c.fill();
      }
    } finally { c.restore(); }
    if (w > 400) {
      const m = radius >= 800 ? 200 : radius >= 400 ? 100 : radius >= 200 ? 50 : 25;
      K.font(c,700,15);
      for (const city of Air().places()) {
        const dx = (city.x - a.x) * scale, dy = (city.z - a.z) * scale;
        if (Math.abs(dx) < w * 0.37 && dy > -h * 0.25 && dy < h * 0.20 && Math.hypot(dx,dy) > 50)
          K.words(c, city.name,x+w/2+dx,y+h*0.39+dy,"#fff","center");
      }
      for (const site of Air().landmarks()) {
        const u=x+w/2+(site.x-a.x)*scale, v=y+h*.39+(site.z-a.z)*scale;
        if (u<x+12 || u>x+w-12 || v<y+55 || v>y+h*.63) continue;
        const right = u > x+w/2;
        const tw = c.measureText(site.name).width + 14;
        const left = right ? u-tw-8 : u+8;
        c.fillStyle = "rgba(8,18,42,.92)"; c.fillRect(left,v-11,tw,22);
        c.fillStyle = "#f8eac1"; c.fillRect(u-3,v-3,6,6);
        K.words(c,site.name,left+7,v+1,"#f8eac1");
      }
      c.fillStyle = "#fff"; c.fillRect(x+w-24-m*scale,y+36,m*scale,2);
      K.font(c, 700, 14); K.words(c, m + " m", x+w-24,y+25,"#fff","right");
    }
    return true;
  }

  /* ========================================================================
     1. NEWS ONE
     ======================================================================== */
  const RED = "#cf1420", NAVY = "#0a1631", INK = "#0c1730";
  /* WHERE THE FIELD CAMERA STANDS. Of a crowd that is standing there now, near enough to be there at all: two of them who look
     at each other are taken from the side, one on the left and one on the right, and then the faces of each from the ground
     between them; one alone from before it. An angle with a wall in the way is not used. -> [angle], or null: nothing to film */
  const SEEN = 260, CUT = 5.5, _ray = typeof THREE !== "undefined" ? new THREE.Raycaster() : null, LV = { s: null, at: -99, L: null };
  const floor = function (x, z) { return +safe(function () { return CBZ.floorAt(x, z); }, 0) || 0; };
  function clear(a, b) {
    if (!_ray || !CBZ.losRaycast || !CBZ.losBlockers) return true;
    _ray.ray.origin.set(a.x, a.y, a.z); _ray.ray.direction.set(b.x - a.x, b.y - a.y, b.z - a.z); const d = _ray.ray.direction.length(); _ray.ray.direction.divideScalar(d || 1); _ray.near = 0; _ray.far = d - 0.5;
    const h = safe(function () { return CBZ.losRaycast(_ray, CBZ.losBlockers); }, null); return !h || !h.length;
  }
  function crowdsOf(s) {
    const P = CBZ.player && CBZ.player.pos, M = CBZ.mob; if (!P || !M || !M.list || !s || s.photo) return [];
    const t = (s.h + " " + (s.sub || "")).toLowerCase();
    return M.list().filter(function (m) {
      if (m.far || m.agents < 8 || hyp(m.centroid.x - P.x, m.centroid.z - P.z) > SEEN) return false;
      return !!(m.low && t.indexOf(m.low) >= 0 || m.place && t.indexOf(m.place.toLowerCase().replace(/^the /, "")) >= 0 || s.at && !s.at.about && hyp(s.at.x - m.centroid.x, s.at.z - m.centroid.z) < 110);
    });
  }
  function angles(s) {
    const L = crowdsOf(s).sort(function (a, b) { return b.agents - a.agents; }); if (!L.length) return null;
    const A = L[0], B = L.find(function (m) { return m !== A && hyp(m.centroid.x - A.centroid.x, m.centroid.z - A.centroid.z) < 70; }), out = [], P = CBZ.player.pos;
    const put = function (x, z, h, tx, tz, th, fov) { const a = { x: x, y: floor(x, z) + h, z: z }, b = { x: tx, y: floor(tx, tz) + th, z: tz }; if (!clear(a, b)) return false; out.push({ a: a, b: b, fov: fov }); return true; };
    const front = function (m) {       // his own side of it, a little off the middle, at the height of a shoulder on a step
      const fx = Math.sin(m.face), fz = Math.cos(m.face), R = m.rad || 6, d = R * 0.7 + 7; for (const k of [0.35, -0.35, 0]) if (put(m.centroid.x + fx * d + fz * d * k, m.centroid.z + fz * d - fx * d * k, 2.5, m.centroid.x + fx * R * 0.3, m.centroid.z + fz * R * 0.3, 1.1, 42)) return;
    };
    if (B) {
      const a = A.centroid, b = B.centroid, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, l = hyp(a.x - b.x, a.z - b.z) || 1, D = l / 2 + Math.max(A.rad || 6, B.rad || 6) * 0.5 + 2; let px = -(a.z - b.z) / l, pz = (a.x - b.x) / l;
      if ((P.x - x) * px + (P.z - z) * pz > 0) { px = -px; pz = -pz; }            // (from across the street: the house stands behind them)
      for (const k of [1, 0.75, -1, -0.75]) if (put(x + px * D * k, z + pz * D * k, 4.2, x, z, 0.3, 54)) break;
      front(A); front(B);
    } else { const m = A, R = m.rad || 6, fx = Math.sin(m.face), fz = Math.cos(m.face), D = R * 1.3 + 12; for (const q of [0.5, -0.5, 1.2, -1.2]) { const c = Math.cos(q), n = Math.sin(q); if (put(m.centroid.x + (fx * c + fz * n) * D, m.centroid.z + (fz * c - fx * n) * D, 5, m.centroid.x, m.centroid.z, 1, 50)) break; } front(m); }
    return out.length ? out : null;
  }
  function live(s, e) { if (LV.s !== s || e.t - LV.at > 2 || e.t < LV.at) { const was = LV.s === s && LV.L; LV.s = s; LV.at = e.t; LV.L = angles(s); if (!was) LV.t0 = e.t; } return LV.L; }
  // the angle that is on now: it creeps in while it lasts, as a hand on a zoom does
  function shotNow(s, e, one) {
    const L = live(s, e); if (!L) return null; const t = Math.max(0, e.t - LV.t0), n = one ? 0 : Math.floor(t / CUT), q = L[n % L.length], u = one ? 0 : (t % CUT) / CUT, dx = q.b.x - q.a.x, dy = q.b.y - q.a.y, dz = q.b.z - q.a.z;
    return { key: ND.n + ":" + n % L.length, pos: q.a, aimYaw: Math.atan2(dx, dz), aimPitch: Math.atan2(dy, hyp(dx, dz)), fov: q.fov * (1 - 0.07 * u), far: 260, plain: true };
  }

  const ND = { s: null, at: -9, shot: "anchor", shotAt: 0, plan: "anchor", fieldAt: -99, n: 0, crawl: new K.Crawl(17, RED), strip: null, sat: 0 };
  function fieldOK() { return g.mode === "city" && !!CBZ.scene && !!CBZ.player; }
  function direct(e) {
    const s = News().turn(), S = NS();
    if (s !== ND.s) {
      ND.s = s; ND.at = e.t; ND.n++; ND.shot = "anchor"; ND.shotAt = e.t; ND.plan = "anchor";
      const P = CBZ.player && CBZ.player.pos, near = s.at && P && hyp(s.at.x - P.x, s.at.z - P.z) < 170;
      if (near && s.kind !== "breaking" && !s.photo && s.look === "politics" && !s.tag && !s.ambient && fieldOK() && e.t - ND.fieldAt > 24) ND.plan = "field"; else if (s.at && !s.ambient) ND.plan = "air";
      if (!s.photo && live(s, e)) ND.plan = "live";
      if (S && S.say) S.say(sayOf(s)); if (S && S.framing) S.framing(News().breaking() ? "close" : ND.n % 3 ? "desk" : "close");
    }
    const T = e.t - ND.at;
    if (ND.shot === "anchor" && ND.plan !== "anchor" && T > 4.2) {
      if (ND.plan === "live") { if (live(s, e)) { LV.t0 = e.t; cut("live", e); } else ND.plan = s.at ? "air" : "anchor"; }
      if (ND.plan === "field") { if (S && S.stand && S.stand("reporter")) { ND.fieldAt = e.t; cut("field", e); S.say(fromThere(s)); } else ND.plan = "air"; }
      if (ND.plan === "air" && ND.shot === "anchor") cut("air", e);
      ND.plan = "anchor";
    } else if (ND.shot === "live" ? !live(s, e) || e.t - ND.shotAt > 3 * CUT : ND.shot !== "anchor" && e.t - ND.shotAt > 7.6) cut("anchor", e);
    return s;
  }
  function cut(k, e) { ND.shot = k; ND.shotAt = e.t; }
  // what the reporter adds: only what is known, where he stands and how it looks there
  function when(s) { const a = News().age(s); return a < 90 ? "a moment ago" : a < 3600 ? "about " + Math.round(a / 60) + " minutes ago" : "earlier today"; }
  function fromThere(s) {
    const n = placeName(s), wv = g.wanted | 0, d = day();
    if (s.here) return say(s.here).replace("{when}", when(s)) + (d < 0.3 ? " People are being told to stay inside tonight." : "");
    return "I am in " + (n || "the street") + ". " + (s.t != null ? ago(s) + ", " : "") + say(s.h).replace(/^./, function (q) { return q.toLowerCase(); }) + "." + (wv >= 2 ? " The police are still looking for whoever did it." : /police|crime/i.test((s.look || "") + s.cat) ? " It's quiet here now." : "") + (d < 0.3 ? " People are being told to stay inside tonight." : "");
  }
  const CR = { at: -99, L: null, of: null };
  function crawlOf(t) { if (!CR.L || CR.of !== ND.s || t - CR.at > 4 || t < CR.at) { CR.at = t; CR.of = ND.s; CR.L = crawlNow(); } return CR.L; }
  function crawlNow() {
    const out = [], cur = ND.s && ND.s.h, L = News().stories();
    for (let i = L.length - 1; i >= 0 && out.length < 9; i--) if (L[i].h !== cur) out.push(L[i].h + (L[i].sub ? ". " + L[i].sub : ""));
    for (const q of News().around()) if (q.h !== cur && out.length < 12 && !out.includes(q.h)) out.push(q.h);
    return out.length ? out : ["News One, every hour of the day"];
  }
  const BAR = { x: 96, y: 331, w: 452, h: 29 };
  function bottom(c, e, own) {
    c.fillStyle = NAVY; c.fillRect(0, BAR.y, W, BAR.h); if (!own) c.clearRect(BAR.x, BAR.y, BAR.w, BAR.h);
    c.fillStyle = RED; c.fillRect(0, BAR.y, BAR.x, BAR.h); K.font(c, 800, 18); K.words(c, "NEWS ONE", 13, BAR.y + 15.5);
    c.fillStyle = "#e9edf4"; c.fillRect(BAR.x + BAR.w, BAR.y, W - BAR.x - BAR.w, BAR.h); K.font(c, 700, 16); K.words(c, K.clock(e.hour), (W + BAR.x + BAR.w) / 2, BAR.y + 15.5, INK, "center");
    if (own) ND.crawl.draw(c, BAR.x + 8, BAR.y, BAR.w - 8, BAR.h);
  }
  /* The strip is longer than its window by as much again: when its first sentence has gone
     by it is written anew at leisure (inkStrip, with the canvas over it), and until then the window goes on along the old one. */
  function crawlStrip(e) {
    const Q = ND.strip || (ND.strip = (function () { const cv = document.createElement("canvas"); cv.width = 1152; cv.height = BAR.h; cv._cbzRead = "board"; const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { cv: cv, ctx: K.pen(cv), tex: t }; })());
    ND.crawl.feed(crawlOf(e.t)); ND.crawl.step(e.dt); Q.want = !Q.done || ND.crawl.gone > 0 || e.t - Q.at > 60;
    if (ND.crawl.x + ND.crawl.gone > 1152 - BAR.w - 40) inkStrip(e);                 // (nobody came to it in time)
    return Object.assign({ tex: Q.tex, long: 1152, at: ND.crawl.x + ND.crawl.gone }, BAR);
  }
  function inkStrip(e) {
    const Q = ND.strip; if (!Q || !Q.want && Q.done) return; Q.want = false; Q.done = true; Q.at = e.t; const c = Q.ctx, x = ND.crawl.x; c.fillStyle = NAVY; c.fillRect(0, 0, 1152, BAR.h); ND.crawl.x = 0; ND.crawl.draw(c, 8, 0, 1144, BAR.h); ND.crawl.x = x; ND.crawl.gone = 0; Q.tex.needsUpdate = true;
  }
  // the words under the picture: a tag, the headline, and the line that belongs to it; they come in from the left
  function third(c, s, e, o) {
    o = o || {}; const a = e.t - ND.at, brk = s.kind === "breaking" && News().breaking(), p = K.ease(a / 0.45), p2 = K.ease((a - 0.18) / 0.45), x = 22, w = W - 44, y = 264;
    const tag = o.tag || (brk ? "BREAKING NEWS" : (s.cat || "NEWS")), hue = brk || o.live ? RED : "#1450a8";
    c.save(); c.beginPath(); c.rect(x, y - 26, w, 90); c.clip();
    K.font(c, 800, 16); const tw = c.measureText(tag).width + 24; c.fillStyle = hue; c.fillRect(x, y - 23, tw * p, 23); if (p > 0.6) K.words(c, tag, x + 12, y - 11);
    if (brk && a < 6) { const q = (a * 0.8) % 1.6 * tw; const gr = c.createLinearGradient(x + q - 30, 0, x + q + 30, 0); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)"); c.save(); c.beginPath(); c.rect(x, y - 23, tw, 23); c.clip(); c.fillStyle = gr; c.fillRect(x, y - 23, tw, 23); c.restore(); }
    c.fillStyle = "rgba(250,251,253,.97)"; c.fillRect(x, y, w * p, 38); c.fillStyle = hue; c.fillRect(x, y, 6, 38);
    const q = K.fit(c, say(s.h), w - 34, 800, 28, 16); c.save(); c.beginPath(); c.rect(x, y, w * p, 38); c.clip(); K.words(c, q.s, x + 18, y + 20, INK); c.restore();
    c.fillStyle = "rgba(8,18,42,.93)"; c.fillRect(x, y + 38, w * p2, 24);
    const sub = o.sub || say(s.sub || "") || whereWhen(placeName(s), ago(s)); const u = K.fit(c, sub, w - 34, 600, 17, 13); c.save(); c.beginPath(); c.rect(x, y + 38, w * p2, 24); c.clip(); K.words(c, u.s, x + 18, y + 50.5, "#dce6f7"); c.restore();
    c.restore();
  }
  function sourceLabel(c, s, field) {
    const n = field === "live" ? liveName(s) : s.place && (s.sub?.startsWith(s.place) || s.h?.endsWith(s.place)) ? "" : placeName(s);
    const tag = field === "live" ? "LIVE" : field ? REPORTER : s.photo ? (s.photoHour != null ? "RECORDED  " + K.clock(s.photoHour) : "FILE") : "MAP";
    K.font(c,800,16);
    const w1 = c.measureText(tag).width + 22, x = 22, y = 20;
    c.fillStyle = field === "live" ? RED : "#164481"; c.fillRect(x,y,w1,25);
    K.words(c,tag,x+11,y+13,"#fff");
    if (n) {
      c.fillStyle = "rgba(8,18,42,.86)"; c.fillRect(x+w1,y,c.measureText(n).width+22,25);
      K.words(c,n,x+w1+11,y+13);
    }
  }
  // what he says, for whoever sits near enough to read it
  function caption(c, text, since, y, x0, w0) {
    const L = []; K.font(c, 600, 17, K.TEXT); const words = K.wrap(c, text, (w0 || 440) - 20, 12); for (let i = 0; i < words.length; i += 2) L.push(words.slice(i, i + 2));
    let t = since; for (const q of L) { const n = q.join(" ").length / 13 + 0.5; if (t < n) { const w = Math.max.apply(null, q.map(function (z) { return c.measureText(z).width; })) + 22, h = q.length * 22 + 8, x = (x0 == null ? W / 2 : x0) - w / 2; c.fillStyle = "rgba(0,0,0,.72)"; K.pill(c, x, y - h, w, h, 5); c.fill(); q.forEach(function (z, i) { K.words(c, z, x + 11, y - h + 15.5 + i * 22, "#fff"); }); return; } t -= n; }
  }
  // the picture beside the anchor
  function* beside(c, s, e, x, y, w, h) {
    for (let i = 6; i > 0; i--) { c.fillStyle = "rgba(0,0,0,.09)"; c.fillRect(x - i * 2, y - i * 2 + 5, w + i * 4, h + i * 4); } c.fillStyle = "#0b1a38"; c.fillRect(x, y, w, h);
    const on = !e.flat && LV.s === s && LV.L; if (on) c.clearRect(x, y, w, h);      // (the field camera's picture is under it)
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const lab = on ? liveName(s) : yield* about(c, s, e, x, y, w, h); c.restore(); yield;
    c.strokeStyle = "rgba(255,255,255,.92)"; c.lineWidth = 2.5; c.strokeRect(x, y, w, h);
    if (lab) { const q = K.fit(c, lab, w - 24, 700, 17, 13), t = c.measureText(q.s).width + 20; c.fillStyle = "rgba(8,18,42,.9)"; c.fillRect(x, y + h - 27, t, 27); K.words(c, q.s, x + 10, y + h - 13); }
  }
  function liveName(s) { const m = crowdsOf(s)[0], p = m && m.place || placeName(s); return p ? (/^the White House$/i.test(p) ? "Outside the White House" : p.replace(/^the /, "The ")) : "Live"; }
  function* about(c, s, e, x, y, w, h) {
    const blue = function () { const q = c.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, "#1d4d9c"); q.addColorStop(1, "#0a1d44"); c.fillStyle = q; c.fillRect(x, y, w, h); };
    if (s.photo && (s.photo.width || s.photo.naturalWidth)) { if (safe(function () { return K.cover(c, s.photo, x, y, w, h, 0.25); }, false)) return s.sub ? null : placeName(s); }
    const p = whoOf(s), f = p && K.face(p.id, p.spec);
    if (f) { blue(); const fh = h * 1.08, fw = fh * f.width / f.height; c.drawImage(f, x + w / 2 - fw / 2, y + h - fh + h * 0.06, fw, fh); return p.name; }
    if (s.look === "market") { chart(c, x, y, w, h); return "The exchange"; }
    if (s.look === "poll" || /approval/.test(s.h)) { if (poll(c, s, x, y, w, h)) return null; }
    if (s.look === "turf" && board(c, x, y, w, h)) return "Who holds what";
    if (s.look === "weather") { sky(c, x, y, w, h, e); return placeName(s); }
    if (s.at && (yield* overPlace(c, x, y, w, h, s, e))) return placeName(s);
    blue(); const id = s.flag || null; K.flag(c, id, x + w * 0.16, y + h * 0.12, w * 0.68, h * 0.62); return s.place || null;
  }
  const BOX = { x: 338, y: 30, w: 276, h: 178 };
  function* overAnchor(c, e) { const s = ND.s; if (!e.flat) { inkStrip(e); yield; } yield* beside(c, s, e, BOX.x, BOX.y, BOX.w, BOX.h); third(c, s, e); yield; bottom(c, e, e.flat); if (e.watch) caption(c, sayOf(s), e.t - ND.at, 232, 168, 290); }
  function* overField(c, e) { const s = ND.s; if (!e.flat) { inkStrip(e); yield; } sourceLabel(c, s, true); third(c, s, e, { live: true, sub: REPORTER + (placeName(s) ? ", " + placeName(s) : "") }); yield; bottom(c, e, e.flat); if (e.watch) caption(c, fromThere(s), e.t - ND.shotAt, 232, 236, 400); }
  // what lies behind him: the street he stands in, from a little over the heads
  function* there(c, s, e) { try { const R = Air().road(yield* Air().read(s.at.x, s.at.z, 46), s.at.x, s.at.z), at = R || s.at; yield* Air().strokes(c, 0, 0, W, H, { x: at.x, z: at.z, r: 34, az: R ? R.az + (ND.n & 1 ? Math.PI : 0) + 0.06 : 0.5 + ND.n * 1.3, h: 9, dist: 48, t: e.t }); } catch (q) { c.fillStyle = "#26303c"; c.fillRect(0, 0, W, H); } }
  function* overAir(c, e) { if (!e.flat) { inkStrip(e); yield; } sourceLabel(c, ND.s); third(c, ND.s, e, { live: true }); yield; bottom(c, e, e.flat); }
  function* overLive(c, e) { if (!e.flat) { inkStrip(e); yield; } sourceLabel(c, ND.s, "live"); third(c, ND.s, e, { live: true }); yield; bottom(c, e, e.flat); }
  // the anchor is not there (the studio is being built, or this machine has none): the news in pictures
  function* flatNews(c, e) {
    const s = direct(e); e.flat = true; yield;
    if (!(yield* overPlace(c, 0, 0, W, H, s, e))) {
      const q = c.createLinearGradient(0, 0, W, H); q.addColorStop(0, "#123a7e"); q.addColorStop(1, "#071430"); c.fillStyle = q; c.fillRect(0, 0, W, H);
      const p = whoOf(s), f = p && K.face(p.id, p.spec);
      if (f) { c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(0, 0, 300, H); c.drawImage(f, 24, 8, 232, 232 * f.height / f.width); K.font(c, 800, 34); K.wrap(c, p.name, 300, 2).forEach(function (l, i) { K.words(c, l, 300, 100 + i * 38); }); }
      else if (s.look === "market") chart(c, 60, 40, W - 120, 190); else if (s.look === "turf" && board(c, 60, 30, W - 120, 200)) { /* drawn */ } else if (s.look === "weather") sky(c, 0, 0, W, 330, e); else { c.save(); c.globalAlpha = 0.9; K.flag(c, s.flag || null, 180, 26, 280, 186); c.restore(); }
    }
    yield; if (s.t != null && s.at) sourceLabel(c, s); third(c, s, e); yield; ND.crawl.feed(crawlOf(e.t)); ND.crawl.step(e.dt); ND.crawl.gone = 0; if (ND.strip) ND.strip.done = false; bottom(c, e, true);
  }
  // ---- small true pictures: the exchange, the districts, the polls, the sky
  const MK = { L: [], at: -9 };
  function chart(c, x, y, w, h) {
    c.fillStyle = "#071226"; c.fillRect(x, y, w, h); const q = News().world.index(); c.strokeStyle = "rgba(120,160,220,.16)"; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < 6; i++) { c.moveTo(x, y + h * i / 6); c.lineTo(x + w, y + h * i / 6); } c.stroke(); if (!q) return;
    if (CBZ.now - MK.at > 4000 || MK.at < 0 || CBZ.now < MK.at) { MK.at = CBZ.now || 0; MK.L.push(q.value); if (MK.L.length > 60) MK.L.shift(); }
    const up = q.trend !== "down", col = up ? "#3ddc84" : "#ff5a4f"; K.font(c, 800, h * 0.24); K.words(c, q.value.toFixed(1), x + 14, y + h * 0.2); K.font(c, 700, h * 0.12); K.words(c, up ? "Up today" : "Down today", x + 16, y + h * 0.37, col);
    const L = MK.L.length > 1 ? MK.L : [q.value, q.value]; let lo = Math.min.apply(null, L), hi = Math.max.apply(null, L); if (hi - lo < 0.4) { lo -= 0.2; hi += 0.2; } c.beginPath(); L.forEach(function (v, i) { const px = x + 10 + (w - 20) * i / (L.length - 1), py = y + h * 0.9 - (v - lo) / (hi - lo) * h * 0.38; if (i) c.lineTo(px, py); else c.moveTo(px, py); }); c.strokeStyle = col; c.lineWidth = 3; c.stroke(); c.lineTo(x + w - 10, y + h); c.lineTo(x + 10, y + h); c.closePath(); c.fillStyle = up ? "rgba(61,220,132,.16)" : "rgba(255,90,79,.16)"; c.fill();
  }
  function poll(c, s, x, y, w, h) {
    const m = /(\d+)%/.exec(s.h); if (!m) return false; const v = +m[1]; c.fillStyle = "#0b1f49"; c.fillRect(x, y, w, h);
    const cx = x + h * 0.5, cy = y + h * 0.5, r = h * 0.34; c.lineWidth = h * 0.12; c.strokeStyle = "rgba(255,255,255,.14)"; c.beginPath(); c.arc(cx, cy, r, 0, 6.2832); c.stroke(); c.strokeStyle = v < 35 ? "#ff5a4f" : v < 50 ? "#f4b942" : "#3ddc84"; c.beginPath(); c.arc(cx, cy, r, -1.5708, -1.5708 + 6.2832 * v / 100); c.stroke();
    K.font(c, 800, h * 0.25); K.words(c, v + "%", cx, cy + 2, "#fff", "center"); K.font(c, 700, h * 0.13); K.wrap(c, "say he does well", w - h - 6, 3).forEach(function (l, i) { K.words(c, l, x + h * 0.98, y + h * 0.42 + i * h * 0.16, "#cfdcf4"); }); return true;
  }
  function hex(v) { v = typeof v === "number" ? v : parseInt(String(v || "0").replace("#", ""), 16); return isFinite(v) ? "#" + ("000000" + v.toString(16)).slice(-6) : "#888"; }
  function board(c, x, y, w, h) {
    const Z = safe(function () { return CBZ.cityZones(); }, null); if (!Z || Z.length < 3) return false; c.fillStyle = "#0b1a34"; c.fillRect(x, y, w, h);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of Z) { x0 = Math.min(x0, q.cx); x1 = Math.max(x1, q.cx); z0 = Math.min(z0, q.cz); z1 = Math.max(z1, q.cz); } const k = Math.min((w - 50) / Math.max(1, x1 - x0), (h - 60) / Math.max(1, z1 - z0)), ox = x + w / 2 - (x0 + x1) / 2 * k, oy = y + h / 2 - 8 - (z0 + z1) / 2 * k;
    const G = CBZ.cityGangs || []; for (const q of Z) { const o = G.find(function (a) { return a && a.id === q.owner; }); c.fillStyle = q.owner === "player" ? "#f4c542" : o && o.color != null ? hex(o.color) : "#33415e"; K.pill(c, ox + q.cx * k - 13, oy + q.cz * k - 10, 26, 20, 4); c.fill(); c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1.5; c.stroke(); } return true;
  }
  function sky(c, x, y, w, h, e) {
    const d = day(), q = now_(), gr = c.createLinearGradient(0, y, 0, y + h); const over = q.over;
    gr.addColorStop(0, d > 0.5 ? (over > 0.5 ? "#6f7d8a" : "#2f7fd0") : "#060d22"); gr.addColorStop(1, d > 0.5 ? (over > 0.5 ? "#aab4bc" : "#a9d6f4") : "#1a2a50"); c.fillStyle = gr; c.fillRect(x, y, w, h);
    icon(c, q.kind, x + w * 0.32, y + h * 0.46, h * 0.36, d, e.t); K.font(c, 800, h * 0.3); K.words(c, temp(q.x, q.z, e.hour) + "°", x + w * 0.6, y + h * 0.44);
  }

  // (the place or the face of what is told now, before anybody looks)
  function* readAhead(s) { if (!s) return; const p = whoOf(s); if (p) K.face(p.id, p.spec); if (s.at && Air()) yield* Air().read(s.at.x, s.at.z, near_(s)); }
  TV.channel({ id: "news", no: 1, name: "News One", hue: RED, fps: 8, fpsPhone: 5, paint: flatNews, warm: function () { return readAhead(ND.s || News().turn()); },
    bare: function (e) { return !!live(direct(e), e); },
    stage: function (e) {
      const S = NS(); if (!S) return null; const s = direct(e), moving = e.t - ND.at < 0.8 || s.kind === "breaking" && e.t - ND.at < 6, strip = crawlStrip(e);
      if (ND.shot === "live" || e.bare) return { shot: "under", key: "live" + ND.n, film: shotNow(s, e), over: overLive, strip: strip, overGap: 0.7 };
      if (ND.shot === "field") return { shot: "under", key: "field" + ND.n, under: function (c, e) { return there(c, s, e); }, underKey: "field" + ND.n, underGap: K.phone() ? 0.5 : 0.3, over: overField, strip: strip, stand: "reporter", overGap: 0.5 };
      if (ND.shot === "air") return { shot: "under", key: "air" + ND.n, under: function (c, e) { return overPlace(c, 0, 0, W, H, s, e); }, underKey: "air" + ND.n, underGap: K.phone() ? 0.35 : 0.2, over: overAir, strip: strip, overGap: 0.7 };
      const f = shotNow(s, e, true);
      return { shot: "anchor", key: "anchor" + ND.n + (f ? "f" : ""), film: f, inset: f && BOX, over: overAnchor, strip: strip, overGap: moving ? 0.1 : K.phone() ? 0.8 : 0.5 };
    },
    sound: function (e) { return ND.shot === "live" ? "crowd" : ND.shot === "field" ? "talk:m" : ND.shot === "air" ? "rotor" : e.hour >= 5 && e.hour < 17 ? "talk:f" : "talk:m"; } });

  /* ========================================================================
     2. BAROMETER, the weather
     ======================================================================== */
  // the sky as it stands, in one word
  function now_() {
    const q = CBZ.weather || {}, P = CBZ.player && CBZ.player.pos || { x: 0, z: 0 }, rain = !!q.raining, snow = (q.snow || 0) > 0.4, over = q.overcast || 0;
    return { kind: rain ? (snow ? "snow" : (q.intensity || 0) > 0.6 ? "storm" : "rain") : over > 0.55 ? "cloud" : over > 0.2 ? "part" : "clear", over: over, wind: q.wind || 0, wx: q.windX || 0, wz: q.windZ || 0, driven: !!q.driven, water: q.groundWater || 0, white: q.snowCover || 0, x: P.x, z: P.z };
  }
  /* HOW WARM IT IS THERE, AT THAT HOUR: the ground says it (sand bakes by day and
     freezes at night, the sea hardly changes), the height, and what falls. */
  const CLIME = { desert: [25, 13], amber: [25, 13], snow: [-4, 5], alpine: [-3, 5], forest: [13, 7], farmland: [18, 7], meadow: [16, 7], beach: [21, 3.5], city: [19, 6], wilds: [17, 7] };
  function temp(x, z, h) {
    const b = String(safe(function () { return CBZ.cityBiomeAt(x, z); }, "city")).toLowerCase(); let q = CLIME.wilds; for (const k in CLIME) if (b.indexOf(k) >= 0) { q = CLIME[k]; break; }
    const y = safe(function () { return +CBZ.cityGroundHeightAt(x, z); }, 0), w = CBZ.weather || {}; return Math.round(q[0] + q[1] * Math.cos((h - 14.5) / 24 * 6.2832) - Math.max(0, y - 40) * 0.03 - (w.raining ? 4 : 0) - (w.snow > 0.4 ? 5 : 0));
  }
  function icon(c, k, x, y, r, d, t) {
    const sun = function (q) { if (d > 0.4) { c.fillStyle = "#ffc93c"; c.beginPath(); c.arc(x + (q ? r * 0.35 : 0), y - (q ? r * 0.3 : 0), r * (q ? 0.5 : 0.56), 0, 6.2832); c.fill(); c.strokeStyle = "#ffc93c"; c.lineWidth = Math.max(1.5, r * 0.1); c.lineCap = "round"; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * 0.7854 + (t || 0) * 0.15, s = q ? 0.68 : 0.76, u = q ? 0.88 : 1, X = x + (q ? r * 0.35 : 0), Y = y - (q ? r * 0.3 : 0); c.moveTo(X + Math.cos(a) * r * s, Y + Math.sin(a) * r * s); c.lineTo(X + Math.cos(a) * r * u, Y + Math.sin(a) * r * u); } c.stroke(); } else { const X = x + (q ? r * 0.35 : 0), Y = y - (q ? r * 0.3 : 0), R = r * (q ? 0.48 : 0.62); c.fillStyle = "#f3eccb"; c.beginPath(); c.arc(X, Y, R, 0.9, 5.0); c.arc(X + R * 0.62, Y - R * 0.28, R * 0.82, 4.55, 1.45, true); c.closePath(); c.fill(); } };
    const cloud = function (col, dy) { c.fillStyle = col; c.beginPath(); c.ellipse(x - r * 0.36, y + dy + r * 0.12, r * 0.42, r * 0.32, 0, 0, 6.2832); c.ellipse(x + r * 0.1, y + dy - r * 0.12, r * 0.48, r * 0.44, 0, 0, 6.2832); c.ellipse(x + r * 0.5, y + dy + r * 0.14, r * 0.38, r * 0.3, 0, 0, 6.2832); c.fill(); c.fillRect(x - r * 0.4, y + dy + r * 0.1, r * 0.9, r * 0.33); };
    c.save(); if (k === "clear") sun(false); else if (k === "part") { sun(true); cloud("#f2f6fa", r * 0.14); } else { cloud(k === "storm" ? "#7d8b9c" : "#e6ecf2", -r * 0.16); if (k === "rain" || k === "storm") { c.strokeStyle = "#58b7ff"; c.lineWidth = Math.max(1.5, r * 0.09); c.lineCap = "round"; c.beginPath(); for (let i = 0; i < 4; i++) { const o = ((t || 0) * 1.6 + i * 0.3) % 1 * r * 0.24; c.moveTo(x - r * 0.42 + i * r * 0.3, y + r * 0.4 + o); c.lineTo(x - r * 0.52 + i * r * 0.3, y + r * 0.66 + o); } c.stroke(); } if (k === "storm") { c.fillStyle = "#ffd34d"; c.beginPath(); c.moveTo(x + r * 0.12, y + r * 0.1); c.lineTo(x - r * 0.14, y + r * 0.56); c.lineTo(x + r * 0.06, y + r * 0.54); c.lineTo(x - r * 0.06, y + r * 0.98); c.lineTo(x + r * 0.36, y + r * 0.4); c.lineTo(x + r * 0.14, y + r * 0.42); c.closePath(); c.fill(); } if (k === "snow") { c.fillStyle = "#fff"; for (let i = 0; i < 6; i++) { const o = ((t || 0) * 0.7 + i * 0.37) % 1; c.beginPath(); c.arc(x - r * 0.5 + (i % 3) * r * 0.44, y + r * 0.42 + o * r * 0.5, r * 0.075, 0, 6.2832); c.fill(); } } }
    c.restore();
  }
  /* THE MAP: the land as it lies, read once, a row a step, into a small
     canvas that is drawn large (so its shores are soft, as from very high up). */
  const MAP = { cv: null, row: 0, box: null, nx: 96, ny: 54 };
  const LAND = { desert: [206, 172, 112], amber: [206, 172, 112], snow: [236, 241, 246], alpine: [226, 233, 240], forest: [70, 116, 66], farmland: [146, 158, 78], meadow: [116, 152, 76], beach: [226, 208, 160], city: [128, 142, 104], wilds: [112, 142, 84] };
  function mapBox() {
    const L = Air().places(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of L) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); } if (!(x1 > x0)) { x0 = -1000; x1 = 1000; z0 = -800; z1 = 800; }
    // the towns on the left two thirds, over the panel; whoever stands before it on the right
    const k = Math.min(400 / Math.max(400, x1 - x0), 152 / Math.max(300, z1 - z0)); return { k: k, ox: 236 - (x0 + x1) / 2 * k, oy: 160 - (z0 + z1) / 2 * k };
  }
  function* land() {
    const key = (CBZ.frontier ? "f" : "c") + (g.mode || ""); if (!MAP.cv || MAP.key !== key) { const cv = document.createElement("canvas"); cv.width = MAP.nx; cv.height = MAP.ny; cv._cbzRead = "board"; MAP.cv = cv; MAP.x = K.pen(cv); MAP.x.fillStyle = "#17456b"; MAP.x.fillRect(0, 0, MAP.nx, MAP.ny); MAP.row = 0; MAP.box = mapBox(); MAP.key = key; }
    const B = MAP.box, G = CBZ.cityGroundHeightAt;
    while (MAP.row < MAP.ny) { yield; if (MAP.row >= MAP.ny) break; const j = MAP.row++, z = ((j + 0.5) * H / MAP.ny - B.oy) / B.k; let was = safe(function () { return +G((-B.ox) / B.k, z); }, 0); for (let i = 0; i < MAP.nx; i++) { const x = ((i + 0.5) * W / MAP.nx - B.ox) / B.k; if (safe(function () { return CBZ.cityWaterAt(x, z); }, false)) { MAP.x.fillStyle = "#17456b"; MAP.x.fillRect(i, j, 1.05, 1.05); was = 0; continue; } const h = safe(function () { return +G(x, z); }, 0), b = String(safe(function () { return CBZ.cityBiomeAt(x, z); }, "")).toLowerCase(); let q = LAND.wilds; for (const k in LAND) if (b.indexOf(k) >= 0) { q = LAND[k]; break; } if (h > 150) q = LAND.snow; const s = Math.max(0.62, Math.min(1.3, 1 + (h - was) * 0.012)); was = h; MAP.x.fillStyle = "rgb(" + (q[0] * s | 0) + "," + (q[1] * s | 0) + "," + (q[2] * s | 0) + ")"; MAP.x.fillRect(i, j, 1.05, 1.05); } }
    return B;
  }
  function* weatherMap(c, e) {
    const B = yield* land(), d = day(), q = now_(); c.imageSmoothingEnabled = true; c.drawImage(MAP.cv, 0, 0, W, H);
    if (d < 0.98) { c.fillStyle = "rgba(6,12,38," + (0.6 * (1 - d)).toFixed(2) + ")"; c.fillRect(0, 0, W, H); }
    // the cloud there is, drifting with the wind there is
    const n = Math.round(3 + q.over * 11), sx = (q.wx || 0.8) * (6 + q.wind * 1.5), sz = (q.wz || 0.2) * (6 + q.wind * 1.5);
    if (q.over > 0.12) for (let i = 0; i < n; i++) { const x = ((i * 131 + e.t * sx) % 760 + 760) % 760 - 60, y = ((i * 77 + e.t * sz) % 340 + 340) % 340 - 30, r = 46 + (i * 29) % 44, gr = c.createRadialGradient(x, y, 4, x, y, r); gr.addColorStop(0, "rgba(240,244,248," + Math.min(0.8, 0.3 + q.over * 0.5).toFixed(2) + ")"); gr.addColorStop(1, "rgba(240,244,248,0)"); c.fillStyle = gr; c.beginPath(); c.ellipse(x, y, r * 1.5, r * 0.72, 0, 0, 6.2832); c.fill(); }
    if (q.kind === "rain" || q.kind === "storm" || q.kind === "snow") { c.strokeStyle = q.kind === "snow" ? "rgba(255,255,255,.8)" : "rgba(110,196,255,.55)"; c.lineWidth = 1.4; c.beginPath(); const o = e.t * 70 % 22; for (let x = 0; x < W; x += 19) for (let y = -22; y < 262; y += 22) { c.moveTo(x + (y % 44 ? 9 : 0), y + o); c.lineTo(x + (y % 44 ? 9 : 0) - 3, y + o + (q.kind === "snow" ? 1.5 : 9)); } c.stroke(); }
    yield;
    // the towns: how warm it is there now
    const put = []; const L = Air().places().filter(function (p, i, a) { return a.findIndex(function (z) { return z.name === p.name; }) === i; });
    for (const p of L) { const x = B.ox + p.x * B.k, y = B.oy + p.z * B.k; if (x < 26 || x > 470 || y < 60 || y > 246 || put.some(function (z) { return Math.abs(z[0] - x) < 74 && Math.abs(z[1] - y) < 34; })) continue; put.push([x, y]); if (put.length > 11) break; const T = temp(p.x, p.z, e.hour); c.fillStyle = T < 2 ? "#2f7fe0" : T < 14 ? "#1da3a0" : T < 25 ? "#e99b1c" : "#e2552a"; c.beginPath(); c.arc(x, y - 6, 14, 0, 6.2832); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.stroke(); K.font(c, 800, 16); K.words(c, T + "°", x + 1, y - 5, "#fff", "center"); K.font(c, 700, 13.5); c.save(); c.shadowColor = "rgba(0,10,30,.9)"; c.shadowBlur = 4; K.words(c, p.name, x, y + 16, "#fff", "center"); c.restore(); if ((put.length & 3) === 3) yield; }
    if (q.wind > 1.5) { const a = Math.atan2(q.wz, q.wx); for (let i = 0; i < 6; i++) { const x = 60 + i * 74, y = 90 + (i % 3) * 58, o = (e.t * 0.8 + i * 0.4) % 1; c.save(); c.translate(x + Math.cos(a) * o * 18, y + Math.sin(a) * o * 18); c.rotate(a); c.globalAlpha = Math.sin(o * Math.PI) * 0.8; c.strokeStyle = "#fff"; c.lineWidth = 2.5; c.lineCap = "round"; c.beginPath(); c.moveTo(-14, 0); c.lineTo(10, 0); c.moveTo(4, -5); c.lineTo(10, 0); c.lineTo(4, 5); c.stroke(); c.restore(); } }
  }
  const WN = { at: -99, s: "" };
  // what she says: the sky, the warmest and the coldest town, the night that comes
  function outlook(e) {
    const q = now_(), L = Air().places(), h = e.hour, dark = h >= 20 || h < 6, where = News().world.here() || "here"; let hot = null, cold = null; const at = dark ? h : 14.5;
    for (const p of L) { const a = temp(p.x, p.z, at), b = temp(p.x, p.z, 4.5); if (!hot || a > hot[1]) hot = [p.name, a]; if (!cold || b < cold[1]) cold = [p.name, b]; }
    const W1 = { clear: dark ? "A clear night over " : "Clear skies over ", part: "Some cloud over ", cloud: "Grey over ", rain: "Rain over ", storm: "A storm over ", snow: "Snow over " }[q.kind] + where + ".";
    const wind = q.wind > 8 ? " Winds are strong enough to tear off a roof." : q.wind > 3 ? " It's windy." : "", next = q.driven ? " It won't last. It'll clear up right behind it." : dark ? " Sunrise is at six." : h > 14 ? " Sunset is at eight." : "";
    return W1 + wind + (q.water > 0.3 ? " There's water on the roads." : q.white > 0.3 ? " There's snow on the roads." : "") + (dark || !hot ? "" : " Up to " + hot[1] + " degrees in " + hot[0] + ".") + (cold ? " Overnight it'll get down to " + (cold[1] < 0 ? -cold[1] + " below" : cold[1] + " degrees") + " in " + cold[0] + (cold[1] < 0 ? ", so watch out for ice." : ".") : "") + next;
  }
  function* hours(c, e) {
    // the coming hours, for the place where the set stands
    const q = now_(), y = 268, h = 80, x0 = 22, w = 456, n = 6, cw = w / n; c.fillStyle = "rgba(4,26,46,.88)"; K.pill(c, x0, y, w, h, 8); c.fill();
    for (let i = 0; i < n; i++) { const H1 = (Math.floor(e.hour) + i * 3) % 24, d = H1 >= 6 && H1 < 20 ? 1 : 0, k = i === 0 ? q.kind : q.driven && i === 1 ? "part" : q.driven ? "clear" : q.kind === "cloud" && i < 2 ? "cloud" : q.kind === "part" && i < 3 ? "part" : "clear", x = x0 + cw * (i + 0.5); if (i === 0) { c.fillStyle = "#12b3a6"; K.pill(c, x0, y, cw, h, 8); c.fill(); } else { c.fillStyle = "rgba(255,255,255,.12)"; c.fillRect(x0 + cw * i, y + 12, 1, h - 24); } K.font(c, 700, 15); K.words(c, i ? H1 + ":00" : "Now", x, y + 14, i ? "#bfe3e6" : "#fff", "center"); icon(c, k, x, y + 38, 15, d, i ? 0 : e.t); K.font(c, 800, 20); K.words(c, temp(q.x, q.z, i ? H1 : e.hour) + "°", x + 2, y + 66, "#fff", "center"); if (i % 3 === 2) yield; }
  }
  function* overWeather(c, e) {
    c.fillStyle = "#12b3a6"; c.fillRect(22, 20, 128, 27); K.font(c, 800, 19); K.words(c, "BAROMETER", 32, 34.5); const where = News().world.here(); const t = (where ? where + ", " : "") + K.clock(e.hour); K.font(c, 700, 17); const w = c.measureText(t).width + 22; c.fillStyle = "rgba(4,26,46,.88)"; c.fillRect(150, 20, w, 27); K.words(c, t, 161, 34.5);
    yield* hours(c, e); if (e.watch) caption(c, WN.s, e.t - WN.at, 262, 250, 440);
  }
  function speakWeather(e) { if (e.t - WN.at > 24 || e.t < WN.at) { WN.at = e.t; WN.s = outlook(e); if (NS() && NS().say) NS().say(WN.s); } }
  TV.channel({ id: "weather", no: 2, name: "Barometer", hue: "#0f8f86", fps: 6, fpsPhone: 4,
    paint: function* (c, e) { speakWeather(e); yield; yield* weatherMap(c, e); yield; yield* overWeather(c, e); }, warm: land,
    stage: function (e) { const S = NS(); if (!S || !S.stand) return null; const who = S.stand("weather", e.watch); speakWeather(e); if (!who) return null; return { shot: "under", key: "w", under: weatherMap, underKey: "map", underGap: K.phone() ? 0.5 : 0.2, over: overWeather, overGap: 0.6, stand: "weather" }; },
    sound: function () { return "talk:f"; } });

  /* ========================================================================
     3. EAGLE 3, the helicopter
     ======================================================================== */
  const HUES = [[0xb02a24, "red"], [0x2f4a9c, "blue"], [0xe8e8e8, "white"], [0x16181c, "black"], [0x8a9098, "grey"], [0xc9a03a, "yellow"], [0x3f7a48, "green"], [0x7a4a2a, "brown"], [0xd8772a, "orange"], [0x6a3a8a, "purple"], [0xbfa98a, "tan"]];
  function hue(h) { let b = "dark", d = 1e9; const p = [(h >> 16) & 255, (h >> 8) & 255, h & 255]; for (const q of HUES) { const k = hyp(p[0] - (q[0] >> 16 & 255), p[1] - (q[0] >> 8 & 255), p[2] - (q[0] & 255)); if (k < d) { d = k; b = q[1]; } } return b; }
  const WAY = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"];
  function way(a) { return WAY[((Math.round(a / 0.7854) % 8) + 8) % 8]; }
  const EG = { at: -99, on: null, x: 0, z: 0, ir: false, town: 0, zoom: 1 };
  /* WHERE IT FLIES. After the man they are after, while they have him; where he was
     seen last, when they have not; then to a fire, to what happened last, and when
     nothing has, over the towns. */
  function subject(e) {
    const P = CBZ.player, p = P && P.pos, wv = g.mode === "city" ? g.wanted | 0 : 0;
    if (wv >= 2 && p && !P.dead) {
      const last = g.cityLastKnown, lost = last && isFinite(last.x) && hyp(last.x - p.x, last.z - p.z) > 60, v = !lost && P.driving && P._vehicle, q = lost ? last : p;
      return { id: lost ? "lost" : "chase", x: q.x, z: q.z, r: lost ? 120 : v ? 74 : 56, hot: 1, h: lost ? "Police have lost the suspect" : v ? "Police chase" : "Police chase a suspect on foot", sub: lost ? ["Last seen", Air().locate(q.x, q.z)].filter(Boolean).join(" · ") : v ? "A " + hue(typeof v.color === "number" ? v.color : 0x202020) + " car, going " + way(v.group ? v.group.rotation.y : v.heading || 0) : Air().locate(q.x, q.z), mark: lost ? null : { x: q.x, z: q.z }, speed: v ? Math.abs(v.v || 0) : null, beam: { x: q.x, z: q.z } };
    }
    const F = CBZ.wildfire, f = F && F.serving && safe(function () { return F.serving() || F.live && F.live(); }, false) && F.seedPos ? F.seedPos() : null; if (f) return { id: "fire", x: f.x, z: f.z, r: 120, hot: 1, h: "Fire", sub: Air().locate(f.x, f.z), smoke: [{ x: f.x, z: f.z, k: 1.6 }] };
    const L = News().stories(); for (let i = L.length - 1; i >= 0; i--) { const s = L[i]; if (s.at && !s.at.about && News().age(s) < 420) return { id: "s" + s.t, x: s.at.x, z: s.at.z, r: 105, hot: News().age(s) < 120, h: say(s.h), sub: ago(s) + (placeName(s) ? ", " + placeName(s) : "") }; }
    const T = Air().places(); if (!T.length) return p ? { id: "here", x: p.x, z: p.z, r: 130, h: "From the air", sub: "" } : null; const i = Math.floor(e.t / 26) % T.length, q = T[(i * 5) % T.length]; let n = 0; for (const v of CBZ.cityCars || []) { const c = v && (v.pos || v.group && v.group.position); if (c && !v.dead && Math.abs(c.x - q.x) < 170 && Math.abs(c.z - q.z) < 170) n++; }
    return { id: "t" + q.name, x: q.x, z: q.z, r: 150, h: q.name + " from the air", sub: n > 14 ? "Traffic's heavy" : n > 3 ? "Traffic's light" : e.hour < 6 || e.hour > 21 ? "Almost nobody's out" : "The roads are quiet" };
  }
  function* eagle(c, e) {
    const s = subject(e); yield; if (!s) { c.fillStyle = "#101214"; c.fillRect(0, 0, W, H); return; }
    if (s.id !== EG.on) { const far = hyp(s.x - EG.x, s.z - EG.z) > 200; EG.on = s.id; EG.at = e.t; EG.zoom = 1.5; if (far) { EG.x = s.x; EG.z = s.z; } }
    const k = Math.min(1, e.dt * 2.6); EG.x += (s.x - EG.x) * k; EG.z += (s.z - EG.z) * k; EG.zoom += (1 - EG.zoom) * Math.min(1, e.dt * 0.9);
    const dark = day() < 0.45, ir = dark && (s.hot ? Math.floor(e.t / 13) % 3 !== 2 : Math.floor(e.t / 13) % 2 === 0), az = 0.4 + e.t * 0.055, sh = 0.35, r = s.r * EG.zoom;
    const cx = EG.x + Math.sin(e.t * 1.7) * sh + Math.sin(e.t * 4.1) * 0.2, cz = EG.z + Math.cos(e.t * 1.3) * sh, hgt = r * 1.02;
    yield* Air().strokes(c, 0, 0, W, H, { x: cx, z: cz, r: r, az: az, h: hgt, ir: ir, t: e.t, smoke: s.smoke, beam: s.beam });
    const m = s.mark && Air().spot(s.mark.x, s.mark.z, 1), mono = ir ? "rgba(255,255,255,.9)" : "rgba(255,255,255,.92)";
    c.strokeStyle = mono; c.lineWidth = 2; if (m) { const q = Math.max(16, Math.min(40, 5.2 * m[3])); corner(c, m[0], m[1], q); } else { c.beginPath(); c.moveTo(W / 2 - 22, H / 2); c.lineTo(W / 2 - 7, H / 2); c.moveTo(W / 2 + 7, H / 2); c.lineTo(W / 2 + 22, H / 2); c.moveTo(W / 2, H / 2 - 22); c.lineTo(W / 2, H / 2 - 7); c.moveTo(W / 2, H / 2 + 7); c.lineTo(W / 2, H / 2 + 22); c.stroke(); }
    yield;
    // what the camera writes on its own picture
    K.font(c, 500, 12.5, K.MONO); const deg = Math.round(((az + Math.PI) * 57.3) % 360), ft = Math.round((180 + hgt * 1.6) * 3.28 / 10) * 10; c.save(); c.shadowColor = "rgba(0,0,0,.9)"; c.shadowBlur = 3; K.words(c, "HDG " + ("00" + deg).slice(-3), W - 22, 58, mono, "right"); K.words(c, "ALT " + ft + " FT", W - 22, 75, mono, "right"); K.words(c, (ir ? "HEAT" : "TV") + "  x" + (150 / r * 4).toFixed(1), W - 22, 92, mono, "right"); if (s.speed != null) K.words(c, "TGT " + Math.round(s.speed * 2.237) + " MPH", W - 22, 109, mono, "right"); c.restore();
    c.fillStyle = "#f2b705"; c.fillRect(22, 20, 92, 27); K.font(c, 800, 19); K.words(c, "EAGLE 3", 32, 34.5, "#14161a"); c.fillStyle = s.hot && Math.floor(e.t * 1.5) % 2 ? "#e01b22" : "#b3151b"; c.fillRect(114, 20, 50, 27); K.words(c, "MAP", 139, 34.5, "#fff", "center"); K.font(c, 700, 17); K.words(c, K.clock(e.hour), W - 22, 34.5, "#fff", "right");
    const p = K.ease((e.t - EG.at) / 0.5), gr = c.createLinearGradient(0, H - 110, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.78)"); c.fillStyle = gr; c.fillRect(0, H - 110, W, 110); c.save(); c.globalAlpha = p; c.fillStyle = "#f2b705"; c.fillRect(22, H - 74, 5, 50); const q = K.fit(c, s.h, W - 90, 800, 29, 18); K.words(c, q.s, 40, H - 60 + (1 - p) * 10); const u = K.fit(c, s.sub, W - 90, 600, 18, 13); K.words(c, u.s, 40, H - 33 + (1 - p) * 10, "#e2e5ea"); c.restore();
    // a frame of static when it goes from heat to colour
    if (EG.ir !== ir) { EG.ir = ir; c.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 26; i++) c.fillRect(0, (i * 53 + (e.t * 1000 | 0)) % H, W, 2); }
  }
  function corner(c, x, y, r) { const l = r * 0.42; c.beginPath(); for (const a of [-1, 1]) for (const b of [-1, 1]) { c.moveTo(x + a * r, y + b * (r - l)); c.lineTo(x + a * r, y + b * r); c.lineTo(x + a * (r - l), y + b * r); } c.stroke(); }
  TV.channel({ id: "eagle", no: 3, name: "Eagle 3", hue: "#8a6a08", fps: 10, fpsPhone: 6, paint: eagle, warm: function* (e) { const s = subject(e); yield; if (s) yield* Air().read(s.x, s.z, s.r); }, sound: function () { return "rotor"; } });

  /* ========================================================================
     4. CASEBOOK, who is wanted
     ======================================================================== */
  const YEL = "#ffd21c", CB = { L: [], at: -99, i: 0, since: 0, t: -99 };
  const cash = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  function files() {
    const out = [], P = CBZ.player, wv = g.wanted | 0, price = g.cityBounty || 0;
    if (g.mode === "city" && P && (wv > 0 || price > 0)) {
      const you = CBZ.city && CBZ.city.playerActor || P, id = CBZ.officials && safe(function () { return CBZ.officials.identityOf("player"); }, null), masked = !!g.cityMasked, q = g.cityLastKnown && isFinite(g.cityLastKnown.x) ? g.cityLastKnown : P.pos;
      const wears = !masked && CBZ.cityMugshotWearing ? safe(function () { return CBZ.cityMugshotWearing({ ped: you, rig: CBZ.playerChar }); }, null) : null;
      out.push({ k: "you" + masked + wv, wanted: 1, name: masked ? "Name not known" : id && id.name && id.name !== "You" ? id.name : "Name not known", spec: { ped: you, rig: CBZ.playerChar }, masked: masked, id: "you", rows: [["For", say(g.cityCrimeLabel || "Questioning").toLowerCase().replace(/^./, function (z) { return z.toUpperCase(); })], Air().locate(q.x, q.z) ? ["Last seen", Air().locate(q.x, q.z)] : null, wears ? ["Wears", wears] : null, g.cityCopKills > 0 ? ["Officers dead", String(g.cityCopKills)] : g.cityMurders > 0 ? ["Dead", String(g.cityMurders)] : null], price: price, warn: wv >= 3 ? "Don't approach him" : "Call the police if you see him" });
    }
    // what nobody has been caught for
    const L = News().stories(); for (let i = L.length - 1; i >= 0 && out.length < 5; i--) { const s = L[i]; if (s.look !== "police" || !s.at || /arrest|army joins|opens fire|police kill/i.test(s.h) || News().age(s) > 1500) continue; out.push({ k: "c" + s.t, open: 1, s: s }); }
    // the ones everybody knows and nobody has a case against
    const G = (CBZ.cityGangs || []).filter(function (a) { return a && !a.isPlayer && a.id !== "player" && !a.absorbed && a.boss && !a.boss.dead && a.bossName; }), Z = safe(function () { return CBZ.cityZones(); }, null) || [];
    for (let i = 0; i < G.length && out.length < 6; i++) { const a = G[(i + (safe(function () { return CBZ.worldDay(); }, 0) | 0)) % G.length], n = Z.filter(function (z) { return z.owner === a.id; }).length, w = a.warWith && G.find(function (b) { return b.id === a.warWith; }); out.push({ k: "g" + a.id, known: 1, id: "p:" + a.bossName, name: a.bossName, spec: { ped: a.boss }, rows: [["Leads", a.name], n > 0 ? ["Holds", n + (n > 1 ? " districts" : " district")] : null, w ? ["At war with", w.name] : null], warn: "Nobody has testified" }); }
    return out;
  }
  function tape(c, y, t) { c.save(); c.beginPath(); c.rect(0, y, W, 15); c.clip(); c.fillStyle = YEL; c.fillRect(0, y, W, 15); c.fillStyle = "#15161a"; const o = t * 14 % 34; for (let x = -34; x < W + 34; x += 34) { c.beginPath(); c.moveTo(x + o, y + 15); c.lineTo(x + o + 12, y); c.lineTo(x + o + 27, y); c.lineTo(x + o + 15, y + 15); c.closePath(); c.fill(); } c.restore(); }
  // (their pictures are taken one after the other while the first is shown)
  function* casefiles(e) { CB.L = CB.L.length ? CB.L : files(); yield; for (const q of CB.L) if (q.id && !q.masked) { K.face(q.id, q.spec); yield; } }
  function* casebook(c, e) {
    if (e.t - CB.t > 2 || e.t < CB.t) { CB.t = e.t; const was = CB.L[CB.i] && CB.L[CB.i].k; CB.L = files(); const i = CB.L.findIndex(function (q) { return q.k === was; }); CB.i = i >= 0 ? i : 0; if (i < 0) CB.since = e.t; yield; yield* casefiles(e); }
    if (CB.L.length > 1 && e.t - CB.since > 10) { CB.i = (CB.i + 1) % CB.L.length; CB.since = e.t; }
    const q = CB.L[CB.i], a = e.t - CB.since, p = K.ease(a / 0.5);
    const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#22252c"); bg.addColorStop(1, "#0d0f13"); c.fillStyle = bg; c.fillRect(0, 0, W, H);
    if (!q) {
      const P = CBZ.player && CBZ.player.pos, n = P && Air().name(P.x, P.z); if (P) yield* Air().strokes(c, 0, 0, W, H, { x: P.x, z: P.z, r: 150, az: e.t * 0.04, h: 120, t: e.t, live: true }); c.fillStyle = "rgba(10,11,14,.62)"; c.fillRect(0, 0, W, H); K.font(c, 800, 40); K.words(c, "Nobody's wanted today", W / 2, 168, "#fff", "center"); K.font(c, 600, 20); K.words(c, n ? "All quiet in " + n : "All quiet", W / 2, 206, "#cfd3da", "center");
    } else if (q.open) {
      const s = q.s; yield* overPlace(c, 0, 0, W, H, s, e, 95); const sp = s.at && Air().spot(s.at.x, s.at.z, 1.5); yield; const gr = c.createLinearGradient(0, 0, W * 0.75, 0); gr.addColorStop(0, "rgba(8,9,12,.92)"); gr.addColorStop(0.55, "rgba(8,9,12,.7)"); gr.addColorStop(1, "rgba(8,9,12,0)"); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      if (sp) { const r = 20 + 5 * Math.sin(e.t * 3); c.strokeStyle = YEL; c.lineWidth = 3; c.beginPath(); c.arc(sp[0], sp[1], r, 0, 6.2832); c.stroke(); }
      c.save(); c.translate((1 - p) * -40, 0); c.globalAlpha = p; c.fillStyle = YEL; c.fillRect(28, 78, 118, 25); K.font(c, 800, 17); K.words(c, "WHO DID IT?", 38, 91.5, "#15161a"); K.font(c, 800, 33); let y = 128; K.wrap(c, say(s.h), 330, 3).forEach(function (l) { K.words(c, l, 28, y + 4); y += 36; }); K.font(c, 600, 19); if (s.sub) K.wrap(c, say(s.sub), 320, 2).forEach(function (l) { K.words(c, l, 28, y + 6, "#d5d8de"); y += 24; }); K.words(c, [ago(s), placeName(s)].filter(Boolean).join(", "), 28, y + 10, YEL); c.restore();
      foot(c, "Were you there? Tell the police", e);
    } else {
      // his file: the picture taken in the booth, and what is known
      const f = K.face(q.id, q.spec), x = 30 + (1 - p) * -30, y = 66, w = 206, h = 232; c.save(); c.globalAlpha = p; c.fillStyle = "#f4f1e8"; c.fillRect(x - 6, y - 6, w + 12, h + 12); const wl = c.createLinearGradient(0, y, 0, y + h); wl.addColorStop(0, "#8f979f"); wl.addColorStop(1, "#5d656d"); c.fillStyle = wl; c.fillRect(x, y, w, h); c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < 8; i++) { c.moveTo(x, y + h * i / 8); c.lineTo(x + w, y + h * i / 8); } c.stroke();
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); if (f && !q.masked) c.drawImage(f, x - 6, y + h - (w + 12) * f.height / f.width, w + 12, (w + 12) * f.height / f.width); else { c.fillStyle = "#1a1d22"; c.beginPath(); c.ellipse(x + w / 2, y + h * 0.42, w * 0.2, h * 0.23, 0, 0, 6.2832); c.fill(); c.beginPath(); c.moveTo(x + w * 0.1, y + h); c.quadraticCurveTo(x + w * 0.14, y + h * 0.72, x + w * 0.5, y + h * 0.7); c.quadraticCurveTo(x + w * 0.86, y + h * 0.72, x + w * 0.9, y + h); c.closePath(); c.fill(); if (q.masked) { K.font(c, 700, 17); K.words(c, "Wore a mask", x + w / 2, y + h * 0.44, "#e9e6dc", "center"); } } c.restore();
      if (q.wanted) { c.fillStyle = "#c4161d"; c.fillRect(x - 6, y + h - 32, w + 12, 38); K.font(c, 800, 27); K.words(c, "WANTED", x + w / 2, y + h - 12, "#fff", "center"); } c.restore(); yield;
      const X = 264; let Y = 84; c.save(); c.globalAlpha = K.ease((a - 0.2) / 0.5); K.font(c, 700, 17); K.words(c, q.wanted ? "Wanted by the police" : "Known to the police", X, Y - 4, YEL); Y += 28; const nm = K.fit(c, q.name, W - X - 26, 800, 38, 24); K.words(c, nm.s, X, Y); Y += 36;
      for (const r of q.rows) { if (!r) continue; K.font(c, 600, 16); K.words(c, r[0], X, Y, "#a4abb6"); const v = K.fit(c, r[1], W - X - 134, 700, 20, 14); K.words(c, v.s, X + 108, Y); Y += 28; }
      if (q.price > 0) { Y += 4; c.fillStyle = YEL; c.fillRect(X, Y - 13, W - X - 26, 38); K.font(c, 700, 18); K.words(c, "On his head", X + 12, Y + 6.5, "#15161a"); K.font(c, 800, 28); K.words(c, cash(q.price), W - 38, Y + 7, "#15161a", "right"); } c.restore();
      foot(c, q.warn, e);
    }
    yield; tape(c, 0, e.t); c.fillStyle = "#15161a"; c.fillRect(0, 15, W, 32); K.font(c, 800, 21); K.words(c, "CASEBOOK", 28, 32, YEL); K.font(c, 700, 17); K.words(c, K.clock(e.hour), W - 28, 32, "#fff", "right"); if (CB.L.length > 1) for (let i = 0; i < CB.L.length; i++) { c.fillStyle = i === CB.i ? YEL : "rgba(255,255,255,.25)"; c.fillRect(138 + i * 18, 30, 13, 4); }
  }
  function foot(c, s, e) { c.fillStyle = "#15161a"; c.fillRect(0, H - 40, W, 40); c.fillStyle = YEL; c.fillRect(0, H - 40, W, 2); K.font(c, 700, 19); K.words(c, s, 28, H - 19); }
  TV.channel({ id: "wanted", no: 4, name: "Casebook", hue: "#6b5806", fps: 6, fpsPhone: 4, back: "six", on: function (h) { return h >= 6 || h < 2; }, paint: casebook, warm: casefiles, sound: function () { return "talk:m"; } });

  /* ========================================================================
     ON EVERY CHANNEL: the President speaks; the votes are counted
     ======================================================================== */
  function* address(c, L, e) {
    const S = L.spec, desk = S.set === "desk", d = day();
    // the hangings behind him, in folds
    c.drawImage(K.still("hangings" + desk, W, H, function (c) {
      const q = c.createLinearGradient(0, 0, 0, H); if (desk) { q.addColorStop(0, "#6b4f2a"); q.addColorStop(1, "#2e2110"); } else { q.addColorStop(0, "#1a3568"); q.addColorStop(1, "#0a1838"); } c.fillStyle = q; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 20; i++) { const x = i * 33, f = c.createLinearGradient(x, 0, x + 33, 0); f.addColorStop(0, "rgba(0,0,0,.24)"); f.addColorStop(0.4, "rgba(255,255,255,.08)"); f.addColorStop(1, "rgba(0,0,0,.24)"); c.fillStyle = f; c.fillRect(x, 0, 33, H); }
    }), 0, 0);
    yield;
    if (desk) { c.fillStyle = d > 0.5 ? "#a8cdea" : "#101a36"; c.fillRect(236, 24, 168, 170); c.strokeStyle = "#e9dfc6"; c.lineWidth = 8; c.strokeRect(236, 24, 168, 170); c.lineWidth = 4; c.beginPath(); c.moveTo(320, 24); c.lineTo(320, 194); c.moveTo(236, 109); c.lineTo(404, 109); c.stroke(); }
    for (const s of [0, 1]) { const x = s ? 470 : 64; c.fillStyle = "#c9a44a"; c.fillRect(x + (s ? 108 : -6), 26, 5, 220); c.beginPath(); c.arc(x + (s ? 110.5 : -3.5), 24, 7, 0, 6.2832); c.fill(); K.flag(c, S.flag, x, 36, 106, 170); }
    const you = CBZ.city && CBZ.city.playerActor || CBZ.player, f = S.who && you ? K.face("address", { ped: you, rig: CBZ.playerChar }, { w: 300, h: 340 }) : null, talk = e.t - L.lineAt < 4, b = talk ? Math.sin(e.t * 5.3) * 1.2 : 0;
    if (f) c.drawImage(f, W / 2 - 122, 12 + b, 244, 244 * f.height / f.width);
    yield;
    // the lectern with the seal, or the desk
    const wd = c.createLinearGradient(0, 214, 0, 270); wd.addColorStop(0, "#7a4b24"); wd.addColorStop(1, "#3b220e"); c.fillStyle = wd; if (desk) c.fillRect(70, 222, 500, 60); else { c.beginPath(); c.moveTo(226, 216); c.lineTo(414, 216); c.lineTo(402, 300); c.lineTo(238, 300); c.closePath(); c.fill(); c.fillStyle = "#c9a44a"; c.beginPath(); c.arc(320, 246, 24, 0, 6.2832); c.fill(); c.fillStyle = "#14305f"; c.beginPath(); c.arc(320, 246, 20, 0, 6.2832); c.fill(); }
    c.strokeStyle = "#1a1b1f"; c.lineWidth = 3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(320 + s * 34, 220); c.quadraticCurveTo(320 + s * 30, 196, 320 + s * 14, 190); c.stroke(); }
    c.fillStyle = RED; c.fillRect(22, 20, 48, 25); K.font(c, 800, 16); K.words(c, "LIVE", 46, 33, "#fff", "center"); c.fillStyle = "rgba(8,18,42,.86)"; K.font(c, 700, 16); const tt = "On every channel"; c.fillRect(70, 20, c.measureText(tt).width + 22, 25); K.words(c, tt, 81, 33);
    c.fillStyle = "rgba(250,251,253,.97)"; c.fillRect(22, 262, W - 44, 44); c.fillStyle = "#b08a34"; c.fillRect(22, 262, 6, 44); const h = S.line ? "“" + News().text.short(S.line, 62) + "”" : S.title || "Address to the nation", z = K.fit(c, h, W - 84, 700, 26, 16); K.words(c, z.s, 42, 285, INK); c.fillStyle = "rgba(8,18,42,.95)"; c.fillRect(22, 306, W - 44, 26); K.font(c, 700, 17); K.words(c, S.who || "The President", 42, 319.5); K.font(c, 600, 16); K.words(c, desk ? "From his office" : "From the press room", W - 40, 319.5, "#b9c6de", "right");
  }
  function results(c, L, e) {
    const S = L.spec, A = S.a || { name: "?", pct: 0, won: 0 }, B = S.b || { name: "?", pct: 0, won: 0 }, CA = S.aColor || "#2f6fd6", CB1 = S.bColor || "#d23b3b", q = c.createLinearGradient(0, 0, W, H); q.addColorStop(0, "#132a5a"); q.addColorStop(1, "#070f24"); c.fillStyle = q; c.fillRect(0, 0, W, H);
    K.font(c, 800, 26); K.words(c, say(S.title || "Election night"), 28, 36); K.font(c, 700, 18); K.words(c, K.clock(e.hour), W - 28, 36, "#c9d6ee", "right");
    const row = function (y, P, col, lead) { c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(28, y, W - 56, 52); c.fillStyle = col; c.fillRect(28, y, 7, 52); const v = Math.max(0, Math.min(100, +P.pct || 0)); c.fillRect(270, y + 15, 250 * v / 100, 22); c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1; c.strokeRect(270, y + 15, 250, 22); const n = K.fit(c, say(P.name), 218, 800, 23, 15); K.words(c, n.s, 48, y + 20); K.font(c, 600, 15); K.words(c, (P.won | 0) + " won", 48, y + 40, "#b9c6de"); K.font(c, 800, 30); K.words(c, Math.round(v) + "%", W - 40, y + 27, lead ? "#fff" : "#c9d6ee", "right"); };
    row(58, A, CA, A.pct >= B.pct); row(116, B, CB1, B.pct > A.pct);
    const D = S.districts || [], n = 4, w = (W - 56 - 18) / n; for (let i = 0; i < D.length && i < 12; i++) { const d = D[i], x = 28 + (i % n) * (w + 6), y = 180 + Math.floor(i / n) * 28; c.fillStyle = d.called ? (d.a >= d.b ? CA : CB1) : "rgba(255,255,255,.1)"; c.fillRect(x, y, w, 23); const t = K.fit(c, say(d.name), w - 14, 700, 15, 11); K.words(c, t.s, x + 8, y + 12, d.called ? "#fff" : "#9fb0cf"); }
    c.fillStyle = S.call ? RED : "#1450a8"; c.fillRect(22, 272, 122, 24); K.font(c, 800, 16); K.words(c, S.call ? "DECIDED" : "COUNTING", 34, 285); c.fillStyle = "rgba(250,251,253,.97)"; c.fillRect(22, 296, W - 44, 38); const u = K.fit(c, S.call ? say(S.call).toLowerCase().replace(/\b[a-z]/g, function (z) { return z.toUpperCase(); }) : say(S.line || S.reporting || "Votes are being counted"), W - 80, 800, 25, 15); K.words(c, u.s, 40, 316, INK);
  }
  TV.paintLive = function (c, L, e) { if (!L.spec) return null; return L.spec.kind === "results" ? results(c, L, e) : address(c, L, e); };
  TV._channels = { files: files, subject: subject, outlook: outlook, temp: temp, news: ND, who: whoOf };
})();
