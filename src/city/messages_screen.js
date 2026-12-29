/* ============================================================
   city/messages_screen.js: MESSAGES ON THE GLASS. The drawing half of city/messages.js: city/phone.js hands over its canvas, its touch and
   its keyboard (ui) and this file lays the app out.

     threads    everybody you have written with, the newest first; the gang's chat is one of them. New: anybody, by his name
     thread     what was written, when he has it and when he has read it, whether he is writing; what he asks, with the answers under it;
                a place is a picture of it, and a tap puts it on the map. The line to write on, and the pin that sends where you stand
     newmsg     his name, and who has it: everybody who lives here is in it (city/folks.js), friends first

   A tap on the name is his account on Holler, the receiver rings him.
   PUBLIC: CBZ.messagesScreen = { draw(ui, page, id), changed() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.messagesScreen) return;
  const M = function () { return CBZ.messages; }, F = function () { return CBZ.folks; }, HS = function () { return CBZ.hollerScreen; }, GC = function () { const c = CBZ.gangChat; return c && c.has() ? c : null; }, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const W = 512; let ui = null, c = null, C = null, AT = "";
  const T = function (s, x, y, col, al, bl) { c.fillStyle = col || C.text; c.textAlign = al || "left"; c.textBaseline = bl || "middle"; c.fillText(s, x, y); }, line = function (x, y) { c.fillStyle = C.line; c.fillRect(x, y, W - x - 28, 2); };
  // a face where there is one, else the letter
  function head(x, y, r, acc, name) { if (acc && HS() && HS().head) HS().head(ui, x, y, r, F().of(acc)); else ui.avatar(x, y, r, name, "#46556b"); }
  function receiver(x, y, r, col) { c.save(); c.translate(x, y); c.rotate(-0.6); c.fillStyle = col; ui.rr(-r, -r * 0.22, r * 2, r * 0.44, r * 0.18); c.fill(); ui.rr(-r * 1.08, -r * 0.22, r * 0.48, r * 0.68, r * 0.18); c.fill(); ui.rr(r * 0.6, -r * 0.22, r * 0.48, r * 0.68, r * 0.18); c.fill(); c.restore(); }
  function pin(x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y - r * 0.3, r * 0.62, Math.PI * 0.86, Math.PI * 0.14); c.lineTo(x, y + r); c.closePath(); c.fill(); c.fillStyle = "#10151d"; c.beginPath(); c.arc(x, y - r * 0.3, r * 0.24, 0, 6.2832); c.fill(); }
  // ================================================================ everybody you have written with
  function threads() {
    const L = M().threads(), g = GC(), rows = []; ui.header("Messages"); ui.font(26, "800"); T("New", W - 34, 87, C.blue, "right"); ui.hit(W - 110, 56, 110, 64, function () { ui.go("newmsg"); }, false, "New message");
    if (g) { const l = g.list(), z = l[l.length - 1]; L.push({ gang: true, name: g.name(), text: z ? (z.f === "me" ? "You: " : z.f ? z.f.split(" ")[0] + ": " : "") + z.t : g.size() + " people", when: "", unread: g.unread(), at: z ? z.d * 24 + z.h : 0 }); L.sort(function (a, b) { return b.at - a.at; }); }
    for (const t of L) rows.push(function (y) {
      const h = 98; if (t.gang) ui.avatar(58, y + h / 2, 31, t.name, "#d68910"); else head(58, y + h / 2, 31, t.acc, t.name); ui.font(21, "500"); const w = c.measureText(t.when).width; T(t.when, W - 26, y + 34, C.dim, "right");
      ui.font(27, t.unread ? "800" : "700"); T(ui.lines(t.name, W - 150 - w, 1)[0] || t.name, 106, y + 33); ui.font(23, t.unread ? "700" : "500"); T(ui.lines(t.text, W - 178, 1)[0] || "", 106, y + 67, t.unread ? C.text : C.dim); if (t.unread) ui.badge(W - 44, y + 67, t.unread);
      line(106, y + h - 2); ui.hit(0, y, W, h, function () { if (t.gang) ui.go("chat"); else ui.go("thread", t.id); }, true, "Open " + t.name); return h;
    });
    if (!rows.length) rows.push(ui.empty("Nobody has written.")); ui.page("threads", 118, rows);
  }

  // ================================================================ one of them
  const STATE = function (m, id) { return m.s === -1 ? m.w || "Not delivered" : m.s === 2 ? "Read" : m.s === 1 ? "Delivered" : /^u:/.test(id) ? "He gets it when he is here" : "Sent"; };
  function thread(id) {
    const m = M(), t = m.thread(id); id = t.id; m.read(id); const a = t.acc && F() ? F().of(t.acc) : null, Ap = CBZ.phoneApps; ui.header(t.name, function () { ui.stop(); ui.go("threads"); }); const sub = t.role || a && a.town || ""; if (sub) { ui.font(21, "500"); T(ui.lines(sub, W - 170, 1)[0] || "", W / 2, 120, C.dim, "center"); }
    if (a && HS() && !/^(?:all|n:)/.test(id)) ui.hit(120, 56, W - 240, 74, function () { ui.stop(); ui.holler("who", t.acc); }, false, t.name); if (t.line) { receiver(W - 50, 88, 17, C.green); ui.hit(W - 100, 56, 100, 70, function () { ui.stop(); ui.ring(Ap && Ap.call(t.line)); }, false, "Call"); }
    const rows = [], top = 138, foot = ui.wide ? ui.B : ui.BAR - 86, most = W - 130; let day = null, L = t.l, own = -1; for (let i = L.length - 1; i >= 0; i--) if (L[i].m === 1) { own = i; break; }
    if (!L.length) rows.push(function (y) { head(W / 2, y + 74, 50, t.acc, t.name); ui.font(23, "500"); const q = a && a.bio ? ui.lines(a.bio, W - 90, 2) : []; q.forEach(function (l, i) { T(l, W / 2, y + 150 + i * 30, C.dim, "center"); }); return 220; });
    L.forEach(function (e, i) {
      if (e.d !== day) { day = e.d; rows.push(function (y) { ui.font(20, "600"); T("Day " + (e.d + 1) + ", " + clock(e), W / 2, y + 22, C.dim, "center"); return 44; }); }
      if (e.m === 2) { rows.push(function (y) { ui.font(21, "500"); T(ui.lines(e.x, W - 60, 1)[0] || "", W / 2, y + 20, C.dim, "center"); return 40; }); return; }
      const me = e.m === 1, late = i && L[i - 1].d === e.d && e.h - L[i - 1].h > 0.75;
      rows.push(function (y) {
        let o = 5; if (late) { ui.font(20, "600"); T(clock(e), W / 2, y + 20, C.dim, "center"); o = 40; } if (e.f && (!i || L[i - 1].f !== e.f || L[i - 1].m === 1)) { ui.font(20, "700"); T(e.f, 36, y + o + 12, C.dim); o += 28; }
        if (e.at) { const w = 300, h = 168, x = me ? W - 24 - w : 24, im = HS() && HS().pic({ k: "air", x: e.at.x, z: e.at.z, r: 62, h: 58, a: 0.7, n: 0 }); c.save(); ui.rr(x, y + o, w, h, 22); c.clip(); c.fillStyle = "#24304a"; c.fillRect(x, y + o, w, h); if (im) { const k = Math.max(w / im.width, h / im.height); c.drawImage(im, (im.width - w / k) / 2, (im.height - h / k) / 2, w / k, h / k, x, y + o, w, h); } const p = F() && F().place(e.at.x, e.at.z) || ""; c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(x, y + o + h - 40, w, 40); ui.font(22, "700"); T(ui.lines(e.at.n ? e.at.n + (p ? ", " + p : "") : (me ? "You are here" : "I am here") + (p ? ", " + p : ""), w - 30, 1)[0], x + 16, y + o + h - 19, "#fff"); c.restore(); pin(x + w / 2, y + o + h / 2 - 22, 26, C.red); ui.hit(x, y + o, w, h, function () { const r = Ap && Ap.gps(e.at.x, e.at.z, e.at.n || (me ? "Meeting" : t.name)); if (r && r.msg) ui.toast(r.msg, r.ok); }, true, "Location"); o += h + 6; }
        if (!e.at || e.x !== "I am here.") { ui.font(26, "500"); const Q = ui.lines(e.x, most - 40, Infinity), w = Math.max.apply(null, Q.map(function (l) { return c.measureText(l).width; })) + 40, h = Q.length * 33 + 20, x = me ? W - 24 - w : 24; c.fillStyle = me ? e.s === -1 ? "#5a2b30" : C.blue : "#2a3242"; ui.rr(x, y + o, w, h, 22); c.fill(); Q.forEach(function (l, k) { T(l, x + 20, y + o + 13 + k * 33, C.text, "left", "top"); }); o += h; }
        if (e.a && !me) { ui.font(20, "600"); T(e.a, 36, y + o + 15, C.dim); o += 28; }
        if (i === own && !/^s:/.test(id)) { ui.font(20, "600"); T(STATE(e, id), W - 32, y + o + 14, e.s === -1 ? "#ff938c" : C.dim, "right"); o += 28; }
        if (t.ask && t.ask.n === e.n) { let bx = 24, by = y + o + 10; for (const q of t.ask.choices) { ui.font(25, "700"); const bw = c.measureText(q.label).width + 44; if (bx + bw > W - 16 && bx > 24) { bx = 24; by += 64; } c.strokeStyle = C.blue; c.lineWidth = 3; ui.rr(bx, by, bw, 52, 26); c.stroke(); T(q.label, bx + bw / 2, by + 27, C.blue, "center"); ui.hit(bx, by - 4, bw, 60, function () { m.choose(id, q.id); }, true, q.label); bx += bw + 14; } o = by + 62 - y; }
        return o + 4;
      });
    });
    // he is writing
    if (t.writing) rows.push(function (y) { c.fillStyle = "#2a3242"; ui.rr(24, y + 6, 92, 50, 24); c.fill(); for (let i = 0; i < 3; i++) { c.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(ui.clock() * 6 - i * 0.9)); c.fillStyle = C.text; c.beginPath(); c.arc(50 + i * 20, y + 31, 6, 0, 6.2832); c.fill(); } c.globalAlpha = 1; return 64; });
    rows.forEach(function (r) { r.col = 0; }); const now = id + ":" + (L.length ? L[L.length - 1].n : 0) + (t.writing ? "w" : "") + (t.ask ? "a" : "") + (own >= 0 ? L[own].s : ""); if (now !== AT) { AT = now; ui.bottom("thread", top, rows, foot); } ui.page("thread", top, rows, foot);
    if (/^n:/.test(id) || t.acc === "news") return; ui.right(function () {
      const y = ui.wide ? ui.T + 20 : foot + 12, all = id === "all"; pin(46, y + 30, 20, C.blue); ui.hit(8, y - 6, 74, 72, function () { const p = CBZ.player && CBZ.player.pos; if (p) m.send(id, /^(?:u:|all$)/.test(id) ? "I am here." : "Come here, please.", { at: p }); }, false, "Send location");
      ui.field(86, y, W - 110, { key: "thread:" + id, ph: "Message", max: 240, send: function (s) { m.send(id, s); }, input: function () { m.writes(id); }, all: all });
      if (ui.wide && a) { head(W / 2, y + 170, 64, t.acc, t.name); ui.font(23, "500"); ui.lines(a.bio || "", W - 60, 3).forEach(function (l, i) { T(l, W / 2, y + 264 + i * 30, C.dim, "center"); }); }
    });
  }
  const clock = function (e) { return CBZ.clock && CBZ.clock.textAt ? CBZ.clock.textAt(e.h) : Math.floor(e.h) + ":" + ("0" + Math.floor(e.h % 1 * 60)).slice(-2); };

  // ================================================================ to whom
  let LAST = "", FOUND = [];
  function newmsg() {
    ui.header("New message", function () { ui.stop(); ui.go("threads"); }); const o = { key: "find", ph: "Name", max: 40, send: function () { if (FOUND[0]) { ui.stop(); ui.go("thread", FOUND[0].id); } }, live: true }; ui.field(24, 126, W - 48, o); const q = ui.typed("find").v.trim(), rows = [], P = CBZ.player && CBZ.player.pos;
    if (q !== LAST || !FOUND.length) {
      LAST = q; FOUND = []; const had = new Set(), put = function (id, name, sub, acc) { if (!id || had.has(id)) return; had.add(id); FOUND.push({ id: id, name: name, sub: sub || "", acc: acc || null }); }, low = q.toLowerCase(), N = CBZ.netPhone && CBZ.netPhone.on() ? CBZ.netPhone.contacts() : [];
      if (N.length > 1 && !q) put("all", "Everybody here", (N.length + 1) + " people"); for (const n of N) if (!q || n.name.toLowerCase().indexOf(low) >= 0) put(n.id, n.name, "Here", n.id);
      if (P) for (const m of CBZ.cityPeds || []) if (m && m.nameKnown && !m.dead && m.name && m.pos && Math.hypot(m.pos.x - P.x, m.pos.z - P.z) < 60 && (!q || m.name.toLowerCase().indexOf(low) >= 0)) { const id = F().id(m), a = id && F().of(id); if (a && a.kind === "person") put(id, a.name, a.bio || a.town, id); }
      const crew = function (k) { return /^gang:/.test(k.id) ? 1 : 0; };
      for (const k of safe(function () { return CBZ.phoneApps.contacts(); }, []).slice().sort(function (a, b) { return crew(a) - crew(b); })) { if (/^(?:peer|u|facility|police-dispatch)/.test(k.id) || k.chat || q && k.name.toLowerCase().indexOf(low) < 0) continue; const id = M().canon(k.id, k.name); put(id, k.name, k.role, F().ofLine(id)); }
      if (q.length > 1) for (const id of F().find(q, P && F().place(P.x, P.z), 24)) { const a = F().of(id); put(id, a.name, a.bio || a.town, id); }
    }
    for (const f of FOUND) rows.push(function (y) { const h = 86; head(58, y + h / 2, 28, f.acc, f.name); ui.font(27, "700"); T(ui.lines(f.name, W - 130, 1)[0] || f.name, 102, y + h / 2 - (f.sub ? 15 : 0)); if (f.sub) { ui.font(21, "500"); T(ui.lines(f.sub, W - 130, 1)[0] || "", 102, y + h / 2 + 18, C.dim); } line(102, y + h - 2); ui.hit(0, y, W, h, function () { ui.stop(); ui.go("thread", f.id); }, true, "Write to " + f.name); return h; });
    if (!rows.length) rows.push(ui.empty(q ? "Nobody by that name." : "Write a name.")); ui.page("newmsg", 196, rows);
  }

  CBZ.messagesScreen = { draw: function (u, page, id) { ui = u; c = u.ctx; C = u.C; if (page === "thread" && id) thread(id); else if (page === "newmsg") newmsg(); else threads(); }, changed: function () { return M() ? M().changed() + (GC() ? GC().changed() * 1e6 : 0) : 0; }, clear: function () { AT = ""; } };
})();
