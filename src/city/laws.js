/* ============================================================
   city/laws.js — WHAT A RULER WRITES, AND WHAT IT COSTS SOMEBODY ELSE.

   Owner (2026-12-29): "can you lower taxes or add tariff on competing foreign companies to mine or one im invested in
   ... or give the one you invested in a tax break". A law here is a row in a book and four places that read the book:

     TARIFF     on a make, a company, a country, or everything foreign. The dealer's sticker shows the duty and you
                pay it, it goes into the treasury, the maker's share falls and his rival's rises, his country is sour
                about it and one morning may answer with one of its own
     EXEMPT     somebody's own businesses, or a company, pay no tax there. Your houses and shops pay tax at the rate
                of the country they stand in (city/zillow.js), so a lower rate is money in your pocket too
     CONTRACT   the state's road work: so much a day out of the treasury to whoever got it, till it is built
     BLIND      the police of a country look away from somebody: what he does weighs a third of what it did

   Whoever may write one: city/terms.js (a decree, or a clause of a deal: a favour asked for by somebody who paid for
   your campaign is one of these four). Kept in cityWorld.laws.

   API  CBZ.laws { tariff(country, key, type, pct, days) rate(country, key) any(country, key|null) duty(price, model, x, z)
          exempt(country, key, days) exempted(country, key) taxK(x, z)   contract(country, party, companyId, days)
          blind(country, key, days) seen(x, z)   list(country)   home(brand)   rivals(brand)   day() }
   LOAD: before terms.js. No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.laws) return;
  const g = CBZ.game || (CBZ.game = {}), num = function (v) { return isFinite(v) ? +v : 0; }, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, Q = function () { return CBZ.frontier && CBZ.frontier.realm || null; }, pol = function (id) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; };
  const save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); }, wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : g.cityWorld; return w ? w.laws || (w.laws = { day: day(), c: {} }) : { c: {} }; };
  const row = function (id) { const c = book().c; return c[id] || (c[id] = { t: {}, x: {}, b: {}, k: [] }); }, live = function (u) { return u == null || u > day(); };

  // where a make is built (Frontier: one of its countries by number; Gang City: the first and the second of its neighbours), and who makes it
  const HOME = { bison: 0, voltra: 0, kotori: 16, adler: 14, albion: 4, falcone: 5, vitesse: 5 }, OUT = ["kotori", "adler", "albion", "falcone", "vitesse"], MAKER = { kotori: ["kaido", "KAI"], bison: ["volante", "VLT"], voltra: ["volante", "VLT"], adler: ["volante", "VLT"], falcone: ["volante", "VLT"] };
  const brandOf = function (k) { return HOME[k] != null ? k : k === "kaido" || k === "KAI" ? "kotori" : k === "volante" || k === "VLT" ? "bison" : null; };
  function home(b) { const n = HOME[brandOf(b)]; if (n == null) return null; const q = Q(); if (q) return q.id(n); if (!n) return "republic"; const L = CBZ.COUNTRIES || []; return L.length ? L[n % L.length].id : "abroad"; }
  const rivals = function (b) { const mine = MAKER[brandOf(b)]; return mine && mine[0] === "kaido" ? "VLT" : "KAI"; };
  const nameOf = function (id) { const q = Q(), i = q ? q.index(id) : -1; if (q && i >= 0) return q.short(i); const r = pol(id); return r ? r.short || r.name : id; }, cap = function (s) { return String(s).replace(/^./, function (c) { return c.toUpperCase(); }); };

  // ================================================================ tariffs
  function any(c, k) { const t = row(c).t; if (k) return !!(t[k] && live(t[k].u) && t[k].p > 0); for (const q in t) if (t[q].p > 0 && live(t[q].u)) return true; return false; }
  const one = function (t, k) { const e = t[k]; return e && live(e.u) ? e.p : null; };
  // what is on a make in a country: the one on the make itself, else on its maker, its country, on everything foreign (0..1)
  function rate(c, k) {
    if (!book().c[c]) return 0; const t = row(c).t, b = brandOf(k) || k, m = MAKER[b], h = home(b); if (h === c) return (one(t, b) || 0) / 100;
    for (const q of [b, m && m[0], h, "foreign"]) if (q) { const v = one(t, q); if (v != null) return v / 100; } return 0;
  }
  const here = function (x, z) { const q = Q(); if (!q) return "republic"; const i = q.at(x, z); return i >= 0 ? q.id(i) : "republic"; };
  function duty(price, model, x, z) { const b = model && (model.brand || model.maker); if (!b || !g.cityWorld || !g.cityWorld.laws) return 0; if (x == null) { const p = CBZ.player && CBZ.player.pos; if (!p) return 0; x = p.x; z = p.z; } return Math.round(price * rate(here(x, z), b)); }
  function shares(sym, n) { if (sym && CBZ.stocks && CBZ.stocks.shock) safe(function () { CBZ.stocks.shock(sym, n); }); }
  function tariff(c, k, type, pct, days) {
    const L = row(c), was = rate(c, k), e = L.t[k] || (L.t[k] = { p: 0, ty: type || "all" }); e.p = Math.max(0, Math.min(400, num(pct))); e.u = days ? day() + days : null; e.ty = type || e.ty; if (!e.p) delete L.t[k];
    const d = (e.p / 100) - was, hit = k === "foreign" ? OUT : brandOf(k) ? [brandOf(k)] : OUT.concat(["bison", "voltra"]).filter(function (b) { return home(b) === k; });
    // (the price of a share hears of it once a day from one book, or a pen would print money)
    if (hit.length && L.m !== day() + k) { L.m = day() + k; const S = {}; for (const b of hit) { const m = MAKER[b]; if (m) S[m[1]] = 1; } for (const s in S) shares(s, -Math.max(-0.16, Math.min(0.16, d * 0.3))); if (d && hit.length < 4) shares(rivals(hit[0]), Math.max(-0.07, Math.min(0.07, d * 0.12))); }
    const H = {}; for (const b of hit) { const h = home(b); if (h && h !== c) H[h] = 1; } if (type === "country" && k !== c) H[k] = 1; const q = Q(); for (const h in H) if (q && q.index(h) >= 0 && q.index(c) >= 0) q.sour(q.index(c), q.index(h), d > 0 ? -Math.min(30, 4 + d * 60) : Math.min(14, 2 - d * 40), "tariff"); else if (CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(c, h, d > 0 ? -10 : 6); });
    if (d > 0) L.anger = Object.keys(H); save(); return true;
  }

  // ================================================================ taxes: at whose rate, and who pays none
  const mine = function () { const N = CBZ.net; return N && N.active ? "p:" + N.id : "p:me"; };
  function exempt(c, k, days) { row(c).x[k] = days ? day() + days : null; const s = CBZ.corps && (CBZ.corps.COMPANIES || []).find(function (q) { return q.id === k; }); if (s) shares(s.sym, 0.08); save(); return true; }
  function exempted(c, k) { const x = book().c[c] && row(c).x; return !!x && k in x && live(x[k]); }
  function taxK(x, z) { const c = here(x, z), r = pol(c); if (exempted(c, mine()) || exempted(c, "p:me")) return 0; return r && r.taxRate != null ? Math.max(0, Math.min(5, num(r.taxRate) / 0.1)) : 1; }

  // ================================================================ the state builds, and pays whoever it promised it to
  const PER = 900;
  function contract(c, P, company, days) { row(c).k.push({ p: P && P.key || null, n: P && P.name || "", you: !!(P && P.you), co: company || null, left: days || 10 }); save(); return true; }
  function blind(c, k, days) { row(c).b[k] = days ? day() + days : null; save(); return true; }
  // 0..1: how much of what you did counts here
  function seen(x, z) { if (!g.cityWorld || !g.cityWorld.laws) return 1; const c = here(x, z), b = book().c[c] && row(c).b; if (!b) return 1; for (const k of [mine(), "p:me", "player"]) if (k in b && live(b[k])) return 0.34; return 1; }

  // ================================================================ every morning
  function morning() {
    const B = book(), d = day(); if (B.day === d) return; const n = Math.min(5, d - num(B.day)); B.day = d; const q = Q();
    for (const c in B.c) {
      const L = B.c[c], r = pol(c); for (const k of ["x", "b"]) for (const e in L[k]) if (!live(L[k][e])) delete L[k][e]; for (const e in L.t) if (!live(L.t[e].u)) { delete L.t[e]; }
      // what comes over the border pays: more with a higher rate, until nobody brings any more
      let duty_ = 0; for (const b of OUT) { const p = rate(c, b), m = MAKER[b]; if (!p) continue; duty_ += 620 * p * Math.max(0, 1.25 - p) * (q && q.index(c) >= 0 ? 0.4 + 0.6 * q.income(q.index(c)) / 20000 : 1); if (m && CBZ.corps && CBZ.corps.debitCash) safe(function () { CBZ.corps.debitCash(m[0], 140 * p * n); }); }
      if (r && duty_ > 0) { r.treasury = num(r.treasury) + Math.round(duty_ * n); if (r.approval != null && duty_ > 500) r.approval = Math.max(0, r.approval - 0.3 * n); }
      L.k = L.k.filter(function (k) { const days = Math.min(n, k.left), pay = PER * days; if (!r || num(r.treasury) < pay) return false; r.treasury -= pay; k.left -= days; if (k.you && !k.co) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(Math.round(pay * 0.6)); if (CBZ.city && CBZ.city.note) CBZ.city.note("Road work, " + nameOf(c) + " +$" + Math.round(pay * 0.6), 3); } else if (CBZ.corps && CBZ.corps.creditRevenue) safe(function () { CBZ.corps.creditRevenue(k.co || "granite", pay); }); return k.left > 0; });
      // somebody it hurts answers, some morning in the first three
      if (L.anger && L.anger.length) { L.anger = L.anger.filter(function (h) { if (h === c || !pol(h)) return false; const w = CBZ.hash01 ? CBZ.hash01(d, h.length * 31 + (q ? q.index(h) : 1), 0x1a35) : 0.5; if (w > 0.4) return w < 0.85; const you = q && q.ruler(q.index(h)); if (you && you.you) return false; const mineNow = CBZ.terms && CBZ.terms.land.mine() === c; if (mineNow && CBZ.patrons && CBZ.patrons.foreign(h, c)) return false; if (!any(h, c)) { const p = 15 + 5 * Math.floor(w * 10); row(h).t[c] = { p: p, ty: "country", u: null }; shares("VLT", home("bison") === c ? -0.05 : 0); wire(cap(nameOf(h)) + " answers with " + p + "% on everything from " + nameOf(c) + "."); } return false; }); if (!L.anger.length) delete L.anger; }
    }
    save();
  }
  function list(c) { const L = book().c[c]; if (!L) return []; const o = []; for (const k in L.t) o.push({ k: "tariff", on: k, pct: L.t[k].p }); for (const k in L.x) o.push({ k: "exempt", on: k }); for (const k in L.b) o.push({ k: "blind", on: k }); for (const k of L.k) o.push({ k: "contract", on: k.co || k.n, left: k.left }); return o; }
  if (CBZ.onUpdate) { let t = 0; CBZ.onUpdate(46.61, function (dt) { if ((t += dt) < 2) return; t = 0; if (g.mode === "city" && g.state === "playing" && g.cityWorld && !(CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest())) morning(); }); }

  CBZ.laws = { tariff: tariff, rate: rate, any: any, duty: duty, exempt: exempt, exempted: exempted, taxK: taxK, contract: contract, blind: blind, seen: seen, list: list, home: home, rivals: rivals, day: morning };
})();
