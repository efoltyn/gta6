/* ============================================================
   city/windowman.js: THE MAN AT THE LIT WINDOW. (Gang City, Frontier)

   Three in the morning, the street is empty, one window up there is lit. Somebody
   who cannot sleep stands at it (city/household.js says who is up; his name and
   face are his flat's, city/neighbours.js). He sees what lies in his line of sight:
   under a lamp, in headlights, or close; not in the dark across the street, not
   round a corner, not your face if it is covered.

     one of two   calls down that he is ringing the police, and does. You have the
                  time it takes to find a telephone
     the other    says nothing and steps back, and the light goes out. He knows
                  you by daylight. The next day he comes up to you before his house:
                  three hundred dollars and he was asleep
     whoever died there: when somebody comes to ask for him that night
                  (city/missed.js) the window opens and he says what he saw

   A REAL BODY IN A REAL ROOM'S CORNER behind that one pane, one at a time, never
   appearing while you look. What he saw is saved with the city (w.window), four at
   most, three days.

   Cost: one look a second at the flats that are lit near you; one body, five sheets.

   API  CBZ.cityWindow
     man()            { p, id, x, y, z } who stands there now | null
     saw(what, x, z, c)   something happened there (cityCrime tells it; missed.js its dead) -> did he see it
     calls(c)         he saw how this one died and is at his window: the body | null
     answer(what)     "pay" | "nothing" | "never"
     list() caller()  for tools
   Flag: CONFIG.WINDOW_MAN (?cfg_WINDOW_MAN=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.cityWindow) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.WINDOW_MAN == null) CFG.WINDOW_MAN = true;
  const NEAR = 52, KEEP = 75, PRICE = 300, DAYS = 3;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const dark = function () { const h = hour(); return h >= 22 || h < 5; }, PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  // what is worth a telephone call, and what he would say it was
  const WHAT = { murder: "what you did to that man", "store robbery": "you with that shop", robbery: "you with that money", "armed-robbery": "you with that gun", mugging: "you and that poor devil", burglary: "you at that door", gta: "you at that car", carjacking: "you at that car", "vehicular-assault": "you run him down", assault: "what you did to that man", "shots-fired": "you with that gun", bombing: "what you left there" };
  let L = [], W = null, M = null, S = null, acc = 0;          // what was seen; the ledger; who stands there now; who has come to you by day

  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (!w) return; w.window = L.map(function (q) { const o = {}; for (const k in q) if (k.charAt(0) !== "_") o[k] = q[k]; return o; }); if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit, 0); }
  function load(w) { L = w && Array.isArray(w.window) ? w.window.filter(function (q) { return q && q.id && q.n; }) : []; }

  /* ---- whose window */
  function panes(b, x0, x1, z0, z1, y0, y1) {
    const out = [], A = b.windows || []; for (let i = 0; i < A.length; i++) { const w = A[i]; if (!w || w.shattered || w.y == null || w.y < y0 || w.y > y1 || w.x < x0 || w.x > x1 || w.z < z0 || w.z > z1) continue; const onX = (w.hw || 0) < (w.hd || 0), ox = b.ox || 0, oz = b.oz || 0; if ((onX ? w.hd : w.hw) < 0.4) continue; out.push({ x: w.x, y: w.y, z: w.z, hw: onX ? w.hd : w.hw, hh: w.hh || 0.7, nx: onX ? (w.x < ox ? -1 : 1) : 0, nz: onX ? 0 : w.z < oz ? -1 : 1 }); }
    return out;
  }
  // from up there to where you stand: nothing between
  function clear(w, q, y) { const x = w.x + w.nx * 0.3, z = w.z + w.nz * 0.3; if (CBZ.clearLineOfFire) return !!safe(function () { return CBZ.clearLineOfFire(x, w.y + 0.2, z, q.x, y, q.z); }, true); return !(CBZ.wallBetween && CBZ.wallBetween(x, z, q.x, q.z, y)); }
  const faces = function (w, q) { const dx = q.x - w.x, dz = q.z - w.z, d = Math.hypot(dx, dz) || 1; return (dx * w.nx + dz * w.nz) / d > 0.35; };
  function choose(P) {
    const HH = CBZ.household; if (!HH || !HH.flats) return null; const F = HH.flats(), n = night(); let best = null, bd = 1e9;
    for (let i = 0; i < F.length; i++) {
      const f = F[i], cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, up = f.y0 - P.y; if (!f.id || up < 2.2 || up > 16 || Math.abs(cx - P.x) > NEAR || Math.abs(cz - P.z) > NEAR || hash(cx + n * 1.7, cz - n * 2.3 + f.k, 0x7a1) > 0.45 || !HH.flatLit(f) || CBZ.fitoutLiveOn && CBZ.fitoutLiveOn(f.b, f.k)) continue;
      for (const w of panes(f.b, f.x0 - 0.7, f.x1 + 0.7, f.z0 - 0.7, f.z1 + 0.7, f.y0, f.y1)) { const d = hyp(w, P); if (d < 12 || d > NEAR || d >= bd || !faces(w, P) || !clear(w, P, P.y + 1.5) || CBZ.leave && !CBZ.leave.unseen({ x: w.x, y: f.y0, z: w.z })) continue; bd = d; best = { f: f, w: w }; }
    }
    return best;
  }
  // a corner of his room: the wall behind him, the ceiling, the two sides, in the light of his lamp
  function corner(w, y0) {
    if (!THREE || !THREE.Mesh) return null; const G = new THREE.Group(), warm = new THREE.MeshBasicMaterial({ color: 0x7a5a35 }), dim = new THREE.MeshBasicMaterial({ color: 0x4a3620 }), wide = Math.max(1.6, w.hw * 2 + 0.7), deep = 2.3, tall = 2.55, put = function (a, b, x, y, z, rx, ry, m) { const o = new THREE.Mesh(new THREE.PlaneGeometry(a, b), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); G.add(o); };
    put(wide, tall, 0, tall / 2, -deep, 0, 0, warm); put(wide, deep, 0, tall, -deep / 2, Math.PI / 2, 0, warm); put(deep, tall, -wide / 2, tall / 2, -deep / 2, 0, Math.PI / 2, dim); put(deep, tall, wide / 2, tall / 2, -deep / 2, 0, -Math.PI / 2, dim);
    G.position.set(w.x - w.nx * 0.16, y0, w.z - w.nz * 0.16); G.rotation.y = Math.atan2(w.nx, w.nz); G.name = "window-man"; const A = CBZ.city && CBZ.city.arena; if (A && A.root) A.root.add(G); return G;
  }
  function pull(m, on) { const w = m.w, r = 0.35; if (CBZ.cityInteriorGlowHideBox) safe(function () { CBZ.cityInteriorGlowHideBox(w.x - (w.nx ? r : w.hw), w.x + (w.nx ? r : w.hw), w.y - w.hh, w.y + w.hh, w.z - (w.nz ? r : w.hw), w.z + (w.nz ? r : w.hw), on); }, 0); }
  function appears(q) {
    if (!CBZ.cityPostNpc) return; const f = q.f, w = q.w, NB = CBZ.cityNeighbours, he = NB ? safe(function () { return NB.who(f.b.ox || 0, f.b.oz || 0, f.u || { id: f.id, n: 0, floor: f.k }); }, null) : null; if (NB && NB.gone(f.id) || CBZ.residents && CBZ.residents.body(f.id + "|0")) return; const y0 = f.y0 + 0.1;
    const p = safe(function () { return CBZ.cityPostNpc(w.x - w.nx * 0.5, w.z - w.nz * 0.5, { src: "window-man", pin: true, job: "resident", archetype: "resident", kind: "civilian", floorY: y0, face: Math.atan2(w.nx, w.nz), gender: he ? he.gender : "m", name: he && he.name || undefined, rng: CBZ.seedStream ? CBZ.seedStream(he ? he.seed : "window:" + f.id) : undefined, aggr: 0.1, wealth: 0.3 });
    if (p && he && CBZ.residents) CBZ.residents.body(f.id + "|0", p); }, null); if (!p) return;
    M = { p: p, f: f, w: w, id: f.id, n: p.name, g: he ? he.gender : p.gender || "m", s: he ? he.seed : "window:" + f.id, y0: y0, G: corner(w, y0), t: 0, saw: null }; pull(M, true);
    const A = CBZ.city && CBZ.city.arena; if (A && A._lightCandidates) { M.lamp = { x: w.x - w.nx * 1.3, y: y0 + 2.2, z: w.z - w.nz * 1.3, kind: "lamp", ref: { broken: false } }; A._lightCandidates.push(M.lamp); }
  }
  function goes(outLight) {
    const m = M; M = null; if (!m) return;
    const strike = function () { if (m.G) { if (m.G.parent) m.G.parent.remove(m.G); m.G.traverse && m.G.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); } const A = CBZ.city && CBZ.city.arena, C = A && A._lightCandidates, i = C ? C.indexOf(m.lamp) : -1; if (i >= 0) C.splice(i, 1); if (!outLight) pull(m, false); };
    if (m.p.dead) CBZ.unseen(spot(m), strike); else strike();          // (shot at his window: the room he lies in does not blink out)
    if (!m.p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(m.p); }, 0); if (outLight) { M0 = m; M0.till = night(); }          // (his light is out for the rest of the night: the pane stays empty)
  }
  const spot = function (m) { return { x: m.w.x, y: m.y0, z: m.w.z, r: 1.4, h: 2.6 }; };
  let M0 = null;                                             // whose light went out: his pane stays dark till morning

  /* ---- what he sees */
  function lit(P, q) {
    const N = CBZ.nightSight; if (CBZ.playerFlashlight && CBZ.playerFlashlight.beam && CBZ.playerFlashlight.beam.on) return 1; if (!N) return 1;
    return Math.max(+safe(function () { return N.lampLevel(q.x, q.z); }, 0) || 0, safe(function () { return N.inHeadlights(q.x, q.z); }, 0) ? 1 : 0);
  }
  function saw(what, x, z, c) {
    const P = CBZ.player, m = M; if (m && m.saw && c && m.saw.what === "murder" && !m.saw.c && m.t < 1) { m.saw.c = c.id; m.saw.v = c.n; save(); return true; }       // (the crime was called in a moment before the case was opened)
    if (!m || m.p.dead || m.saw || !WHAT[what] || !P || !P.pos || m.p.state === "flee") return false;
    const at = { x: P.pos.x, z: P.pos.z }, d = hyp(m.w, at); if (d > 60 || !faces(m.w, at) || !clear(m.w, at, (P.pos.y || 0) + 1.4)) return false;
    if (d > 15 && lit(P, at) < 0.12 && what !== "shots-fired" && what !== "murder") return false;                        // (across a dark street he sees that something moves)
    const hidden = !!g.cityMasked, b = m.f.b, dr = b.door || (m.f.l && m.f.l.building && m.f.l.building.door) || null, rec = { id: m.id, n: m.n, g: m.g, s: m.s, what: what, c: c ? c.id : null, v: c ? c.n : "", d: night(), h: Math.round(hour()), x: dr ? dr.x : m.w.x + m.w.nx * 2, z: dr ? dr.z : m.w.z + m.w.nz * 2, mask: hidden ? 1 : 0, w: { x: m.w.x, y: m.w.y, z: m.w.z, hw: m.w.hw, hh: m.w.hh, nx: m.w.nx, nz: m.w.nz }, st: "saw" };
    m.saw = rec; m.t = 0; m.calls = hash(m.w.x + night() * 3.1, m.w.z, 0x7a4) < 0.5; L = L.filter(function (q) { return q.id !== m.id && night() - q.d < DAYS; }); L.push(rec); while (L.length > 4) L.shift(); save(); return true;
  }
  function watch(dt, P) {
    const m = M, p = m.p; m.t += dt; if (p.dead) { const r = m.saw; if (r) { r.st = "closed"; save(); } goes(false); return; }
    if (CBZ.fitoutLiveOn && CBZ.fitoutLiveOn(m.f.b, m.f.k) || (hyp(m.w, P) > KEEP || !dark() && !m.stay) && CBZ.unseen(spot(m))) { goes(false); return; }      // (far off or morning: once nobody sees the window)
    const r = m.saw; if (!r) return;
    if (m.calls) {
      if (m.t > 1.4 && !m.said) { m.said = 1; safe(function () { return CBZ.speech.say(p, "I saw that! I'm calling the police!", { secs: 3, force: true, ear: 60 }); }, 0); }
      if (m.t > 5 && m.said === 1) { m.said = 2; if (p.group) p.group.rotation.y += Math.PI; }                                     // (he turns to the telephone)
      if (m.t > 10) { r.st = "told"; save(); if (!r.mask && CBZ.cityCrime) { inside = true; rings(r, P); inside = false; } tellMissed(r); goes(true); }
    } else if (m.t > (m.stay || 3.5)) goes(true);
  }
  // (he saw it with his own eyes: the crime's own stars, city/missed.js accuse)
  function rings(r, q) { if (CBZ.cityMissed && CBZ.cityMissed.accuse) CBZ.cityMissed.accuse(r.what, q, 50); else safe(function () { CBZ.cityCrime(50, { x: q.x, z: q.z, type: r.what, instant: true, firsthand: true }); }, 0); }
  function tellMissed(r) { if (!r.c || r.mask || !CBZ.cityMissed) return; const c = CBZ.cityMissed.list().filter(function (q) { return q.id === r.c; })[0]; if (c && CBZ.cityMissed.told) CBZ.cityMissed.told(c); }
  // she stands down there asking, and he is at his window tonight
  function calls(c) {
    if (M && !M.p.dead && M.saw && M.saw.c === c.id) return M.p; const r = L.filter(function (q) { return q.c === c.id && q.st === "saw" && q.w; })[0]; if (!r || CBZ.cityNeighbours && CBZ.cityNeighbours.gone(r.id)) return null;
    const HH = CBZ.household, f = HH && HH.flats ? HH.flats().filter(function (q) { return q.id === r.id; })[0] : null; if (!f) return null; if (M0) { pull(M0, false); M0 = null; } if (M) goes(M.id !== f.id && !M.p.dead);      // (somebody else stands at his: he steps back and his light goes out)
    appears({ f: f, w: r.w }); if (!M) return null; M.saw = r; M.calls = false; M.stay = 14; r.st = "told"; save(); return M.p;        // (a light goes on up there, and he is at his window)
  }
  let inside = false;
  function wrap() {
    const f = CBZ.cityCrime; if (typeof f !== "function" || f._windowWrap) return;
    const w = function (n, o) { const r = f.apply(this, arguments); if (M && !inside && o && o.type) safe(function () { return saw(o.type, o.x, o.z, null); }, 0); return r; };
    for (const k in f) if (Object.prototype.hasOwnProperty.call(f, k) && k.charAt(0) === "_") w[k] = f[k]; w._windowWrap = true; CBZ.cityCrime = w;
  }

  /* ---- by daylight: he comes up to you before his house */
  const talk = function (p, line, secs) { if (S) S.log.push(line); safe(function () { return CBZ.speech.say(p, line, { secs: secs || Math.max(2.6, line.length * 0.06), force: true, ear: 20 }); }, 0); };
  function meets(r) {
    const E = CBZ.cityErrand; if (!E || !CBZ.cityPostNpc) return false; const q = { x: r.x, y: 0, z: r.z }; if (CBZ.leave && !CBZ.leave.unseen(q)) return false;
    const p = safe(function () { return CBZ.cityPostNpc(r.x, r.z, { src: "window-day", job: "resident", archetype: "resident", kind: "civilian", gender: r.g, name: r.n, rng: CBZ.seedStream ? CBZ.seedStream(r.s) : undefined, aggr: 0.2, wealth: 0.3 }); }, null); if (!p) return false;
    E.hold(p); S = { r: r, p: p, ph: "come", t: 0, go: 0, log: [] }; rows(p); return true;
  }
  function leaves() { const s = S; S = null; if (!s) return; if (s.p.dead) return; if (CBZ.cityErrand) CBZ.cityErrand.free(s.p); if (CBZ.leave && CBZ.leave.go) safe(function () { return CBZ.leave.go(s.p, { tag: "window-man" }); }, 0); }
  function tells(r) { r.st = "told"; save(); if (r.c) tellMissed(r); else if (CBZ.cityCrime) { inside = true; rings(r, r); inside = false; } }
  function day(dt, P) {
    const s = S, r = s.r, p = s.p; s.t += dt; if (p.dead || p.ko > 0 || p.rage || p.surrender || p.state === "flee" || p.state === "fight") { r.st = p.dead ? "closed" : r.st; save(); S = null; if (!p.dead) { p.controlled = false; p._navOk = false; } return; }
    if (hyp(P, p.pos) > 90) { leaves(); return; }
    if (s.ph === "come") { if (hyp(P, p.pos) < 2) { CBZ.cityErrand.stand(p); if (CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, P.x, P.z, 1); }, 0); s.ph = "ask"; s.t = 0; talk(p, "You. I don't sleep. I saw " + WHAT[r.what] + (r.h < 6 || r.h > 21 ? " in the night." : "."), 3.6); return; } if (s.t > 40) { leaves(); return; } if ((s.go -= dt) <= 0) { s.go = 0.6; CBZ.cityErrand.go(p, P.x, P.z); } return; }
    if (CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, P.x, P.z, dt * 4); }, 0);
    if (s.ph === "ask") { if (s.t > 3.4 && !s.price) { s.price = true; talk(p, "Three hundred, and I was asleep.", 3); } if (s.t > 18 || s.t > 4 && hyp(P, p.pos) > 8) { talk(p, "Suit yourself."); s.ph = "end"; s.t = 0; s.tell = true; } return; }
    if (s.ph === "end" && s.t > 3) { if (s.tell) tells(r); leaves(); }
  }
  function answer(what) {
    const s = S; if (!s || s.ph !== "ask" || !s.price) return false; const r = s.r, p = s.p; let tell = false;
    if (what === "pay") { const C = CBZ.city; if (!C || !C.spend || !C.spend(PRICE)) return false; p.cash = (p.cash | 0) + PRICE; if (CBZ.sfx) CBZ.sfx("coin"); r.st = "closed"; talk(p, "I sleep very well."); }
    else if (what === "nothing") { const gun = CBZ.cityHasGun && CBZ.cityHasGun() && !g.cityHolstered ? 0.35 : 0, ok = 0.3 + gun + Math.min(1, (g.respect || 0) / 200) * 0.3 > hash(r.x + r.d, r.z, 0x7a7); if (ok) { r.st = "closed"; talk(p, "No. Nothing. I was asleep."); } else { tell = true; talk(p, "I've got neighbours. They're listening."); } }
    else if (what === "never") { tell = true; talk(p, "No? Then it doesn't matter who I tell."); } else return false;
    save(); s.ph = "end"; s.t = 0; s.tell = tell; return true;
  }
  const asks = function () { return !!S && S.ph === "ask" && !!S.price; }, ROWS = [
    { id: "window-pay", slot: "e", prio: 60, label: "Pay $" + PRICE, what: "pay", ok: function () { return asks() && (g.cash | 0) >= PRICE; } },
    { id: "window-nothing", slot: "k", prio: 59, label: "Threaten", what: "nothing", ok: asks },
    { id: "window-never", slot: "j", prio: 58, label: "Deny it", what: "never", ok: asks }];
  function rows(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor) return;
    for (const r of ROWS) I.registerFor(p, { id: r.id, slot: r.slot, prio: r.prio, campaignSafe: true, label: r.label, canShow: function () { return !!S && S.p === p && r.ok(); }, onSelect: function () { answer(r.what); } });
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { return asks() ? { name: S.p.name || "", set: ROWS.filter(function (r) { return r.ok(); }).map(function (r) { return { id: r.id, label: r.label, fn: function () { answer(r.what); } }; }) } : null; });        // (by the thumb: city/interactions.js)

  function tick(dt) {
    if ((acc += dt || 0.016) < 0.25) return; const d = acc; acc = 0; if (g.mode !== "city" || CFG.WINDOW_MAN === false) { if (M) goes(false); if (S) S = null; return; } if (g.state !== "playing") return;
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; if (M) goes(false); S = null; load(w); } wrap();
    const P = CBZ.player && CBZ.player.pos; if (!P) return; if (M0 && (M0.till !== night() || !dark() && !M0.stay)) { pull(M0, false); M0 = null; }
    if (S) { day(d, P); return; }
    if (M) { watch(d, P); return; }
    if ((pickT += d) < 1) return; pickT = 0;
    if (dark()) { if (!CBZ.player.driving && !M0) { const q = choose(P); if (q) appears(q); } return; }
    const h = hour(); if (h < 8 || h >= 20 || CBZ.player.driving || CBZ.cityMissed && CBZ.cityMissed.seeker()) return;
    for (const r of L) if (r.st === "saw" && !r.mask && night() - r.d >= (r.h < 6 ? 1 : 1) && night() - r.d <= DAYS && Math.hypot(r.x - P.x, r.z - P.z) < 45 && !(CBZ.cityNeighbours && CBZ.cityNeighbours.gone(r.id))) { if (meets(r)) return; }
  }
  let pickT = 0;
  CBZ.onUpdate(41.97, tick);
  CBZ.cityWindow = { man: function () { return M ? { p: M.p, id: M.id, x: M.w.x, y: M.w.y, z: M.w.z, nx: M.w.nx, nz: M.w.nz, saw: M.saw } : null; }, saw: saw, calls: calls, answer: answer, list: function () { return L; }, caller: function () { return S; }, _choose: choose };
})();
