/* ============================================================
   city/horse_papers.js: CBZ.horsePapers, WHAT YOUR HORSE IS CALLED.

   A horse you buy, adopt or catch comes with a sheet of paper
   (city/paper.js), and the line for its name is empty until you write on
   it: the letters go down in pen as you type them. Under it the breed, the
   colour, what it has won, and the racing colours you ride in, drawn as a
   programme draws them: tap the jacket, the sleeves, the cap or the device
   for the next one. From the same sheet it is entered in a race
   (CBZ.derby.office, wherever you stand: the secretary has a telephone).

     CBZ.horsePapers.open(id, { fresh })    fresh: the pen is already on the line
     CBZ.horsePapers.clean(text)            what a horse may be called
     CBZ.horsePapers.silks(ctx, s, x, y, h) the colours, flat, on any canvas
     CBZ.horsePapers.COLOURS                [name, hex]
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || typeof document === "undefined") return;
  const S = () => CBZ.stable, note = (s, t) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 3); };
  const COLOURS = [["Red", 0xb3202c], ["Royal blue", 0x1c4aa0], ["Yellow", 0xf2c81e], ["Green", 0x1f7a3d], ["White", 0xf4f1e6], ["Black", 0x141414], ["Orange", 0xe86a17], ["Pink", 0xe98bb0], ["Purple", 0x5c2a86], ["Turquoise", 0x1fa3b0], ["Maroon", 0x7a1626], ["Light blue", 0x9ec7e8], ["Navy", 0x14213d], ["Chocolate", 0x4a2c1b], ["Lime", 0x8fc93a], ["Grey", 0x8c9196]];
  const DEVICE = [["Plain", "plain"], ["Hoops", "hoops"], ["Stripes", "stripes"], ["Sash", "sash"], ["Cross sashes", "cross"], ["Diamond", "diamond"], ["Diamonds", "diamonds"], ["Star", "star"], ["Chevron", "chevron"], ["Chevrons", "chevrons"], ["Halves", "halves"], ["Quarters", "quarters"], ["Braces", "braces"], ["Seams", "seams"], ["Spots", "spots"]];
  const css = (h) => "#" + ("000000" + (h >>> 0).toString(16)).slice(-6), cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const clean = (s) => String(s || "").replace(/[^\p{L}\p{N} '’.\-&!]/gu, "").replace(/\s+/g, " ").replace(/^\s/, "").slice(0, 22);

  // ================================================================ THE COLOURS, AS A PROGRAMME PRINTS THEM
  function silks(c, s, x, y, h) {
    const u = h / 100, ac = css(s.accent != null ? s.accent : s.trim), poly = (P) => { c.beginPath(); P.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); };
    c.save(); c.translate(x, y); c.scale(u, u); c.lineJoin = "round"; c.strokeStyle = "#26231d"; c.lineWidth = 1.6; const k = s.pattern || "plain";
    // arms first: the body is laid over them
    for (const m of [-1, 1]) {
      const A = [[50 + m * 17, 33], [50 + m * 27, 37], [50 + m * 40, 72], [50 + m * 30, 77], [50 + m * 18, 52]]; c.save(); poly(A); c.fillStyle = css(s.sleeves); c.fill(); c.clip(); c.fillStyle = ac; c.strokeStyle = ac;
      if (k === "hoops" || k === "chevrons") for (let i = 0; i < 3; i++) { c.lineWidth = 5; c.beginPath(); c.moveTo(50 + m * (14 + i * 4), 47 + i * 12); c.lineTo(50 + m * (36 + i * 5), 38 + i * 12); c.stroke(); }
      else if (k === "seams") { c.lineWidth = 5; c.beginPath(); c.moveTo(50 + m * 20, 32); c.lineTo(50 + m * 36, 78); c.stroke(); }
      else if (k === "diamonds" || k === "spots") for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(50 + m * (26 + i * 7), 48 + i * 17, 4, 0, 7); c.fill(); }
      c.restore(); poly(A); c.strokeStyle = "#26231d"; c.lineWidth = 1.6; c.stroke();
    }
    const B = [[39, 29], [61, 29], [71, 35], [68, 86], [32, 86], [29, 35]]; c.save(); poly(B); c.fillStyle = css(s.body); c.fill(); c.clip(); c.fillStyle = ac; c.strokeStyle = ac;
    const X = 29, W = 42, Y = 29, H = 57, F = (P) => { poly(P.map((p) => [X + p[0] * W, Y + p[1] * H])); c.fill(); };
    if (k === "hoops") for (let i = 0; i < 4; i++) c.fillRect(X, Y + 5 + i * 14, W, 7);
    else if (k === "stripes") for (let i = 0; i < 4; i++) c.fillRect(X + 2 + i * 11, Y, 5.5, H);
    else if (k === "sash") F([[0, .04], [.22, 0], [1, .78], [1, 1], [.8, 1]]);
    else if (k === "cross") { F([[0, 0], [.2, 0], [1, .86], [1, 1], [.8, 1], [0, .14]]); F([[1, 0], [.8, 0], [0, .86], [0, 1], [.2, 1], [1, .14]]); }
    else if (k === "diamond") F([[.5, .16], [.86, .5], [.5, .84], [.14, .5]]);
    else if (k === "diamonds") for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) { const a = (q + (r % 2 ? .5 : 0)) / 2.5 + .08, b = .12 + r * .25; F([[a, b - .12], [a + .15, b], [a, b + .12], [a - .15, b]]); }
    else if (k === "star") { const P = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? .15 : .36, a = i * PI / 5; P.push([.5 + Math.sin(a) * r, .5 - Math.cos(a) * r * W / H]); } F(P); }
    else if (k === "chevron" || k === "chevrons") for (let i = 0; i < (k === "chevron" ? 1 : 3); i++) { const b = (k === "chevron" ? .28 : .06) + i * .27; F([[0, b], [.5, b + .2], [1, b], [1, b + .14], [.5, b + .34], [0, b + .14]]); }
    else if (k === "halves") c.fillRect(X + W / 2, Y, W / 2, H);
    else if (k === "quarters") { c.fillRect(X + W / 2, Y, W / 2, H / 2); c.fillRect(X, Y + H / 2, W / 2, H / 2); }
    else if (k === "braces") { c.fillRect(X + 8, Y, 6, H); c.fillRect(X + W - 14, Y, 6, H); }
    else if (k === "seams") c.fillRect(X + W / 2 - 3, Y, 6, H);
    else if (k === "spots") for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) { c.beginPath(); c.arc(X + (q + (r % 2 ? .75 : .25)) * W / 3, Y + 7 + r * 14, 3.6, 0, 7); c.fill(); }
    c.restore(); poly(B); c.stroke();
    // the cap, and its peak
    c.beginPath(); c.arc(50, 19, 12.5, PI, 0); c.closePath(); c.fillStyle = css(s.cap); c.fill(); c.stroke(); c.beginPath(); c.moveTo(37, 19); c.quadraticCurveTo(50, 28, 67, 21); c.lineTo(62, 18.5); c.lineTo(37, 19); c.closePath(); c.fillStyle = css(s.cap); c.fill(); c.stroke();
    c.restore();
  }
  const PI = Math.PI;

  // ================================================================ THE SHEET
  let id = 0, text = "", writing = false, box = null, blink = 0, lit = true, fresh = false;
  const mine = () => (id && S() ? S().get(id) : null), up = () => !!(id && CBZ.cityPaper && CBZ.cityPaper.isUp("horsepapers"));
  function suit(h) { const D = CBZ.derby; if (!h.silks) h.silks = D && D.silksOf ? D.silksOf(h) : { body: 0xb3202c, sleeves: 0xf4f1e6, cap: 0xb3202c, pattern: "plain" }; if (h.silks.accent == null) h.silks.accent = h.silks.trim != null ? h.silks.trim : 0xf4f1e6; return h.silks; }
  const at = (hex) => { let b = 0, bd = 1e9; COLOURS.forEach((q, i) => { let d = 0; for (const s of [16, 8, 0]) d += Math.abs(((q[1] >> s) & 255) - ((hex >> s) & 255)); if (d < bd) { bd = d; b = i; } }); return b; };
  function turn(part) {
    const h = mine(); if (!h) return; stop(); const s = suit(h);
    if (part === "pattern") { const i = DEVICE.findIndex((q) => q[1] === s.pattern); s.pattern = DEVICE[(i + 1) % DEVICE.length][1]; if (s.pattern !== "plain" && s.accent === s.body) s.accent = s.body === 0xf4f1e6 ? 0x1c4aa0 : 0xf4f1e6; }
    else s[part] = COLOURS[(at(s[part]) + 1) % COLOURS.length][1];
    S().keep(); if (CBZ.sfx) try { CBZ.sfx("click"); } catch (e) {} draw();
  }
  const runs = (h) => h.breed !== "pony" && !(h.wild > .3);
  function draw() {
    const h = mine(), P = CBZ.cityPaper; if (!h || !P) return false; const B = S().breed(h.breed), s = suit(h), R = h.race, D = CBZ.derby, e = D && D.day && CBZ.courses && CBZ.courses.horse ? D.state("horse") : null, inn = e && e.mine && e.mine.rec === h.id;
    const sex = h.sex === "mare" && h.age < 4 ? "filly" : h.sex === "stallion" && h.age < 4 ? "colt" : h.sex, L = [];
    L.push({ k: "NAME", v: writing ? text : h.name, ghost: writing && !text ? h.name : "", pen: true, caret: writing && lit, tap: write });
    L.push({ k: "BREED", v: B.name + " " + sex + ", " + h.age }, { k: "COLOR", v: cap(String(h.coat).replace(/_/g, " ").replace("grey", "gray")) + (h.marks && h.marks.face ? ", " + h.marks.face : "") }, { k: "RACING", v: R.starts ? R.starts + (R.starts === 1 ? " start, " : " starts, ") + R.wins + (R.wins === 1 ? " win, " : " wins, ") + usd(R.earned) : "Never run" });
    if (runs(h)) L.push({ art: { h: 214, draw: function (c, x, y, w, _h, hit) {
      c.fillStyle = "#6a6458"; c.font = "600 20px Helvetica, Arial, sans-serif"; c.textAlign = "left"; c.fillText("YOUR COLORS", x, y + 20); silks(c, s, x - 14, y + 30, 184); c.textBaseline = "middle"; const X = x + 190, name = (v) => COLOURS[at(v)][0];
      [["Jacket", "body", name(s.body)], ["Sleeves", "sleeves", name(s.sleeves)], ["Cap", "cap", name(s.cap)], ["Pattern", "pattern", (DEVICE.find((q) => q[1] === s.pattern) || DEVICE[0])[0]]].concat(s.pattern === "plain" ? [] : [["Second color", "accent", name(s.accent)]]).forEach(function (q, i) {
        const Y = y + 36 + i * 36; c.fillStyle = "#6a6458"; c.font = "500 18px Helvetica, Arial, sans-serif"; c.textAlign = "left"; c.fillText(q[0], X, Y); c.textAlign = "right"; c.fillStyle = "#1b3fa8"; c.font = "600 21px 'Courier New', Courier, monospace"; c.fillText(q[2], x + w, Y);
        if (q[1] !== "pattern") { c.fillStyle = css(s[q[1]]); c.fillRect(x + w - 190, Y - 9, 18, 18); c.strokeStyle = "#26231d"; c.lineWidth = 1.4; c.strokeRect(x + w - 190, Y - 9, 18, 18); }
        hit(X - 8, Y - 18, x + w + 8, Y + 18, () => turn(q[1])); }); } } });
    if (!writing) { if (runs(h) && CBZ.courses && CBZ.courses.horse && D) L.push(inn ? { text: "In the next race at " + CBZ.courses.horse.name + ".", italic: true } : { btn: "ENTER IN A RACE", tap: race }); else if (h.wild > .3) L.push({ text: "Too wild to race yet.", italic: true, dim: true }); }
    return P.show({ key: "horsepapers", org: "Registry of Horses", title: "PAPERS", ink: "#2f4a35", tone: "#f4efdf", lines: L, sticky: true, foot: writing ? "Enter when it is right." : fresh ? "Sign it and " + (h.sex === "mare" ? "she" : "he") + " is yours." : "", sign: fresh ? { label: "Owner", tap: writing ? null : done } : { label: "Owner", scribble: true }, onClose: () => { stop(true); id = 0; } });
  }

  // ---------------------------------------------------------------- the pen: a real field, out of sight, so a phone brings up its keys
  function field() {
    if (box) return box; box = document.createElement("input"); box.type = "text"; box.maxLength = 22; box.autocomplete = "off"; box.spellcheck = false; box.setAttribute("autocapitalize", "words"); box.setAttribute("aria-label", "Name of the horse");
    box.style.cssText = "position:fixed;left:50%;top:38%;width:2px;height:22px;opacity:0;border:0;padding:0;font-size:16px;z-index:5;pointer-events:none";
    box.addEventListener("input", function () { const v = clean(box.value); if (v !== box.value) box.value = v; text = v; lit = true; blink = 0; draw(); });
    box.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape" || e.key === "Tab") { e.preventDefault(); if (e.key === "Escape") text = ""; stop(); } });
    box.addEventListener("keyup", (e) => e.stopPropagation()); box.addEventListener("blur", () => { if (writing) stop(); });
    document.body.appendChild(box); return box;
  }
  function write() {
    const h = mine(); if (!h || writing) return; writing = true; text = fresh || /^No\. /.test(h.name) ? "" : h.name; lit = true; blink = 0; const K = CBZ.keys; if (K) for (const k in K) K[k] = false;
    const f = field(); f.value = text; draw(); f.focus({ preventScroll: true }); try { f.setSelectionRange(text.length, text.length); } catch (e) {}
  }
  function stop(quiet) {
    if (!writing) return; writing = false; if (box) box.blur(); const h = mine(), n = clean(text).trim();
    if (h && n && n !== h.name) { h.name = n; S().rename(h.id, n); } if (!quiet) draw();
  }
  function done() { const h = mine(); stop(true); if (CBZ.cityPaper) CBZ.cityPaper.down("horsepapers"); if (h && fresh) { fresh = false; note(h.name + " is yours.", 4); if (CBZ.sfx) try { CBZ.sfx("coin"); } catch (e) {} } }
  function race() { const h = mine(); if (!h) return; done(); CBZ.derby.office("horse", null, h.id); }
  function open(hid, o) { const h = S() && S().get(hid); if (!h) return false; wire(); id = h.id; fresh = !!(o && o.fresh); writing = false; if (!draw()) { id = 0; return false; } if (fresh) write(); return true; }

  // ---------------------------------------------------------------- the same things as verbs, for a keyboard
  const tok = { x: 0, z: 0, pos: { x: 0, y: 1.3, z: 0 } }; let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true; const V = CBZ.cityVerbWord, asIs = (s) => { if (V && V.keep) V.keep(s); return s; }, opt = (oid, prio, label, fn, can) => ({ id: "papers-" + oid, prio: prio, forceYes: true, campaignSafe: true, label: () => asIs(label), canShow: () => up() && !writing && (!can || can()), onSelect: fn }), r = () => { const h = mine(); return !!h && runs(h); };
    I.registerZone({ id: "horsepapers", thumb: true, look: false, kind: "horsepapers", prio: 60, islands: true, layers: ["ped:slip"],
      find: function (px, pz) { const P = CBZ.player; if (!up() || writing || !P || !P.pos || Math.hypot(px - P.pos.x, pz - P.pos.z) > 2.5) return null; const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw); tok.x = tok.pos.x = P.pos.x + fx * 1.4 + fz * .55; tok.z = tok.pos.z = P.pos.z + fz * 1.4 - fx * .55; tok.pos.y = (P.pos.y || 0) + 1.35; return tok; },
      options: [opt("sign", 9.5, "Sign", done, () => fresh), opt("race", 9, "Enter in a race", race, () => r() && !!(CBZ.courses && CBZ.courses.horse)), opt("name", 8.5, "Change the name", write), opt("body", 7, "Next jacket", () => turn("body"), r), opt("sleeves", 6.5, "Next sleeves", () => turn("sleeves"), r), opt("cap", 6, "Next cap", () => turn("cap"), r), opt("pattern", 5.5, "Next pattern", () => turn("pattern"), r), opt("accent", 5, "Next second color", () => turn("accent"), () => r() && suit(mine()).pattern !== "plain"), opt("away", 4, "Put it away", done, () => !fresh)] });
    if (I.describe) I.describe("horsepapers", () => { const h = mine(); return { label: h ? h.name : "Papers" }; });
  }
  if (CBZ.onAlways) CBZ.onAlways(46.85, function (dt) { if (!writing) return; if (!up()) { stop(true); return; } blink += dt; if (blink > .5) { blink = 0; lit = !lit; draw(); } });

  CBZ.horsePapers = { open, clean, silks, COLOURS, DEVICE, up, _write: write, _turn: turn, _done: done, _race: race };
})();
