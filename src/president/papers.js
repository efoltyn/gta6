/* ============================================================
   president/papers.js — THE PAGES OF THE PRESIDENT'S BRIEFING BOOK.

   OWNER (2026-10-28): "There's documents on the desk that go down past the
   bottom of the page, and you can't scroll. It shouldn't be a scroll, it
   should be changing pages or something realistic."

   So every page is ONE real page (PAGE_W x PAGE_H, a letter sheet's
   proportions) and everything on it is laid out to fit inside its margins.
   There is no scroll anywhere. A subject that does not fit one page is two
   pages. The book (city/president_book.js) binds them, turns them and puts
   your finger on them; this file only paints.

     brief     the morning: the numbers that matter, the war, the front page
     watch     what the security chief thinks he sees, the sea lanes, the
               weather, the sickness, the oil under the ground
     budget    what the state spends and takes; the boxes are the decisions
     congress  who sits there, what they are about to vote on, the court, the
               campaign, and what you promised by when
     people    the eight kinds of people, what moves them, the angry places
     home      the country's temper and what you can do about it
     trade     every good: made, used, the price; who we buy from and sell to
     cabinet   the five people under you, how loyal, and Fire
     world     the world map; tap a country
     country   the country you picked: who runs it, what he wants, what it
               means to us, and what you can do to it
     table     the papers you could put in front of him today, and what holds
               between you already
     war       the fronts: shells, will, the next attack, and everybody
               else's war
     record    what you did, and what came of it, by date

   The same file says how a matter reaches the room (carry(): who brings it,
   by phone or on foot, what the page in the folder says, what is answered).

   The words are short and real. A box is a decision; nothing is greyed out
   and nothing is locked: what you can afford and who obeys decide what
   happens after you tick it.

   Canvas only, no THREE, no DOM beyond the canvas it is handed.
   PUBLIC  CBZ.presPapers = { PAGE_W, PAGE_H, MARGIN, order(S, me, ui),
     paint(ctx, id, S, me, ui) -> hits[], hit(hits, x, y), fmtBn, fmtPct,
     actions(S, me, t), carry(S, me, m), caller(S, me, m), why(r), outcome(r),
     isCall, callerName }
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};

  const PAGE_W = 768, PAGE_H = 1024, MARGIN = 56;
  const R = PAGE_W - MARGIN, B = PAGE_H - MARGIN;           // the right and bottom margins nothing crosses
  const SERIF = "Georgia, 'Times New Roman', serif";
  const MONO = "'Courier New', Courier, monospace";
  const INK = "#1c1d22", INK2 = "#55575f", RED = "#a3201c", BLUE = "#1f3f7a", GREEN = "#2c6a34", PAPER = "#f4f0e4";

  function W() { return CBZ.presWorld; }
  function H() { return CBZ.presHoller; }

  // ------------------------------------------------------------ formatting
  function fmtBn(v) {
    const a = Math.abs(v);
    if (a >= 1000) return (v < 0 ? "-" : "") + "$" + (a / 1000).toFixed(a >= 10000 ? 1 : 2) + " tn";
    return (v < 0 ? "-" : "") + "$" + a.toFixed(a >= 100 ? 0 : 1) + " bn";
  }
  function fmtPct(v, d) { return (v >= 0 ? "" : "-") + Math.abs(v).toFixed(d == null ? 1 : d) + "%"; }
  function fmtQ(g, q) { const v = q * (g.show || 1); return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2); }
  function fmtP(g, p) { const v = p * (g.pshow || 1); return "$" + (v >= 1000 ? Math.round(v).toLocaleString("en-US") : v >= 100 ? v.toFixed(0) : v.toFixed(2)); }

  // ------------------------------------------------------------ paper stock
  let GRAIN = null;
  function grain() {
    if (GRAIN) return GRAIN;
    const c = document.createElement("canvas"); c.width = PAGE_W; c.height = PAGE_H;
    const x = c.getContext("2d");
    x.fillStyle = PAPER; x.fillRect(0, 0, PAGE_W, PAGE_H);
    let s = 12345;
    const rnd = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    x.globalAlpha = 0.05;
    for (let i = 0; i < 1800; i++) { x.fillStyle = rnd() < 0.5 ? "#000" : "#fff"; x.fillRect(rnd() * PAGE_W, rnd() * PAGE_H, 1 + rnd() * 3, 1); }
    x.globalAlpha = 1;
    const g = x.createRadialGradient(PAGE_W / 2, PAGE_H / 2, PAGE_W * 0.35, PAGE_W / 2, PAGE_H / 2, PAGE_H * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(90,70,30,0.10)");
    x.fillStyle = g; x.fillRect(0, 0, PAGE_W, PAGE_H);
    GRAIN = c;
    return c;
  }

  // ------------------------------------------------------------ type
  /* Every line of text goes through T(), which shrinks a line that would run
     past the right margin rather than let it leave the page. */
  function T(x, s, X, Y, size, weight, col, align, family) {
    s = String(s);
    let fs = size;
    const fam = family || SERIF;
    x.font = (weight || "") + " " + fs + "px " + fam;
    const room = align === "right" ? X - MARGIN : align === "center" ? Math.min(X - MARGIN, R - X) * 2 : R - X;
    while (x.measureText(s).width > room && fs > 12) { fs -= 1; x.font = (weight || "") + " " + fs + "px " + fam; }
    x.fillStyle = col || INK; x.textAlign = align || "left"; x.textBaseline = "alphabetic";
    x.fillText(s, X, Y);
  }
  // the same, for a line that has to stop short of something on its right
  function T2(x, s, X, Y, size, right, weight, col) { let fs = size; x.font = (weight || "") + " " + fs + "px " + SERIF; while (x.measureText(s).width > right - X && fs > 13) { fs--; x.font = (weight || "") + " " + fs + "px " + SERIF; } T(x, s, X, Y, fs, weight || "", col || INK); }
  function rule(x, X0, X1, Y, col, wd) { x.strokeStyle = col || INK; x.lineWidth = wd || 2; x.beginPath(); x.moveTo(X0, Y); x.lineTo(X1, Y); x.stroke(); }
  // wrapped text that STOPS at a line limit (the caller gives the room it has)
  function wrap(x, s, X, Y, maxW, lh, size, weight, col, maxLines) {
    x.font = (weight || "") + " " + size + "px " + SERIF; x.fillStyle = col || INK; x.textAlign = "left"; x.textBaseline = "alphabetic";
    const words = String(s).split(" "); let line = "", y = Y, n = 0;
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (x.measureText(t).width > maxW && line) {
        if (maxLines && n + 1 >= maxLines) { x.fillText(line + "…", X, y); return y + lh; }
        x.fillText(line, X, y); line = w; y += lh; n++;
      } else line = t;
    }
    if (line) x.fillText(line, X, y);
    return y + lh;
  }
  // a box you tick: the decision
  function box(hits, x, X, Y, w, h, label, hitData, style) {
    const col = style === "war" ? RED : style === "go" ? GREEN : style === "dim" ? INK2 : BLUE;
    x.save();
    x.fillStyle = style === "on" ? "rgba(31,63,122,0.16)" : "rgba(255,255,255,0.4)";
    x.fillRect(X, Y, w, h);
    x.strokeStyle = col; x.lineWidth = 3; x.strokeRect(X + 1.5, Y + 1.5, w - 3, h - 3);
    if (label === "+" || label === "-") {
      // a plus and a minus drawn, not typed: a glyph this small reads as a speck
      x.lineWidth = 5; x.lineCap = "round"; x.beginPath();
      const cx = X + w / 2, cy = Y + h / 2, r = Math.min(w, h) * 0.24;
      x.moveTo(cx - r, cy); x.lineTo(cx + r, cy);
      if (label === "+") { x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); }
      x.stroke();
    } else {
      let fs = Math.min(30, Math.floor(h * 0.48));
      x.font = "700 " + fs + "px " + SERIF;
      while (x.measureText(label).width > w - 18 && fs > 14) { fs -= 1; x.font = "700 " + fs + "px " + SERIF; }
      x.fillStyle = col; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(label, X + w / 2, Y + h / 2 + 1);
    }
    x.restore();
    if (hitData) hits.push(Object.assign({ x: X, y: Y, w: w, h: h, label: label }, hitData));
  }
  function spark(x, arr, X, Y, w, h, col) {
    if (!arr || arr.length < 2) return;
    let lo = Infinity, hi = -Infinity;
    for (const v of arr) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    x.strokeStyle = col || INK; x.lineWidth = 2.5; x.beginPath();
    arr.forEach(function (v, i) { const px = X + i / (arr.length - 1) * w, py = Y + h - (v - lo) / (hi - lo) * h; if (i) x.lineTo(px, py); else x.moveTo(px, py); });
    x.stroke();
  }
  // the page's head: the heading, a line under it, the date
  function header(x, title, sub, S) {
    x.drawImage(grain(), 0, 0);
    T(x, title, MARGIN, MARGIN + 46, 46, "700", INK);
    if (sub) T2(x, sub, MARGIN, MARGIN + 84, 24, R - 172, "italic", INK2);
    T(x, W().date(S.day).text, R, MARGIN + 84, 22, "", INK2, "right", MONO);
    rule(x, MARGIN, R, MARGIN + 102, INK, 3);
    return MARGIN + 150;
  }
  // a row: label left, value right-aligned on the value column
  const VAL_X = 520;
  function row(x, label, val, Y, col, sub) {
    // the label gives way to the value: it never runs under the number
    x.font = "700 28px " + MONO;
    const vw = x.measureText(String(val)).width;
    let ls = 27;
    x.font = ls + "px " + SERIF;
    while (ls > 15 && MARGIN + x.measureText(label).width + 18 > VAL_X - vw) { ls--; x.font = ls + "px " + SERIF; }
    T(x, label, MARGIN, Y, ls, "", INK2);
    T(x, val, VAL_X, Y, 28, "700", col || INK, "right", MONO);
    if (sub) T(x, sub, VAL_X + 18, Y, 21, "", INK2, "left", MONO);
  }
  function label(x, s, Y, col) { T(x, s, MARGIN, Y, 19, "700", col || INK2, "left", MONO); }
  // one line of plain type; the next baseline comes back
  function say(x, s, Y, o) { o = o || {}; T(x, s, o.x || MARGIN, Y, o.size || 24, o.w || "", o.col || INK, "left"); return Y + (o.lh || 36); }
  // boxes two by two from the bottom of the page up; the y of the first row comes back
  function boxes(x, hits, L, bottom, bh) {
    L = L.filter(Boolean).slice(0, 8); if (!L.length) return bottom;
    bh = bh || 52; const rows = Math.ceil(L.length / 2), bw = (R - MARGIN - 16) / 2, y0 = bottom - rows * (bh + 10) + 10;
    L.forEach(function (o, i) { box(hits, x, MARGIN + (i % 2) * (bw + 16), y0 + Math.floor(i / 2) * (bh + 10), bw, bh, o.l, o.go ? { go: o.go } : { act: o.a }, o.s); });
    return y0;
  }
  function cap(s) { return H().cap1(s); }
  function inDays(n) { return n <= 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"; }
  function month(d) { const t = W().date(d).text.split(" "); return t[1] + " " + t[2]; }
  function footer(x, n, of) { T(x, n + " / " + of, PAGE_W / 2, PAGE_H - 26, 18, "", INK2, "center", MONO); }

  // ============================================================ THE BRIEF
  function brief(x, hits, S, me, ui) {
    const c = S.c[me], PW = W(), h = H();
    let y = header(x, "The Daily Brief", c.name, S);
    const g = (c.growth || 0) * 100;
    row(x, "Approval", fmtPct(c.approval, 0), y, c.approval < 40 ? RED : INK); spark(x, c.hist && c.hist.a, VAL_X + 24, y - 30, 150, 34, INK); y += 46;
    row(x, "The economy", (g >= 0 ? "+" : "") + g.toFixed(1) + "%", y, g < 0 ? RED : INK, "a year"); y += 46;
    row(x, "Out of work", fmtPct(c.u), y, c.u > Math.max(9, (c.uHab || 0) + 2) ? RED : INK); y += 46;
    row(x, "Prices", fmtPct(c.infl), y, c.infl > Math.max(6, (c.inflHab || 0) + 2) ? RED : INK, "a year"); y += 46;
    if (c.count) { row(x, "The vote", "counting", y, RED); y += 46; }
    else if (c.elections) { const d = c.nextElection - S.day, v = PW.voteShare ? PW.voteShare(S, c) : 50; row(x, "The vote", d > 0 ? d + " days" : "today", y, v < 50 ? RED : INK, "polling " + Math.round(v) + "%"); y += 46; }
    rule(x, MARGIN, R, y - 18, INK2, 1); y += 24;
    // the wars, and the armies that have not come over yet
    if (c.war.length) {
      label(x, "AT WAR", y, RED); y += 36;
      c.war.slice(0, 2).forEach(function (e) {
        const E = S.c[e];
        const held = S.p.filter(function (p) { return p.owner === me && p.ctl === e; }).length;
        const took = S.p.filter(function (p) { return p.owner === e && p.ctl === me; }).length;
        y = say(x, E.name + ".  " + (took ? "We hold " + took + " of their cities. " : "") + (held ? "They hold " + held + " of ours." : took ? "" : "Neither side has gained any ground."), y);
      });
    } else y = say(x, "At peace.", y, { w: "italic", col: INK2 });
    S.c.filter(function (o) { return o.alive && o.mob && o.mob.t === me; }).slice(0, 2).forEach(function (o) { y = say(x, cap(h.the(S, o.id)) + " has had troops on our border for " + Math.max(1, S.day - o.mob.day) + " days.", y, { w: "700", col: RED }); });
    if (c.mob) y = say(x, "Our army is at the border with " + h.the(S, c.mob.t) + ".", y, { w: "700" });
    { const Rm = PW.realm(S, me); if (Rm.conquered > 0) y = say(x, "Ours: " + Rm.cities + " cities. Conquered " + Rm.conquered + " of " + Rm.rivals + ".", y, { w: "700", col: GREEN }); }
    rule(x, MARGIN, R, y - 14, INK2, 1); y += 28;
    // the front page: the biggest things of the last fortnight, each with its day
    label(x, "THE PAPERS", y); y += 40;
    const news = h.headlines(S, me, 9, 14);
    if (!news.length) say(x, "Nothing new today.", y, { w: "italic", col: INK2 });
    for (let i = 0; i < news.length && y < B - 34; i++) {
      const d = W().date(news[i].d).text.split(" ");
      T(x, d[0] + " " + d[1], MARGIN, y, 17, "", INK2, "left", MONO);
      y = wrap(x, news[i].text, MARGIN + 86, y, R - MARGIN - 86, 30, 24, i ? "" : "700", INK, 2) + 10;
    }
  }

  // ============================================================ THE WATCH
  function watch(x, hits, S, me, ui) {
    const c = S.c[me], PW = W(), h = H();
    let y = header(x, "The Watch", "What our intelligence says", S);
    const word = function (q) { return q > 0.8 ? "Near certain." : q > 0.62 ? "Fairly sure." : "A guess."; };
    // what to do about it, at the foot of the page
    const acts = [], shut = (S.lanes || []).filter(function (l) { return l.open < 0.9; }).sort(function (a, b) { return a.open - b.open; });
    if (shut.length) acts.push({ l: "Navy to " + h.laneName(shut[0].id).replace(/^the (Strait of )?/, ""), a: { type: "escort", l: shut[0].id }, s: "war" });
    const st = (S.storm || []).filter(function (q) { return q.c === me && !q.clear && q.due > S.day; })[0];
    if (st) acts.push({ l: "Clear " + S.p[st.p].name, a: { type: "evacuate", p: st.p }, s: "war" });
    if (c.spr && c.spr.days > 1) acts.push(c.spr.out > 0 ? { l: "Close the oil reserve", a: { type: "reserve", on: 0 } } : { l: "Open the oil reserve", a: { type: "reserve", on: 1 } });
    if (S.flu && S.flu.named) acts.push(c.shut > 0.1 ? { l: "Open the country", a: { type: "shut", v: 0 }, s: "go" } : { l: "Shut the country", a: { type: "shut", v: 0.8 }, s: "war" });
    if ((S.flu && S.flu.named) || c.door) acts.push(c.door ? { l: "Open the airports", a: { type: "door", on: 0 }, s: "go" } : { l: "Close the airports", a: { type: "door", on: 1 } });
    if (c.gate || (c.hosted || 0) > 0.02) acts.push(c.gate ? { l: "Open the border", a: { type: "gate", on: 0 }, s: "go" } : { l: "Close the border", a: { type: "gate", on: 1 }, s: "war" });
    if (!(c.alert > S.day)) acts.push({ l: "Army on alert", a: { type: "alert" } });
    const end = boxes(x, hits, acts, B - 6) - 16;
    const L = (c.intel || []).slice(-4).reverse();
    label(x, "REPORTS", y - 6); y += 32;
    if (!L.length) y = say(x, "No news yet today.", y, { w: "italic", col: INK2 });
    for (const r of L) {
      if (y > end - 60) break;
      const t = cap(h.the(S, r.t));
      say(x, r.k === "mob" ? t + " has an army at the border with " + (r.u === me ? "our country" : h.the(S, r.u)) + "." : r.k === "weapons" ? t + " has a suspicious site near " + h.pname(S, r.p) + "." : "There's a new disease in " + h.the(S, r.t) + ".", y, { w: "700" });
      const was = S.day - r.day, says = r.k === "mob" ? (r.says ? "They're serious. " : "It's a bluff. ") : r.k === "weapons" ? (r.says ? "It's a weapons plant. " : "There's nothing there. ") : r.says ? "It's going to spread. " : "It's probably nothing. ";
      T(x, says + word(r.conf) + "  " + (was < 1 ? "Today." : was === 1 ? "Yesterday." : was + " days ago."), MARGIN, y + 27, 20, "italic", INK2); y += 62;
    }
    if (S.lanes && S.lanes.length && y < end - 70) {
      rule(x, MARGIN, R, y - 20, INK2, 1); y += 12; label(x, "THE SEA", y); y += 34;
      const bad = S.lanes.filter(function (l) { return l.open < 0.97 || l.warn; });
      if (!bad.length) y = say(x, "Every shipping route is open.", y, { size: 23, col: INK2, w: "italic", lh: 34 });
      for (const l of bad) { if (y > end - 8) break; T(x, cap(h.laneName(l.id)), MARGIN, y, 23, "", INK); T(x, l.open < 0.97 ? Math.round(l.open * 100) + "% gets through" : "insurers are leaving", R, y, 21, "700", l.open < 0.6 ? RED : INK, "right", MONO); y += 34; }
    }
    const sky = [];
    (S.storm || []).forEach(function (q) { if (q.c === me && q.due > S.day) sky.push(cap(h.storm(S, q.p)) + ", " + (q.due - S.day === 1 ? "a day" : q.due - S.day + " days") + " from " + h.pname(S, q.p) + "." + (q.clear ? " The city has been evacuated." : "")); });
    if (S.enso && Math.abs(S.enso.v) > 0.45) sky.push(S.enso.v > 0 ? "El Ni\u00f1o. Drought from India to Australia." : "La Ni\u00f1a. Drought in the U.S. plains and Argentina.");
    if (c.har != null && Math.abs(c.har - 1) > 0.05) sky.push("Our harvest: " + (c.har < 1 ? Math.round((1 - c.har) * 100) + "% short." : Math.round((c.har - 1) * 100) + "% over."));
    if (S.flu && S.flu.named) { sky.push("Sick here: " + ((c.sick || 0) * 100).toFixed(2) + "%. Dead: " + h.people(c.epi ? c.epi.dead : 0) + "."); sky.push(S.flu.vax >= 1 ? "The vaccine is being given out." : "The vaccine is " + Math.round(S.flu.vax * 100) + "% there."); }
    if ((c.hosted || 0) > 0.02) sky.push(cap(h.people(c.hosted * 1e6)) + " refugees in our camps.");
    if (c.spr && c.spr.days > 1) sky.push("Oil reserve: " + Math.round(c.spr.days) + " days" + (c.spr.out > 0 ? ", going down." : "."));
    if (sky.length && y < end - 60) {
      rule(x, MARGIN, R, y - 18, INK2, 1); y += 14; label(x, "THE COUNTRY", y); y += 34;
      for (const q of sky) { if (y > end) break; y = say(x, q, y, { size: 23, lh: 34 }); }
    }
  }

  // ============================================================ THE BUDGET
  /* The number is what is law. Past what you may move on your own a press puts
     it to a vote, and the line says what is on the floor and when; money takes
     months to reach the street, so what is really being spent is under it. */
  function budget(x, hits, S, me, ui) {
    const c = S.c[me], PW = W(), v = PW.view(S, me), law = c.law || c.budget;
    let y = header(x, "The Budget", "Percent of the economy", S);
    const BX = R - 196;                                   // the - and + boxes
    const line = function (name, val, col, actMinus, actPlus, sub, subCol) {
      T(x, name, MARGIN, y, 27, "", INK);
      T(x, val, BX - 24, y, 29, "700", col || INK, "right", MONO);
      if (sub) T(x, sub, MARGIN, y + 21, 17, "italic", subCol || INK2);
      if (actMinus) box(hits, x, BX, y - 36, 88, 48, "-", { act: actMinus });
      if (actPlus) box(hits, x, BX + 104, y - 36, 88, 48, "+", { act: actPlus });
      y += 63;
    };
    const floor = function (k) { return (c.votes || []).find(function (q) { return q.k === k; }); };
    PW.BUDGET.forEach(function (b) {
      const step = b.id === "welfare" ? 1 : 0.5, q = floor(b.id), at = q ? q.v : law[b.id], now = c.budget[b.id];
      line(b.name, law[b.id].toFixed(1), INK,
        { type: "budget", k: b.id, v: +Math.max(0, at - step).toFixed(2) }, { type: "budget", k: b.id, v: +(at + step).toFixed(2) },
        q ? q.v.toFixed(1) + " goes to a vote " + inDays(q.due - S.day) : Math.abs(now - law[b.id]) > 0.12 ? now.toFixed(1) + " reaches them today" : "", q ? RED : INK2);
    });
    rule(x, MARGIN, R, y - 38, INK2, 1);
    { const q = floor("tax"), at = q ? q.v : c.tax; line("Taxes", c.tax.toFixed(0), INK, { type: "tax", v: at - 1 }, { type: "tax", v: at + 1 }, q ? q.v + " goes to a vote " + inDays(q.due - S.day) : "", RED); }
    line("Printing money", c.print.toFixed(1), c.print > 0 ? RED : INK, { type: "print", v: Math.max(0, c.print - 1) }, { type: "print", v: c.print + 1 });
    rule(x, MARGIN, R, y - 38, INK2, 1);
    const def = v.deficitGdp;
    row(x, def < 0 ? "We borrow" : "Surplus", fmtPct(Math.abs(def)), y, def < -5 ? RED : def >= 0 ? GREEN : INK, "of GDP"); y += 42;
    row(x, "Debt", fmtPct(v.debtGdp, 0), y, v.debtGdp > 120 ? RED : INK, "of GDP"); y += 42;
    row(x, "Ten-year bonds", fmtPct(c.yld, 2), y, c.crisis ? RED : INK, "rated " + c.rating);
    if (c.crisis) T(x, "Nobody's buying our bonds.", R, B - 20, 24, "italic 700", RED, "right");
    box(hits, x, MARGIN, B - 52, 220, 50, "Default", { act: { type: "default" } }, "war");
  }

  // ============================================================ THE HOUSE
  // a hundred seats in their rows, from the left aisle to the right one
  const SEATS = (function () {
    const out = [], ROWS = [[96, 14], [126, 19], [156, 24], [186, 43 - 14]];
    ROWS[3][1] = 100 - ROWS[0][1] - ROWS[1][1] - ROWS[2][1];
    ROWS.forEach(function (r) { for (let i = 0; i < r[1]; i++) { const a = Math.PI * (0.03 + 0.94 * i / (r[1] - 1)); out.push({ x: -Math.cos(a) * r[0], y: -Math.sin(a) * r[0], a: a }); } });
    return out.sort(function (p, q) { return p.a - q.a; });
  })();
  const OCHRE = "#a87a18";
  function congress(x, hits, S, me, ui) {
    const c = S.c[me], PW = W(), h = H(), L = c.leg;
    let y = header(x, L ? cap(PW.house(S, c).replace(/^the /, "")) : "The State", L ? "Who has to approve it" : "Nobody votes here", S);
    const acts = [];
    if (L) {
      const cx = PAGE_W / 2, cy = y + 160;
      SEATS.forEach(function (s, i) { x.fillStyle = i < L.g ? BLUE : i < L.g + L.m ? OCHRE : "#8d8a80"; x.beginPath(); x.arc(cx + s.x * 1.25, cy + s.y * 0.95, 7.4, 0, Math.PI * 2); x.fill(); });
      T(x, String(L.g), cx, cy - 20, 46, "700", L.g >= 50 ? BLUE : RED, "center"); T(x, "ours", cx, cy + 6, 19, "", INK2, "center");
      T(x, L.g + " ours", MARGIN, cy + 40, 22, "700", BLUE); T(x, L.m + " in between", cx, cy + 40, 22, "700", OCHRE, "center"); T(x, (100 - L.g - L.m) + " against", R, cy + 40, 22, "700", INK2, "right");
      y = cy + 78;
    } else {
      y = say(x, "You don't need anyone's approval.", y + 8, { size: 27 }); y = say(x, "The army holds " + (c.armyPower > 60 ? "too much of it." : c.armyPower > 35 ? "a good part of it." : "its place in it."), y, { size: 24, col: c.armyPower > 60 ? RED : INK2, lh: 50 });
    }
    // ---- on the floor
    rule(x, MARGIN, R, y - 16, INK2, 1);
    const V = c.votes || [], bill = c.matters.find(function (m) { return m.kind === "bill"; });
    if (V.length || bill) {
      y += 18; label(x, "ON THE FLOOR", y); y += 36;
      V.slice(0, 3).forEach(function (q) {
        const yes = PW.whip(S, c, q.k, q.v);
        T(x, cap(h.LINEITEM[q.k] || q.k) + " to " + (q.k === "tax" ? q.v + "%" : q.v.toFixed(1)), MARGIN, y, 24, "700", INK);
        T(x, yes + " of 100 for it. They vote " + inDays(q.due - S.day) + ".", MARGIN, y + 27, 20, "italic", yes >= 50 ? GREEN : RED);
        box(hits, x, R - 156, y - 26, 156, 48, "Withdraw", { act: q.k === "tax" ? { type: "tax", v: c.tax } : { type: "budget", k: q.k, v: c.law[q.k] } });
        y += 66;
      });
      if (bill) { y = say(x, "Waiting for your answer: the " + bill.data.name + ", " + bill.data.yes + " to " + bill.data.no + ".", y, { size: 23, lh: 38 }); }
      rule(x, MARGIN, R, y - 14, INK2, 1);
    }
    const CASEW = { postpone: "the postponed vote", cancel: "the end of elections", martial: "martial law", bankFired: "the firing of the bank governor", crackdown: "the arrests", shut: "the lockdown", gate: "the closed border" };
    if (c.case) { y += 20; y = say(x, "Before the court: " + (CASEW[c.case.k] || "an order of yours") + ".", y, { lh: 40 }); }
    // ---- the campaign
    if (c.camp || c.count) {
      y += 18; label(x, "THE CAMPAIGN", y); y += 36;
      const Q = c.camp, v = PW.voteShare(S, c);
      if (Q) { y = say(x, "Against you: " + Q.name + ", on " + (h.PLANK[Q.say] || "jobs") + ".", y); y = say(x, "You " + Math.round(v) + "%.  " + cap(h.surname(Q.name)) + " " + Math.round(100 - v) + "%.  They vote " + inDays(c.nextElection - S.day) + ".", y, { w: "700", col: v < 50 ? RED : GREEN }); }
      else y = say(x, "Votes are still being counted.", y);
      rule(x, MARGIN, R, y - 14, INK2, 1);
    } else if (c.elections) { y += 20; y = say(x, "The country votes " + inDays(c.nextElection - S.day) + ".", y, { lh: 40 }); }
    // ---- what you said you would do
    const O = c.oaths || [], P = { prices: "Prices come down", jobs: "Bring the jobs back", taxes: "Don't raise taxes", peace: "No war", care: "Pensions are safe" };
    if (O.length && y < B - 130) {
      y += 16; label(x, "YOU PROMISED", y); y += 34;
      for (const o of O.slice(0, 4)) { if (y > B - 80) break; T(x, P[o.k] || o.k, MARGIN, y, 24, "", INK); T(x, "by " + month(o.due), R, y, 20, "", INK2, "right", MONO); y += 36; }
    }
    if (L && PW.isParl && PW.isParl(c) && !c.camp && !c.count && c.nextElection - S.day > 60) acts.push({ l: "Call an election", a: { type: "snap" }, s: "war" });
    if (c.strike) acts.push({ l: "Settle the strike", a: { type: "settle" }, s: "go" });
    if (acts.length && y < B - 70) boxes(x, hits, acts, B - 6);
  }

  // ============================================================ THE PEOPLE
  const FACT = { jobs: "Work", prices: "Prices", growth: "The economy", short: "Empty shelves", war: "The war", land: "Land won and lost", free: "Fear of the police", order: "The street", scandal: "The scandals", tax: "Taxes", welfare: "Pensions and health", money: "The state's money", pride: "Pride" };
  function people(x, hits, S, me, ui) {
    const c = S.c[me], PW = W(), h = H();
    let y = header(x, "The People", "Who is with you", S) - 8;
    (PW.GROUPS || []).forEach(function (g, i) {
      const v = c.grp ? c.grp[i] : c.approval, m = c.sent ? c.sent[i] : 0, bx = 250, bw = 300;
      T(x, g.name, MARGIN, y, 24, "", INK);
      x.fillStyle = "rgba(0,0,0,0.10)"; x.fillRect(bx, y - 18, bw, 20);
      x.fillStyle = v < 35 ? RED : v < 50 ? OCHRE : GREEN; x.fillRect(bx, y - 18, bw * Math.max(0.01, Math.min(1, v / 100)), 20);
      x.fillStyle = INK; x.fillRect(bx + bw / 2 - 1, y - 21, 2, 26);
      T(x, Math.round(v) + "%", R - 72, y, 23, "700", v < 35 ? RED : INK, "right", MONO);
      // what he did to them that they have not forgotten
      if (Math.abs(m) >= 2) { const up = m > 0, ax = R - 30; x.fillStyle = up ? GREEN : RED; x.beginPath(); x.moveTo(ax - 10, y - (up ? 2 : 16)); x.lineTo(ax + 10, y - (up ? 2 : 16)); x.lineTo(ax, y - (up ? 18 : 0)); x.closePath(); x.fill(); }
      y += 39;
    });
    rule(x, MARGIN, R, y - 14, INK2, 1); y += 18;
    label(x, "WHAT MOVES THEM", y); y += 34;
    const F = PW.facts ? PW.facts(S, c).slice(0, 5) : [];
    if (!F.length) y = say(x, "Nothing much.", y, { w: "italic", col: INK2, lh: 34 });
    F.forEach(function (f) { T(x, f.k === "free" && c.freedom >= 60 ? "The crackdown" : FACT[f.k] || f.k, MARGIN, y, 23, "", INK); T(x, (f.v > 0 ? "+" : "") + Math.round(f.v), 420, y, 23, "700", f.v < 0 ? RED : GREEN, "right", MONO); y += 33; });
    rule(x, MARGIN, R, y - 14, INK2, 1); y += 18;
    label(x, "WHERE THEY ARE ANGRY", y); y += 38;
    const Rg = PW.regions ? PW.regions(S, c) : [], bad = Rg.filter(function (r) { return r.v < -6; });
    if (!bad.length) y = say(x, "Nowhere right now.", y, { w: "italic", col: INK2 });
    for (const r of bad) {
      if (y > B - 22) break;
      const p = S.p[r.p];
      T(x, p.name, MARGIN, y, 24, "700", INK);
      T(x, p.ctl !== me ? "in enemy hands" : p.dmg.nuke > 0.1 ? "burned" : p.neg > 5 ? "they say nobody came" : p.dmg.power > 0.15 ? "no power" : p.dmg.city > 0.12 ? "in ruins" : p.prog > 0 ? "the front is close" : r.v < -20 ? "the plants are shut" : "work is thin", 300, y, 21, "italic", INK2);
      if (p.ctl === me) box(hits, x, R - 126, y - 30, 126, 42, "Go there", { act: { type: "stump", p: r.p } });
      y += 50;
    }
  }

  // ============================================================ TRADE
  function trade(x, hits, S, me, ui) {
    const c = S.c[me], PW = W();
    let y = header(x, "Trade", "What we make, use and pay", S);
    const cM = 400, cU = 500, cP = R;
    T(x, "MADE", cM, y, 18, "700", INK2, "right", MONO); T(x, "USED", cU, y, 18, "700", INK2, "right", MONO); T(x, "PRICE", cP, y, 18, "700", INK2, "right", MONO);
    y += 10; rule(x, MARGIN, R, y, INK, 2); y += 36;
    PW.GOODS.forEach(function (g, i) {
      const P = PW.worldPrice(S, g.id), d = (P / g.P0 - 1) * 100;
      T(x, g.name, MARGIN, y, 23, "700", INK);
      T(x, fmtQ(g, c.sup[i]), cM, y, 21, "", c.sup[i] >= c.dem[i] ? GREEN : INK, "right", MONO);
      T(x, fmtQ(g, c.dem[i]), cU, y, 21, "", INK, "right", MONO);
      T(x, fmtP(g, c.pl[i]) + (Math.abs(d) >= 10 ? " " + (d > 0 ? "+" : "") + d.toFixed(0) + "%" : ""), cP, y, 21, "700", Math.abs(d) > 25 ? RED : INK, "right", MONO);
      if (c.fill[i] < 0.97) T(x, "short", cM - 92, y, 18, "700", RED, "right", MONO);
      y += 39;
    });
    rule(x, MARGIN, R, y - 20, INK, 2); y += 12;
    const imp = [], exp = [];
    S.c.forEach(function (o) {
      if (!o.alive || o.id === c.id || !S.flow) return;
      let vi = 0, ve = 0;
      for (let g = 0; g < PW.GOODS.length; g++) { vi += S.flow[g][c.id][o.id] * S.P[g]; ve += S.flow[g][o.id][c.id] * S.P[g]; }
      imp.push({ c: o, v: vi * 0.365 }); exp.push({ c: o, v: ve * 0.365 });
    });
    imp.sort(function (a, b) { return b.v - a.v; }); exp.sort(function (a, b) { return b.v - a.v; });
    const mid = PAGE_W / 2 + 8;
    T(x, "WE BUY FROM", MARGIN, y, 18, "700", INK2, "left", MONO); T(x, "WE SELL TO", mid, y, 18, "700", INK2, "left", MONO);
    for (let k = 0; k < 3; k++) {
      y += 34;
      if (imp[k] && imp[k].v > 0.5) { T(x, imp[k].c.short, MARGIN, y, 22, "", INK); T(x, fmtBn(imp[k].v), mid - 26, y, 20, "", INK, "right", MONO); }
      if (exp[k] && exp[k].v > 0.5) { T(x, exp[k].c.short, mid, y, 22, "", INK); T(x, fmtBn(exp[k].v), R, y, 20, "", INK, "right", MONO); }
    }
    // the contracts that hold whatever the price does
    const K = (S.pacts || []).filter(function (p) { return p.k === "supply" && (p.to === me || p.from === me); }).slice(-2);
    if (K.length) { y += 24; rule(x, MARGIN, R, y - 8, INK2, 1); y += 20; for (const p of K) { T(x, cap(H().goodName(p.g)) + (p.to === me ? " from " : " to ") + H().the(S, p.to === me ? p.from : p.to), MARGIN, y, 21, "", INK); T(x, "until " + month(p.until), R, y, 19, "", INK2, "right", MONO); y += 30; } }
  }

  // ============================================================ WHAT WE BUILD
  const GIVES = { fields: "Grain of our own", line: "Work, and a way out", reactor: "An eighth less gas from abroad", games: "The whole world comes" };
  function works(x, hits, S, me, ui) {
    const PW = W(), h = H(), c = S.c[me], L = c.works || [];
    let y = header(x, "What We Build", L.length ? "Work under way" : "Nothing's being built", S);
    for (const w of L) {
      T2(x, cap(h.workName(S, w)), MARGIN, y, 27, R - 176, "700", INK);
      bar(x, MARGIN, y + 36, 300, (S.day - w.start) / Math.max(1, w.due - w.start), w.asked && w.more ? OCHRE : GREEN); T(x, "opens " + month(w.due), MARGIN + 318, y + 35, 20, "italic", INK2);
      T(x, fmtBn(w.paid) + " of " + fmtBn(w.cost) + " spent", MARGIN, y + 66, 20, "", INK2);
      box(hits, x, R - 146, y - 6, 146, 50, "Stop it", { act: { type: "halt", id: w.id } }, "war");
      y += 94; rule(x, MARGIN, R, y - 14, INK2, 1); y += 20;
    }
    const sold = (c.sold || []).filter(function (q) { return S.p[q.p].ctl === me; }).slice(0, 2), foot = B - (sold.length ? 30 + sold.length * 62 : 0);
    if (L.length < 3 && PW.plans) {
      const P = PW.plans(S, me); if (P.length && y + 120 < foot) { label(x, "COULD START", y); y += 40; }
      for (const q of P) {
        if (y + 66 > foot) break;
        T2(x, cap(h.workName(S, q)), MARGIN, y, 26, R - 176, "700", INK);
        T(x, GIVES[q.k] || cap(h.goodName(q.g)) + " of our own", MARGIN, y + 31, 21, "", INK); T(x, fmtBn(q.cost) + ". Opens " + month(S.day + q.days) + ".", MARGIN, y + 59, 20, "italic", INK2);
        box(hits, x, R - 146, y - 6, 146, 50, "Build it", { act: { type: "build", k: q.k, g: q.g } }, "go");
        y += 100;
      }
    }
    if (sold.length) {
      let q = foot + 14; label(x, "OWNED BY OTHERS", q); q += 36;
      for (const s of sold) { T2(x, "The port at " + h.pname(S, s.p) + ", by " + h.the(S, s.t), MARGIN, q, 23, R - 190); box(hits, x, R - 160, q - 30, 160, 46, "Take it back", { act: { type: "seize", t: s.t, p: s.p } }, "war"); q += 62; }
    }
  }

  // ============================================================ THE CABINET
  function cabinet(x, hits, S, me, ui) {
    const c = S.c[me], PW = W();
    let y = header(x, "The Cabinet", "Who runs your government", S);
    PW.ROLES.forEach(function (role) {
      const m = c.cab[role];
      T(x, PW.ROLE_TITLE[role], MARGIN, y, 21, "", INK2);
      T(x, m.name, MARGIN, y + 34, 29, "700", INK);
      // loyalty: a bar, no number
      const bw = 170, bx = 372;
      x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(bx, y + 12, bw, 18);
      x.fillStyle = m.loyalty < 30 ? RED : m.loyalty < 55 ? "#a87a18" : GREEN; x.fillRect(bx, y + 12, bw * Math.max(0, Math.min(100, m.loyalty)) / 100, 18);
      T(x, m.loyalty < 30 ? "against you" : m.loyalty < 55 ? "unsure" : "loyal", bx, y + 52, 18, "italic", INK2);
      box(hits, x, R - 130, y - 4, 130, 52, "Fire", { act: { type: "fire", role: role }, role: role }, "war");
      y += 96;
    });
    rule(x, MARGIN, R, y - 26, INK2, 1); y += 14;
    T(x, "The army's political power", MARGIN, y, 24, "", INK2);
    T(x, c.armyPower > 60 ? "dangerous" : c.armyPower > 35 ? "strong" : "normal", R, y, 24, "700", c.armyPower > 60 ? RED : INK, "right");
    y += 44;
    if (c.coupRisk > 0.05) { T(x, "Some of our colonels have been meeting in private.", MARGIN, y, 24, "italic", RED); y += 40; }
  }

  // ============================================================ AT HOME
  function home(x, hits, S, me, ui) {
    const c = S.c[me], h = H();
    let y = header(x, "At Home", "The country's temper", S);
    row(x, "Unrest", c.unrest > 60 ? "dangerous" : c.unrest > 35 ? "rising" : "calm", y, c.unrest > 50 ? RED : INK); y += 46;
    row(x, "Freedom", Math.round(c.freedom) + " / 100", y, c.freedom < 40 ? RED : INK, c.regime); y += 46;
    const heat = c.heat, keys = Object.keys(heat).filter(function (k) { return heat[k] > 3; }).sort(function (a, b) { return heat[b] - heat[a]; });
    const word = { prices: "prices", war: "the war", crackdown: "the police", scandal: "the scandal", plot: "the plot", pride: "the country" };
    row(x, "What they're talking about", keys.length ? word[keys[0]] : "nothing much", y, INK); y += 46;
    if (c.martial) y = say(x, "Martial law.", y, { size: 26, w: "italic 700", col: RED, lh: 40 });
    if (c.shut > 0.1) y = say(x, "The country's shut down.", y, { size: 25, w: "italic 700", col: RED, lh: 38 });
    if (c.strike) y = say(x, h.strikeLine(c), y, { size: 25, w: "700", lh: 38 });
    if (c.nukeProg > 0) y = say(x, "The bomb: " + Math.round(c.nukeProg / 730 * 100) + "% there.", y, { size: 25, col: RED, lh: 38 });
    rule(x, MARGIN, R, y - 12, INK2, 1); y += 24;
    const A = [
      c.strike ? { l: "Meet their terms", a: { type: "settle" }, s: "go" } : null,
      c.elections ? { l: "Postpone the election", a: { type: "postpone" }, s: "war" } : { l: "Restore elections", a: { type: "restoreElections" }, s: "go" },
      c.martial ? { l: "Lift martial law", a: { type: "martial", on: 0 }, s: "go" } : { l: "Declare martial law", a: { type: "martial", on: 1 }, s: "war" },
      { l: "Crack down", a: { type: "crackdown" }, s: "war" },
      { l: "Free the press", a: { type: "freePress" }, s: "go" },
      c.elections ? { l: "Cancel elections", a: { type: "cancelElections" }, s: "war" } : null,
      c.nukeProg > 0 || c.nukes > 0 ? null : { l: "Build the bomb", a: { type: "nukeProgram" }, s: "war" },
    ].filter(Boolean);
    const bw = (R - MARGIN - 20) / 2;
    A.forEach(function (o, i) { box(hits, x, MARGIN + (i % 2) * (bw + 20), y + Math.floor(i / 2) * 68, bw, 56, o.l, { act: o.a }, o.s); });
    y += Math.ceil(A.length / 2) * 68 + 24;
    // speak to the country: one line on the record
    if (y < B - 90) {
      label(x, "SPEAK PUBLICLY", y); y += 16;
      h.options(S, me).slice(0, 6).forEach(function (o, i) { if (y + Math.floor(i / 2) * 64 + 54 < B) box(hits, x, MARGIN + (i % 2) * (bw + 20), y + Math.floor(i / 2) * 64, bw, 54, o.label, { act: o.act }, "dim"); });
    }
  }

  // ============================================================ THE WORLD
  /* The scenario's map (president/mapdraw.js: who holds what, the fronts,
     your colour and where it ends), the score, and under it the countries
     still in play, by name. A tap on either picks a country. */
  function MAPD() { return CBZ.presMap || (typeof require === "function" ? require("./mapdraw.js") : null); }
  const MAP = { y0: MARGIN + 116, h: 0 };
  function world(x, hits, S, me, ui) {
    const PW = W(), sc = PW.scen(S), Rm = PW.realm(S, me);
    let y = header(x, sc.id === "world" ? "The World" : sc.name, "Tap a country", S);
    const img = MAPD().image(S, me, { sel: ui.sel, theme: "paper" });
    // the frame fills the width, or the height it is allowed, whichever comes first
    const maxH = 470;
    let mw = R - MARGIN, mh = Math.round(mw * img.h / img.w);
    if (mh > maxH) { mh = maxH; mw = Math.round(mh * img.w / img.h); }
    const mx = MARGIN + Math.round((R - MARGIN - mw) / 2);
    MAP.y0 = y - 30; MAP.h = mh;
    x.imageSmoothingEnabled = false;
    if (img.cv) x.drawImage(img.cv, mx, MAP.y0, mw, mh);
    x.imageSmoothingEnabled = true;
    if (img.cv) MAPD().drawMarks(x, MAPD().marks(S, me, img.frame), mx, MAP.y0, mw, mh, 13);
    x.strokeStyle = INK; x.lineWidth = 2; x.strokeRect(mx, MAP.y0, mw, mh);
    hits.push({ x: mx, y: MAP.y0, w: mw, h: mh, fn: "map", mw: mw, mh: mh, fr: img.frame });
    y = MAP.y0 + mh + 40;
    // the score: how far your colour has spread
    T(x, "Ours: " + Rm.cities + " of " + Rm.of + " cities.  Conquered " + Rm.conquered + " of " + Rm.rivals + ".", MARGIN, y, 23, "700", INK);
    y += 44;
    // the countries still free: those at war with us, our allies, then by size; our puppets last
    const me0 = S.c[me];
    const rank = function (o) { return (me0.war.indexOf(o.id) >= 0 ? 1e6 : 0) + (o.lord === me ? -1e6 : 0) + (me0.allies.indexOf(o.id) >= 0 ? 1e5 : 0) + o.gdp; };
    const list = S.c.filter(function (o) { return o.alive && o.id !== me; }).sort(function (a, b) { return rank(b) - rank(a); });
    const colW = (R - MARGIN - 16) / 3, rowH = 44;
    const rows = Math.floor((B - y + 20) / rowH);
    list.slice(0, rows * 3).forEach(function (o, i) {
      const X = MARGIN + (i % 3) * (colW + 8), Y = y + Math.floor(i / 3) * rowH;
      x.fillStyle = o.lord >= 0 ? S.c[o.lord].color : o.color; x.fillRect(X, Y - 22, 10, 26);
      const tag = me0.war.indexOf(o.id) >= 0 ? RED : o.lord === me ? GREEN : ui.sel === o.id ? BLUE : INK;
      x.font = "700 21px " + SERIF; x.textAlign = "left"; x.fillStyle = tag; x.textBaseline = "alphabetic";
      let s2 = o.short; while (x.measureText(s2).width > colW - 22 && s2.length > 3) s2 = s2.slice(0, -1);
      x.fillText(s2, X + 18, Y);
      hits.push({ x: X, y: Y - 30, w: colW, h: rowH, fn: "pick", c: o.id });
    });
  }
  // the map under a tap on the world page -> a country in play, or null
  function mapPick(S, hit, px, py) {
    const fx = (px - hit.x) / hit.mw, fy = (py - hit.y) / hit.mh;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return null;
    return MAPD().pick(S, fx, fy, hit.fr || MAPD().frame(S));
  }

  /* WHAT YOU CAN DO TO A COUNTRY: one list, for the country page and the
     phone's map card. Every entry is an action; nothing is greyed out. What
     can be bargained for is on the table page, not here. */
  function actions(S, me, t) {
    const PW = W(), mine = S.c[me], sel = S.c[t], out = [];
    if (!sel || !sel.alive || t === me) return out;
    const B2 = function (id, name, act, style) { out.push({ id: id, label: name, act: act, style: style }); };
    if (sel.lord === me) {
      B2("annex", "Annex them", { type: "annex", t: t }, "war");
      B2("release", "Set them free", { type: "release", t: t }, "go");
      return out;
    }
    const atWar = mine.war.indexOf(t) >= 0, ally = mine.allies.indexOf(t) >= 0, sanc = mine.sanctions.indexOf(t) >= 0;
    const tgt = PW.bestTarget(S, t, me);
    if (atWar) {
      B2("posture", mine.posture[t] === "attack" ? "Hold the line" : "Attack", { type: "posture", t: t, v: mine.posture[t] === "attack" ? "hold" : "attack" }, "war");
      const q = PW.weakest && !(mine.push && S.day < mine.push.until) ? PW.weakest(S, mine) : null;
      if (q != null && S.p[q].ctl === t) B2("push", "Everything at " + S.p[q].name, { type: "push", p: q }, "war");
      B2("surrender", "Demand surrender", { type: "surrender", t: t }, "war");
      B2("peace", "Offer peace", { type: "peace", t: t, terms: "white" }, "go");
      if (PW.warTakes) B2("truce", "Offer a truce", { type: "peace", t: t, terms: "truce" }, "go");
      if (tgt) {
        B2("strike", "Bomb " + S.p[tgt.p].name, { type: "strike", t: t, p: tgt.p, what: tgt.what }, "war");
        B2("power", "Bomb their power", { type: "strike", t: t, p: tgt.p, what: "power" }, "war");
      }
    } else {
      B2("war", "Declare war", { type: "war", t: t }, "war");
      if (PW.mobilize && PW.reach(S, me, t)) { if (mine.mob && mine.mob.t === t) B2("mob", "Bring the army home", { type: "standDown" }, "go"); else if (!mine.mob && !ally) B2("mob", "Send the army to their border", { type: "mobilize", t: t }, "war"); }
      if (!ally && tgt && mine.planes >= 4 && S.rel[me][t] < 0) B2("strike", "Bomb " + S.p[tgt.p].name, { type: "strike", t: t, p: tgt.p, what: tgt.what }, "war");
      B2("ally", ally ? "Leave the alliance" : "Offer an alliance", ally ? { type: "leaveAlliance", t: t } : { type: "alliance", t: t }, ally ? "war" : "go");
      if (mine.deals.indexOf(t) < 0) B2("deal", "Offer a trade deal", { type: "deal", t: t }, "go");
      const topBuy = PW.topImport(S, mine, t);
      B2("tariff", "Tariff their " + PW.GOODS[PW.GI[topBuy]].name.toLowerCase(), { type: "tariff", t: t, good: topBuy, v: 0.25 });
      if (mine.tariffs[t]) B2("untariff", "Lift our tariffs", { type: "tariff", t: t, good: "all", v: 0 }, "go");
      B2("sanction", sanc ? "Lift sanctions" : "Sanction them", { type: "sanction", t: t, on: sanc ? 0 : 1 }, sanc ? "go" : "war");
      if (PW.sendArms && S.rel[me][t] > -25) { const bn = +Math.max(0.1, Math.min(mine.gdp * 0.0006, sel.gdp * 0.01)).toFixed(1); B2("arm", "Send them weapons", { type: "arm", t: t, amt: bn }); if (sel.war.length) B2("armq", "Weapons, quietly", { type: "arm", t: t, amt: bn, quiet: 1 }); }
      if (PW.loanSize) B2("lend", "Lend " + H().money(PW.loanSize(mine, sel)), { type: "bailout", t: t, amt: PW.loanSize(mine, sel), strings: "alliance" });
      if (sel.war.length === 1 && PW.warOf) { const u = sel.war[0]; if (u !== me && mine.war.indexOf(u) < 0) B2("mediate", "Host peace talks", { type: "mediate", t: t, u: u }, "go"); }
    }
    B2("threaten", "Threaten them", { type: "post", v: "threaten", t: t }, "war");
    if (mine.nukes > 0 || mine.nukeProg > 0) { const p = PW.biggestCity(S, t); if (p != null) B2("nuke", "Nuclear strike", { type: "nuke", t: t, p: p }, "war"); }
    // (never offered for the real leaders the world opens with)
    if (sel.human != null || !sel.leader.original) B2("kill", "Have him killed", { type: "assassinate", t: t }, "war");
    return out;
  }

  // ============================================================ A COUNTRY
  // what he is after this month, in a few words
  function wants(S, me, t) {
    const PW = W(), h = H(), T0 = S.c[t]; if (!PW.aims) return "";
    const say1 = function (a) {
      switch (a.k) {
        case "energy": case "bread": return h.goodName(a.g || (a.k === "bread" ? "grain" : "fuel"));
        case "relief": return "sanctions off";
        case "market": return a.t === me ? "our tariffs off" : "to sell more";
        case "money": return "a loan";
        case "safety": return a.t === me ? "our army farther away" : a.t >= 0 ? "help against " + h.the(S, a.t) : "friends";
        case "land": return a.t === me ? "our land" : "land " + h.the(S, a.t) + " holds";
        case "people": return "a quiet border";
        case "bomb": return a.t === me ? "our bomb stopped" : "to stop " + h.the(S, a.t) + "'s bomb";
        case "pride": return "something to show at home";
      }
      return "";
    };
    return PW.aims(S, T0).slice(0, 2).map(say1).filter(Boolean).join(", ");
  }
  function country(x, hits, S, me, ui) {
    const PW = W(), mine = S.c[me], h = H();
    const sel = ui.sel != null && S.c[ui.sel] && ui.sel !== me ? S.c[ui.sel] : null;
    if (!sel) {
      const y = header(x, "A Country", "Pick one on the world page", S);
      T(x, "Nothing picked.", MARGIN, y + 40, 28, "italic", INK2);
      return;
    }
    const t = sel.id;
    let y = header(x, sel.name, sel.leader.name + ", " + (sel.leader.title || "leader").toLowerCase(), S) - 6;
    const r = S.rel[me][t], tr = PW.trust ? PW.trust(S, t, me) : 0;
    const tags = [];
    if (mine.war.indexOf(t) >= 0) tags.push("AT WAR");
    if (sel.mob && sel.mob.t === me) tags.push("ARMY ON OUR BORDER");
    if (sel.lord === me) tags.push("OUR PUPPET");
    else if (sel.lord >= 0) tags.push("PUPPET OF " + S.c[sel.lord].short.toUpperCase());
    if (PW.truceOf && PW.truceOf(S, me, t)) tags.push("TRUCE");
    if (mine.allies.indexOf(t) >= 0) tags.push("ALLY");
    if (mine.deals.indexOf(t) >= 0) tags.push("TRADE DEAL");
    if (mine.sanctions.indexOf(t) >= 0) tags.push("WE SANCTION THEM");
    if (sel.sanctions.indexOf(me) >= 0) tags.push("THEY SANCTION US");
    row(x, "Relations", r > 40 ? "friendly" : r > 10 ? "warm" : r > -10 ? "cool" : r > -40 ? "hostile" : "enemies", y, r < -30 ? RED : r > 30 ? GREEN : INK, tr > 12 ? "trusts us" : tr < -12 ? "no trust left" : ""); y += 40;
    row(x, "Their economy", fmtBn(sel.gdp), y, INK, sel.crisis ? "broke" : sel.infl > 25 ? "prices +" + Math.round(sel.infl) + "%" : ""); y += 40;
    row(x, "Their army", (Math.round(sel.div) === 1 ? "1 division" : Math.round(sel.div) + " divisions"), y, INK, sel.nukes > 0 ? sel.nukes + " warheads" : ""); y += 40;
    row(x, "At home", fmtPct(sel.approval, 0), y, sel.approval < 30 ? RED : INK, sel.unrest > 50 ? "in the streets" : sel.war.length ? "at war" : sel.elections && sel.nextElection - S.day < 120 ? "votes soon" : ""); y += 40;
    let vi = 0, ve = 0;
    if (S.flow) for (let g = 0; g < PW.GOODS.length; g++) { vi += S.flow[g][me][t] * S.P[g] * 0.365; ve += S.flow[g][t][me] * S.P[g] * 0.365; }
    row(x, "We buy / sell", fmtBn(vi) + " / " + fmtBn(ve), y, INK); y += 38;
    const w = wants(S, me, t); if (w) { T(x, "Wants " + w + ".", MARGIN, y, 24, "italic", INK); y += 34; }
    if (tags.length) { T(x, tags.join("   "), MARGIN, y, 18, "700", RED, "left", MONO); y += 30; }
    rule(x, MARGIN, R, y - 12, INK2, 1); y += 8;
    const L = actions(S, me, t), bw = (R - MARGIN - 16) / 2, n = L.length + (sel.lord === me ? 0 : 1), rows = Math.ceil(n / 2), bh = Math.max(34, Math.min(54, Math.floor((B - y) / rows) - 8));
    let k = 0;
    const put = function (name, data, style) { const X = MARGIN + (k % 2) * (bw + 16), Y = y + Math.floor(k / 2) * (bh + 8); if (Y + bh > B) return; box(hits, x, X, Y, bw, bh, name, data, style); k++; };
    if (sel.lord !== me) put("Meet with their leader", { go: "table" }, "go");
    L.forEach(function (o) { put(o.label, { act: o.act }, o.style); });
  }

  // ============================================================ THE TABLE
  function table(x, hits, S, me, ui) {
    const PW = W(), h = H(), mine = S.c[me];
    const sel = ui.sel != null && S.c[ui.sel] && S.c[ui.sel].alive && ui.sel !== me ? S.c[ui.sel] : null;
    if (!sel || !PW.menu) { const y = header(x, "The Table", "Pick a country on the world page", S); T(x, "You're not meeting with anyone.", MARGIN, y + 40, 28, "italic", INK2); return; }
    const t = sel.id, war = mine.war.indexOf(t) >= 0;
    let y = header(x, "The Table", sel.leader.name + ", " + sel.name, S);
    const w = wants(S, me, t); if (w) y = say(x, "Wants " + w + ".", y - 4, { size: 25, w: "italic", lh: 44 });
    // what already holds between the two
    const held = (S.pacts || []).filter(function (p) { return (p.by === me && p.to === t) || (p.by === t && p.to === me); }), foot = held.length ? B - 26 - Math.min(4, held.length) * 32 : B;
    if (war) {
      label(x, "TERMS", y); y += 18;
      [["white", "Everyone goes home", "Both sides go back to the old border."], ["truce", "The guns stop", "Both sides stay where they are. Nobody gives up a claim."], ["status", "Where the armies are now becomes the border", "Both sides permanently keep what they hold."]].forEach(function (q) {
        const yes = PW.warTakes && PW.warTakes(S, sel, me, q[0]);
        T(x, q[1], MARGIN, y + 34, 26, "700", INK); T2(x, q[2], MARGIN, y + 62, 20, R - 176, "", INK2);
        T(x, yes ? "He might." : "Not yet.", MARGIN, y + 88, 20, "italic", yes ? GREEN : RED);
        box(hits, x, R - 160, y + 30, 160, 52, "Offer it", { act: { type: "peace", t: t, terms: q[0] } }, "go");
        y += 116; rule(x, MARGIN, R, y - 10, INK2, 1);
      });
    } else {
      const L = PW.menu(S, me, t);
      if (!L.length) y = say(x, "There's no deal they'd agree to right now.", y + 10, { size: 25, w: "italic", col: INK2 });
      for (const p of L) {
        const hh = p.terms.length * 31 + 38; if (y + hh > foot - 10) break;
        let yy = y + 20;
        for (const q of p.terms) { x.fillStyle = h.BOTH[q.k] ? INK2 : q.by === me ? RED : GREEN; x.fillRect(MARGIN, yy - 15, 8, 18); T2(x, h.page(S, q, me) + ".", MARGIN + 20, yy, 23, R - 176); yy += 31; }
        T(x, p.yes ? "They'd sign this." : "They'd want more.", MARGIN + 20, yy, 20, "italic", p.yes ? GREEN : RED);
        box(hits, x, R - 146, y + 4 + (hh - 38 - 52) / 2 + 10, 146, 52, "Offer it", { act: { type: "offer", t: t, terms: p.terms } }, "go");
        y += hh + 8; rule(x, MARGIN, R, y - 6, INK2, 1); y += 8;
      }
    }
    if (held.length) {
      let q = foot + 4; label(x, "BETWEEN US", q - 4); q += 28;
      const PK = { nonagg: "We agree not to attack each other", border: "We settle the border" };
      held.slice(-4).forEach(function (p) { T2(x, PK[p.k] || h.page(S, { k: p.k, by: p.by, g: p.g, u: p.u }, me).replace(" for two years", ""), MARGIN, q, 21, 560); T(x, p.until > 1e8 ? "for good" : "until " + month(p.until), R, q, 18, "", INK2, "right", MONO); q += 32; });
    }
  }

  // ============================================================ THE WAR ROOM'S PAGE
  function bar(x, X, Y, w, v, col) { x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(X, Y - 15, w, 18); x.fillStyle = col; x.fillRect(X, Y - 15, w * Math.max(0.01, Math.min(1, v)), 18); }
  function war(x, hits, S, me, ui) {
    const PW = W(), h = H(), c = S.c[me];
    let y = header(x, "The Army", c.war.length ? "The fronts" : c.mob ? "At the border" : "At peace", S);
    row(x, "Divisions", c.div.toFixed(c.div < 10 ? 1 : 0), y, INK, Math.round(c.planes) + " planes"); y += 42;
    row(x, "Conscription", ["volunteers", "some called up", "every man"][c.draft | 0], y, c.draft > 0 ? RED : INK); y += 42;
    const acts = [], push = c.push && S.day < c.push.until ? c.push : null;
    if (c.war.length) {
      const am = c.ammo != null ? c.ammo : 1, wi = c.will != null ? c.will : 60;
      T(x, "Shells", MARGIN, y, 25, "", INK2); bar(x, 260, y, 260, am, am < 0.3 ? RED : am < 0.55 ? OCHRE : GREEN); T(x, am < 0.3 ? "nearly out" : am < 0.55 ? "rationed" : "enough", 540, y, 21, "italic", INK2); y += 42;
      T(x, "The country's will", MARGIN, y, 25, "", INK2); bar(x, 260, y, 260, wi / 100, wi < 25 ? RED : wi < 50 ? OCHRE : GREEN); T(x, wi < 25 ? "they want out" : wi < 50 ? "tired" : "behind it", 540, y, 21, "italic", INK2); y += 42;
      T(x, "Our dead", MARGIN, y, 25, "", INK2); T(x, h.people(c.dead), 520, y, 25, "700", INK, "right", MONO); y += 34;
      rule(x, MARGIN, R, y - 10, INK2, 1); y += 26;
      for (const e of c.war.slice(0, 3)) {
        const w0 = PW.warOf ? PW.warOf(S, me, e) : null, o = PW.odds ? PW.odds(S, me, e) : 1;
        T(x, S.c[e].name, MARGIN, y, 26, "700", RED);
        T(x, (o > 1.35 ? "We're stronger." : o > 0.8 ? "Even." : "They're stronger.") + (w0 && w0.dig > 0.45 ? " They're dug in." : "") + (w0 && w0.talks ? " Talks in " + h.pname(S, S.c[w0.talks.m] ? S.c[w0.talks.m].cap : -1) + "." : ""), MARGIN, y + 29, 21, "", INK);
        y += 68;
      }
      if (push) y = say(x, "Attacking " + S.p[push.p].name + ". " + Math.max(1, push.until - S.day) + " days of artillery shells left.", y, { w: "700" });
      const e = c.war[0], q = !push && PW.weakest ? PW.weakest(S, c) : null;
      acts.push({ l: c.posture[e] === "attack" ? "Hold the line" : "Attack " + S.c[e].short, a: { type: "posture", t: e, v: c.posture[e] === "attack" ? "hold" : "attack" }, s: "war" });
      if (q != null) acts.push({ l: "Everything at " + S.p[q].name, a: { type: "push", p: q }, s: "war" });
    } else if (c.mob) {
      y = say(x, "In position at the border with " + h.the(S, c.mob.t) + ".", y + 6, { w: "700" }); y = say(x, Math.max(0, c.mob.until - S.day) + " days before they have to go home.", y, { size: 22, col: INK2 });
      acts.push({ l: "Attack", a: { type: "war", t: c.mob.t }, s: "war" }); acts.push({ l: "Call them back", a: { type: "standDown" }, s: "go" });
    }
    if (!(c.draft > 1)) acts.push({ l: c.draft > 0 ? "Draft everyone" : "Call them up", a: { type: "draft", v: (c.draft | 0) + 1 }, s: "war" });
    if (c.draft > 0) acts.push({ l: "Send them home", a: { type: "draft", v: (c.draft | 0) - 1 }, s: "go" });
    const others = [], W0 = S.wars || {}, big = [];
    for (const k in W0) { const q = W0[k]; if (q.a !== me && q.b !== me && S.c[q.a].alive && S.c[q.b].alive && S.c[q.a].war.indexOf(q.b) >= 0) others.push(q); }
    others.sort(function (a, b) { return (S.c[b.a].gdp + S.c[b.b].gdp) - (S.c[a.a].gdp + S.c[a.b].gdp); });
    const end = boxes(x, hits, acts, B - 6) - 14;
    if (y < end - 90) {
      rule(x, MARGIN, R, y - 14, INK2, 1); y += 18; label(x, "OTHER PEOPLE'S WARS", y); y += 36;
      if (!others.length) say(x, "None.", y, { w: "italic", col: INK2 });
      for (const q of others) {
        if (y > end - 34) break;
        const m = (S.day - q.day) / 30, tb = q.talks ? S.c[q.talks.m] : null;
        T2(x, S.c[q.a].name + " and " + S.c[q.b].name, MARGIN, y, 24, tb || big.length > 2 ? R - 10 : R - 160);
        T(x, (tb ? "Talks in " + h.pname(S, tb.cap) + "." : m < 1.5 ? "Weeks old." : Math.round(m) + " months.") + (q.dig > 0.45 ? " Dug in." : ""), MARGIN, y + 26, 19, "italic", INK2);
        if (!tb && big.length < 3 && c.war.indexOf(q.a) < 0 && c.war.indexOf(q.b) < 0) { big.push(1); box(hits, x, R - 146, y - 22, 146, 46, "Host talks", { act: { type: "mediate", t: q.a, u: q.b } }, "go"); }
        y += 62;
      }
    }
  }

  // ============================================================ THE RECORD
  function record(x, hits, S, me, ui) {
    const c = S.c[me], h = H();
    let y = header(x, "The Record", "What you've done, and what happened", S);
    const L = (c.rec || []).slice().reverse(); let n = 0;
    for (const e of L) {
      if (y > B - 40) break;
      const s = h.headline(S, me, e); if (!s) continue;
      const own = e.k === "echo" || e.k === "expose" || e.k === "broken";
      T(x, month(e.d), MARGIN, y, 17, "", INK2, "left", MONO);
      y = wrap(x, s, MARGIN + 116, y, R - MARGIN - 116, 29, 23, own ? "700" : "", own && !/opened|lab|vetsOk|plant|rebuilt/.test(e.e || "") ? RED : INK, 3) + 9; n++;
    }
    if (!n) T(x, "Nothing yet.", MARGIN, y + 20, 28, "italic", INK2);
  }

  // ============================================================ the book
  const PAINT = { brief: brief, watch: watch, budget: budget, congress: congress, people: people, home: home, trade: trade, works: works, cabinet: cabinet, world: world, country: country, table: table, war: war, record: record };
  // two to a spread: the morning, the money and who votes on it, the people and what to do about them, what we sell and what we build, the map and the country on it
  const ORDER = ["brief", "watch", "budget", "congress", "people", "home", "trade", "works", "cabinet", "world", "country", "table", "war", "record"];
  function order() { return ORDER.slice(); }
  function paint(x, id, S, me, ui) {
    const hits = [];
    x.save();
    try { PAINT[id](x, hits, S, me, ui || {}); } catch (e) { console.error("[papers]", id, e); }
    x.restore();
    footer(x, ORDER.indexOf(id) + 1, ORDER.length);
    // penciled in the bottom margin: why the box he just ticked came to nothing
    if (ui && ui.note && ui.note.id === id && S.day - ui.note.day < 3) { x.font = "italic 22px " + SERIF; x.fillStyle = RED; x.textAlign = "left"; x.textBaseline = "alphabetic"; x.fillText(ui.note.text, MARGIN, PAGE_H - 24); }
    return hits;
  }
  // `near`: a finger is not a mouse. On a phone a box on this page is 24 pixels high; whoever touches down beside one (this far, in the page's own units) means the nearest
  function hit(hits, px, py, near) {
    for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) return h; }
    if (!(near > 0)) return null;
    let b = null, bd = near;
    for (let i = 0; i < hits.length; i++) { const h = hits[i], dx = Math.max(h.x - px, 0, px - h.x - h.w), dy = Math.max(h.y - py, 0, py - h.y - h.h), d = Math.hypot(dx, dy); if (d < bd) { bd = d; b = h; } }
    return b;
  }
  // ============================================================ WHAT CAME OF AN ORDER, IN A FEW WORDS
  const WHY = { refused: "He refused.", no: "They said no.", nowar: "We're not at war.", war: "We can't do that during a war.", puppet: "That's not up to us.", yours: "They're already ours.", notyours: "They're not ours.", out: "You're not in office anymore.",
    have: "It's already like that.", far: "That's too far away.", gone: "It's too late for that.", soon: "You just took a trip last week.", none: "There isn't one.", busy: "There's already too much going on.", broke: "Nobody will lend us the money.", empty: "The reserve's empty.", where: "There's nothing there to hit.", terms: "They don't have anything like that.", target: "Not them." };
  function why(r) { return (r && WHY[r.why]) || "It didn't work."; }
  function outcome(r) { return !r ? "" : r.queued ? "Sent." : r.pending ? "Waiting for them to answer." : r.counter ? "He wants more. He's going to call you." : r.ok ? "Done." : why(r); }

  // ============================================================ HOW A MATTER REACHES THE ROOM
  // a matter that comes by phone: anything from abroad, the governors, the doctor
  function isCall(m) { return typeof m.from === "string" && /^(leader|governor):|^doctor$/.test(m.from); }
  function caller(S, me, m) {                          // { name, role }: role is the Mansion's (president_office.js)
    const h = H(), f = String(m.from), id = +f.split(":")[1];
    if (f.indexOf("leader:") === 0) return { name: h.leader(S, id) + ", " + h.cname(S, id), role: "foreign" };
    if (f.indexOf("governor:") === 0) return { name: h.localMan(S, id), role: "foreign" };
    if (f === "doctor") return { name: "Dr. " + W()._.personName(seedOf(S.c[me].key), S.c[me].pool) + ", Health Department", role: "foreign" };
    const r = S.c[me].cab[f];
    return { name: r ? r.name : "An aide", role: { general: "general", treasury: "treasury", security: "bureau", bank: "bank", trade: "trade" }[f] || "aide" };
  }
  function seedOf(k) { let n = W()._.hashStr(k + "doctor") * 4294967296 >>> 0; return function () { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; }; }
  function callerName(S, me, m) { return caller(S, me, m).name; }
  const ECON = /^(yields|rates|tariffed|bailoutAsk|bailoutOffer|reserve|cartel|strike|budgetVote|favor|donor|works|overrun|buyer|seize)$/;
  const SECUR = /^(opening|target|callToArms|warning|unrest|offensive|draft|shells|struck|intel_|storm|border|redline|ultimatum|lane|spy|caught)/;
  const WALKS = /^(callToArms|opening|target|offensive|struck|storm|ruling|story|confidence|impeach|budgetVote|warning|intel_mob|petition|feud|caught)$/;
  // what is said back: [to yes, to the other]
  const SAID = {
    opening: ["Yes, sir. We go in at dawn.", "Yes, sir."], target: ["Wheels up.", "Yes, sir. We'll hold them off."], unrest: ["We'll clear them out, sir.", "We'll watch."], callToArms: ["I'll tell them we're with them.", "They're going to be angry, sir."],
    yields: ["Okay, I'll offer them that.", "Then I'll have to find the money somewhere else."], rates: ["Thank you, sir.", "Noted, sir."], warning: ["Done.", "I hope you're right about this, sir."], polls: ["It's done.", "Okay, then let's go campaign."], tariffed: ["That's going to hurt them, sir.", "Understood."],
    bailoutAsk: ["Thank you. We won't forget this.", "I understand."], surrender: ["Okay. You win. It's yours.", "Then we'll keep fighting."], demand: ["", "Then it's war."],
    "package": ["Great. I'll have my people send the paperwork.", "Think about it and call me back."], counter: ["Great, we've got a deal.", "A pity."], ultimatum: ["Wise.", "Then we're going to war. God help us."], redline: ["Thank you. That was the right thing to do.", "I heard you the first time."],
    intel_mob: ["I'll cancel their leave tonight.", "We'll keep an eye on them, sir."], intel_weapons: ["We're going in tonight.", "We'll keep looking, sir."], intel_cluster: ["I'm stopping all the flights at six.", "The test results will take four days."],
    summit: ["Great. I'll meet you at the airport.", "I'll send somebody, then."], host: ["Great, I'll be there Thursday.", "Okay. I'll find somewhere else."], truce: ["Okay. We'll stop shooting at midnight.", "I'll tell them you said no."], struck: ["Two hours.", "I'll tell the pilots to stand down."],
    offensive: ["Okay. We go on Tuesday.", "Yes, sir. We'll wait."], draft: ["The draft notices go out tomorrow, sir.", "Then I'll have to make do with who I've got."], shells: ["I'll call the factories right now.", "Then we'll have to ration what we've got left."], lane: ["The ships leave tonight, sir.", "Then it's an extra two weeks at sea."],
    cartel: ["I'll tell them we're in.", "They'll notice."], reserve: ["We'll start pumping in the morning.", "It'll keep."], storm: ["We'll have buses there by noon.", "Okay. I'll call you in the morning with an update."], relief: ["Thank you. Please send boats. We need boats.", "I see."],
    aid: ["Thank you. God bless you.", "Okay. Thanks for calling."], flu: ["Good. I'll sign it too.", "Then I'm going to need a lot more hospital beds."], border: ["We'll close it at midnight.", "Okay. We're going to need a lot of tents."], budgetVote: ["Good. I can get votes for that.", "I'll keep making calls."],
    strike: ["They'll be back at work Monday.", "This is going to be a long month."], confidence: ["Okay. The vote's at nine.", "Okay. I'll start getting the campaign ready."], impeach: ["Good. I'll call your lawyers.", "I'll get the resignation letter ready."], ruling: ["I'll let the court know.", "They'll say you're breaking the law, sir."],
    story: ["Okay. You're on at six.", "I'll see if I can get them to hold the story."], donor: ["He'll be happy to hear it.", "I'll send the money back tonight."], favor: ["I'll tell him it's done.", "He's not going to like that."], stump: ["I'll get the plane ready.", "Your call."], pledge: ["Everybody get that? Write it down!", "Okay, I guess we'll ask about something else."], debate: ["Good. We'll practice tonight.", "Then he'll be up there by himself, sir."],
    petition: ["Really? Thank you! I'll go tell everybody.", "Okay. I'll ask them to leave."], works: ["Great. We'll start building this month.", "Okay. We can look at it again next year."], overrun: ["They'll have the money by Monday.", "I'll send the crews home."],
    buyer: ["The money will be there Friday.", "I'll tell them no."], seize: ["I'll take care of it, sir.", "They're going to ask for something else, sir."], spy: ["I'll have him on a plane tonight.", "Give me a week with him, sir."], caught: ["Thank you, sir. I'll call his family.", "So we're just leaving him there?"], feud: ["Thank you, sir.", "I see."],
    bailoutOffer: ["The money will be there Friday.", "Okay. It's up to you."], offer: ["Good.", "Then no."],
  };
  // the three lines on the page when it comes in a folder: the numbers behind it
  function lines(S, me, m) {
    const c = S.c[me], PW = W(), h = H(), d = m.data || {}, first = h.line(S, me, m), out = [];
    switch (m.kind) {
      case "yields": out.push("10-year bonds at " + c.yld.toFixed(1) + "%.", "We borrow " + Math.abs(PW.view(S, me).deficitGdp).toFixed(1) + "% of GDP.", "We owe " + Math.round(PW.view(S, me).debtGdp) + "%."); break;
      case "rates": out.push("Prices up " + c.infl.toFixed(1) + "% in a year.", "The rate is " + c.rate.toFixed(2) + "%.", "Out of work: " + c.u.toFixed(1) + "%."); break;
      case "strike": out.push(first, "Prices are up " + c.infl.toFixed(1) + "%.", c.strike && c.strike.port ? "The ports are running at two thirds." : "Factories are down to half."); break;
      case "lane": { const l = PW.lane(S, d.l); out.push(first, l ? Math.round(l.open * 100) + "% of ships are getting through." : "", "Oil is at $" + Math.round(PW.worldPrice(S, "oil")) + "."); break; }
      case "draft": out.push(first, "We have " + Math.round(c.div) + " divisions.", "Dead: " + h.people(c.dead) + "."); break;
      case "border": out.push(first, "We've only got beds for half of them."); break;
      case "bailoutAsk": { const o = S.c[d.t]; out.push(first, "Their debt is " + Math.round(PW.debtRatio(o) * 100) + "% of GDP.", "Their bonds pay " + o.yld.toFixed(1) + "%."); break; }
      case "tariffed": out.push(first, "We sell them " + fmtBn(sold(S, me, d.t)) + " a year.", "We buy " + fmtBn(sold(S, d.t, me)) + "."); break;
      case "petition": { const i = PW.GROUPS.findIndex(function (g) { return g.id === d.g; }); out.push(first, i >= 0 && c.grp ? PW.GROUPS[i].name + ": " + Math.round(c.grp[i]) + " percent of them are with us." : "", d.amt ? "It costs " + h.money(d.amt) + "." : ""); break; }
      case "works": out.push(first, "It opens in " + month(S.day + d.days) + "."); break;
      case "overrun": { const w = (c.works || []).find(function (q) { return q.id === d.id; }); out.push(first, w ? "It was supposed to cost " + h.money(w.cost) + "." : ""); break; }
      case "buyer": out.push(first, "We owe " + Math.round(PW.debtRatio(c) * 100) + "% of GDP."); break;
      default: out.push(first);
    }
    return out.filter(Boolean).slice(0, 3);
  }
  function sold(S, from, to) { let v = 0; if (S.flow) for (let g = 0; g < W().GOODS.length; g++) v += S.flow[g][to][from] * S.P[g] * 0.365; return v; }
  const DEPT = { general: "The Joint Chiefs", treasury: "The Treasury", security: "The Security Service", bank: "The Central Bank", trade: "The Trade Office" };
  const SUBJ = { yields: "The bond market", rates: "Interest rates", tariffed: "Tariffs", unrest: "The crowds", draft: "Conscription", shells: "Ammunition", lane: "Shipping", cartel: "The oil quota", reserve: "The oil reserve", border: "The border", strike: "The strike", intel_weapons: "A site", intel_cluster: "A sickness", budgetVote: "The vote", bailoutAsk: "A loan", donor: "A donor", favor: "A favor", stump: "A trip", pledge: "A promise", debate: "The debate", polls: "The polls", offer: "An offer", warning: "The General", petition: "The people outside", works: "A proposal", overrun: "The bill", buyer: "The port", seize: "The port", spy: "The spy at the port", caught: "One of ours", feud: "The cabinet" };
  function carry(S, me, m) {
    const words = H().line(S, me, m), said = SAID[m.kind] || [null, null], call = isCall(m);
    return {
      who: caller(S, me, m), line: words, via: m.kind === "bill" ? "folder" : call ? "phone" : WALKS.test(m.kind) || m.critical ? "aide" : "any",
      kind: ECON.test(m.kind) ? "economy" : SECUR.test(m.kind) ? "security" : "people", urgent: !!m.critical || m.kind === "callToArms",
      wait: Math.max(10, Math.min(26, Math.round(5 + words.split(" ").length * 0.42))),            // long enough to hear him out
      memo: call || m.kind === "bill" ? null : { dept: DEPT[m.from] || "The Office", subject: SUBJ[m.kind] || "For your decision", body: lines(S, me, m), rec: m.opts[0].label },
      yes: said[0] || null, no: said[1] || null,
    };
  }

  CBZ.presPapers = { PAGE_W: PAGE_W, PAGE_H: PAGE_H, MARGIN: MARGIN, order: order, paint: paint, hit: hit, mapPick: mapPick, actions: actions,
    fmtBn: fmtBn, fmtPct: fmtPct, isCall: isCall, caller: caller, callerName: callerName, carry: carry, wants: wants, why: why, outcome: outcome };
  if (typeof module !== "undefined" && module.exports) module.exports = CBZ.presPapers;
})(typeof globalThis !== "undefined" ? globalThis : this);
