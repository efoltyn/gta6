/* ============================================================
   city/sayline.js — SAY ANYTHING TO ANYBODY. T, or the bubble on a phone.

   Owner (2026-12-29): "we dont need a button to offer with presets but freedom". So there is one line to write on.
   You write what you would say, to whoever you stand before (or have on the phone), alone or with friends:

       "50000 and we have peace"     "I lend you 5 jets for 10 days"     "500 and you never saw me"
       "drop the tariff on Kotori or it's war"     "you're my Minister of War now"     "follow me"

   Under the line stands what he will understand: YOU GIVE, THEY GIVE. Enter says it, out loud, over your head. He
   says yes, no or his price (city/terms.js) and what was agreed happens there and then. His price is a question:
   Accept or Reject, or write another sum. A thing you could do by a word on his card ("hands up", "follow me") is
   done by saying it. A ruler with nobody before him writes a decree. In a room of players it is the chat as well,
   and what a player offers a player is his to accept (net/netterms.js).

   API  CBZ.sayLine { open(to), close(), isOpen, to(), send(text, to), hear(fn), examples(A, B) }
        hear(fn(text, him) -> true: it was for me)   another system that understands words
   LOAD: after terms.js, dialogue.js, running.js and before net/netui.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.sayLine || typeof document === "undefined" || !document.body) return;
  const g = CBZ.game || (CBZ.game = {}), safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const T = function () { return CBZ.terms; }, N = function () { return CBZ.net && CBZ.net.active ? CBZ.net : null; }, I = function () { return CBZ.interactions; };
  const HEAR = [], PAST = []; let el = null, inp = null, open = false, who = null, at = 0, acc = 0, seen = "", nth = -1;

  // ================================================================ whom
  const alive = function (p) { return p && !p.dead && p.pos && !(CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(p)); };
  function facing() {
    const P = CBZ.player; if (!P || !P.pos || P.dead) return null;
    // another player who stands before you is who you talk to, whatever somebody beside him has to ask
    const n0 = N(); if (n0 && CBZ.netRemoteActor) { const y = CBZ.cam ? CBZ.cam.yaw : 0; let b = null, bd = 5; for (const id of n0.players.keys()) { const r = CBZ.netRemoteActor(id); if (!alive(r)) continue; const dx = r.pos.x - P.pos.x, dz = r.pos.z - P.pos.z, d = Math.hypot(dx, dz); if (d < bd && Math.abs((r.pos.y || 0) - (P.pos.y || 0)) < 2.2 && (dx * -Math.sin(y) + dz * -Math.cos(y)) > d * 0.86) { b = r; bd = d; } } if (b) return b; }
    const cur = I() && I().currentCand && I().currentCand(), t = cur && cur.t; if (alive(t) && (t.kind || t.vendor || t.netKind || t.name) && t.group && !t.isAnimal && !t.animal && t.pos.x != null && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < 6) return t;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw); let b = null, bd = 6.5;
    const see = function (p) { if (!alive(p) || p.child || p.isAnimal || p === P || Math.abs((p.pos.y || 0) - (P.pos.y || 0)) > 2.2) return; const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz); if (d > 6.5) return; const c = d > 0.6 ? (dx * fx + dz * fz) / d : 1, s = d * (1.7 - c); if (c > 0.25 && s < bd) { bd = s; b = p; } };
    for (const p of CBZ.cityPeds || []) see(p); for (const p of CBZ.cityCops || []) see(p); const n = N(); if (n && CBZ.netRemoteActor) for (const id of n.players.keys()) { const r = CBZ.netRemoteActor(id); if (r) see(r); }
    return b;
  }
  // whoever is on the line with him: said into the phone, answered out of it
  function onPhone() {
    const A = CBZ.phoneApps, c = A && A.conv && A.conv(); if (!c || c.state !== "talk" || c.dialing || !A.reply || !T()) return null; const id = String(c.id || ""), n = +(/:(\d+)$/.exec(id) || [])[1], f = CBZ.frontier; let B = null;
    if (/^peer:/.test(id)) B = T().player(n); else if (/^land:/.test(id) && f && f.realm) B = T().country(f.realm.id(n)); else if (/^gen:/.test(id) && CBZ.generals) B = CBZ.generals.party(n); else if (/^leader:/.test(id)) B = T().country(id.slice(7)); else if (/^patron:/.test(id) && CBZ.patrons) B = CBZ.patrons.party(id.slice(7)); else { const p = CBZ.cityLedgerLive ? safe(function () { return CBZ.cityLedgerLive(id); }, null) : null; B = p ? T().of(p) : null; }
    B = Object.assign({ key: "tel:" + id }, B || { name: c.name, ped: null }); B.name = c.name || B.name; B.far = true; B.phone = true; if (B.net == null) { B.say = function (l) { if (!A.reply(l) && CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: B.name, text: l }); }; B.choose = function (l, L) { if (!A.reply(l, L)) B.say(l); }; } return B;
  }
  const party = function (t) { return !t ? null : t.key ? t : T() ? T().of(t) : null; };
  const nameOf = function (B) { const p = B && B.ped; if (!B) return ""; if (B.net != null || B.far || B.rules || B.gang) return B.name; if (p && CBZ.cityBadgeName) { const b = safe(function () { return CBZ.cityBadgeName(p); }, ""); if (b) return b; } return p && p.nameKnown ? p.name : p && p.job && !/none|unemployed/i.test(p.job) ? "the " + String(p.job).toLowerCase() : "them"; };

  // ================================================================ three sentences somebody in his place could say (a tap writes one, his to change)
  let hints = null;                                                // (what whoever opened the line has in mind: city/takeover.js at the desk)
  function examples(A, B) {
    if (open && hints) return hints.slice(0, 3); const L = [], t = T(); if (!t) return L; const W = t.land;
    if (!B) { if (A.country) L.push("20% tariff on Kotori", "Lower taxes by 2%", "Pardon everyone we hold"); return L; }
    const Me = CBZ.presidentMeet, own = B.visitor && Me && Me.words ? safe(function () { return Me.words(B.visitor, B.ped); }, null) : null; if (own && own.length) return own.slice(0, 3);
    if (A.country && B.country) { if (W.foe(A.country) === B.country) L.push("$20,000 from the treasury and we have peace", "Peace, and you pay us $2,000 a day for 10 days"); else L.push("I'll lend you 5 jets for 10 days", "Open trade between us", "A pact, and you get 40 rifles"); return L.slice(0, 3); }
    if (B.country || B.governor) return ["$10,000 for a lower tax on my company", "Drop the tariff on Kotori", "Step down or I'll shoot you"];
    if (B.cop) return g.wanted > 0 ? ["$" + (500 * Math.max(1, g.wanted)) + " and you never saw me", "Please let me go"] : ["$1,000 a week and you leave my people alone"];
    if (B.gang) return ["Peace between us for 10 days", "$5,000 and you leave my people alone", "20% of what I make for your protection"];
    if (B.mine) return ["You're my right hand now", "Follow me", "Give me your gun"];
    return ["$200 and you come with me", "How much for your car?", "Vote for me"];
  }

  // ================================================================ the line
  const CSS = "#sayLine{position:fixed;left:50%;bottom:19vh;transform:translateX(-50%);width:min(560px,calc(100vw - 32px));z-index:62;display:none;font-family:inherit;color:#fff;pointer-events:auto}#sayLine.on{display:block}" +
    "#sayLine .in{display:flex;align-items:center;gap:10px;background:rgba(14,16,20,.86);border-radius:12px;padding:10px 14px}#sayLine .to{flex:none;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;color:rgba(255,255,255,.62)}" +
    "#sayLine input{flex:1;min-width:0;background:none;border:0;outline:0;color:#fff;font:500 17px/1.3 inherit;font-family:inherit;padding:2px 0;user-select:text;-webkit-user-select:text}#sayLine input::placeholder{color:rgba(255,255,255,.38)}" +
    "#sayLine button{appearance:none;border:0;font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}#sayLine .go{flex:none;background:#fff;color:#111;border-radius:8px;padding:7px 14px;font-weight:600;font-size:14px;display:none}#sayLine.has .go{display:block}" +
    "#sayLine .deal{display:none;margin-top:8px;background:rgba(14,16,20,.78);border-radius:12px;padding:10px 14px;gap:20px;font-size:14.5px;line-height:1.4}#sayLine .deal.on{display:flex}#sayLine .deal div{flex:1;min-width:0}#sayLine .deal b{display:block;font-weight:500;font-size:12.5px;color:rgba(255,255,255,.55)}#sayLine .deal .no{color:#ffb4a2}" +
    "#sayLine .ex{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}#sayLine .ex button{background:rgba(14,16,20,.62);border-radius:9px;padding:8px 12px;font-size:14px;color:rgba(255,255,255,.88);text-align:left}#sayLine.has .ex{display:none}" +
    "body.saying #interact,body.saying #survVerbs{visibility:hidden!important}body.touch #sayLine,#sayLine.touch{bottom:auto;top:calc(10px + env(safe-area-inset-top))}@media (orientation:landscape){body.touch #sayLine{width:min(560px,calc(100vw - 372px))}}@media (orientation:portrait){body.touch #sayLine{top:calc(190px + env(safe-area-inset-top))}}#sayBtn{position:fixed;z-index:41;width:46px;height:46px;border-radius:50%;border:0;background:rgba(14,16,20,.5);display:none;align-items:center;justify-content:center;padding:0;touch-action:manipulation}#sayBtn.on{display:flex}#sayBtn svg{width:23px;height:23px;display:block}";
  function build() {
    if (el) return; const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    el = document.createElement("div"); el.id = "sayLine"; el.innerHTML = '<div class="in"><span class="to"></span><input type="text" maxlength="240" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="send" aria-label="Say something"><button class="go" type="button">Say</button></div><div class="deal"><div class="a"></div><div class="b"></div></div><div class="ex"></div>'; document.body.appendChild(el); inp = el.querySelector("input");
    ["pointerdown", "touchstart", "mousedown", "click", "wheel"].forEach(function (k) { el.addEventListener(k, function (e) { e.stopPropagation(); }); });
    inp.addEventListener("input", function () { at = 0.14; el.classList.toggle("has", !!inp.value.trim()); });
    inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); go(); } else if (e.key === "Escape") { e.preventDefault(); close(); } else if (e.key === "Tab" || e.key === "ArrowDown") { e.preventDefault(); const L = examples(T() && T().you(), party(who)); if (L.length) { nth = (nth + 1) % L.length; inp.value = L[nth]; el.classList.add("has"); at = 0.02; } } else if (e.key === "ArrowUp" && PAST.length) { e.preventDefault(); inp.value = PAST[PAST.length - 1]; el.classList.add("has"); at = 0.05; } });
    inp.addEventListener("keyup", function (e) { e.stopPropagation(); }); inp.addEventListener("blur", function () { setTimeout(function () { if (open && document.activeElement !== inp && CBZ.touchMode) close(); }, 260); });
    el.querySelector(".go").addEventListener("click", go);
    el.querySelector(".ex").addEventListener("click", function (e) { const b = e.target.closest("button"); if (!b) return; inp.value = b.textContent; el.classList.add("has"); at = 0.02; inp.focus(); });
  }
  const text = function (n, s) { if (n.textContent !== s) n.textContent = s; };
  function draw() {
    const A = T() && T().you(), B = party(who), s = inp.value.trim(); text(el.querySelector(".to"), B ? "To " + nameOf(B) : N() ? "To everybody" : A && A.country ? "To the country" : "");
    inp.placeholder = B ? "Say or offer anything" : A && A.country ? "Order something" : N() ? "Say something" : "Say something";
    const ex = el.querySelector(".ex"), L = s ? [] : examples(A, B), k = L.join("|"); if (k !== seen) { seen = k; ex.textContent = ""; L.forEach(function (t) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; ex.appendChild(b); }); }
    const deal = el.querySelector(".deal"), a = deal.querySelector(".a"), b = deal.querySelector(".b"); let on = false; a.textContent = b.textContent = "";
    if (s && T() && A) {
      const r = safe(function () { return T().read(s, A, B || A); }, { c: [] }); if (r.c.length) {
        on = true; const him = B || (A.country ? A : null); const put = function (n, h, L, no) { if (!L.length) return; const t = document.createElement("b"); t.textContent = h; n.appendChild(t); L.forEach(function (w) { const q = document.createElement("div"); q.textContent = w; if (no) q.className = "no"; n.appendChild(q); }); };
        if (!B) { put(a, A.country ? "You order" : "Nobody hears it", T().words(r.c.map(function (q) { return Object.assign({}, q, { by: "a" }); }), A, A).gives.concat(T().words(r.c, A, A).both)); }
        else { const w = T().words(r.c, A, B); put(a, "You give", w.gives); put(b, "They give", w.takes); put(a, "Both", w.both); const no = T().why(r.c.filter(function (q) { return q.by === "a"; }), A, B); if (no) put(a, "", [no.line], true); if (r.threat) put(b, "Or else", [r.threat.k === "war" ? "War" : r.threat.k === "kill" ? "You shoot" : r.threat.text || "You make them regret it"]); }
      }
    }
    deal.classList.toggle("on", on);
  }
  function show(to, some) {
    if (g.mode !== "city" || g.state !== "playing" || !CBZ.player || CBZ.player.dead) return false; const tel = to || some ? null : onPhone(); if (CBZ.cityMenuOpen && !to && !tel) return false; build(); hints = some || null; who = some && !to ? null : to || tel || facing(); open = true; at = 0; nth = -1; seen = "?"; inp.value = ""; el.classList.remove("has"); el.classList.toggle("touch", !!CBZ.touchMode); el.classList.add("on"); document.body.classList.add("saying");
    const K = CBZ.keys; if (K) for (const k in K) K[k] = false; draw(); inp.focus({ preventScroll: true }); setTimeout(function () { if (open) inp.focus({ preventScroll: true }); }, 0); if (who && who.pos) hold(who, 9); return true;
  }
  function close(keep) { if (!open) return; open = false; el.classList.remove("on"); document.body.classList.remove("saying"); inp.blur(); }
  function hold(p, s) { if (!p || !p.pos || p.netKind || p.rage || p.state === "fight") return; p.pause = Math.max(p.pause || 0, s); p._faceT = s; if (p.state === "walk" && !p.controlled) p.state = "idle"; if (CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, CBZ.player.pos.x, CBZ.player.pos.z, 1); }); }
  function go() { const s = inp.value.trim(), to = who; close(); if (s) { PAST.push(s); if (PAST.length > 20) PAST.shift(); send(s, to); } }

  // ================================================================ said
  const says = function (p, line, secs) { if (!line || !p) return; if (CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(p, line, { secs: secs || Math.min(5, 2 + line.length * 0.045), force: true, important: true }); }); else if (CBZ.citySay) CBZ.citySay(p, line, "#fff", secs || 3); };
  const later = function (s, f) { setTimeout(function () { if (g.mode === "city" && CBZ.player && !CBZ.player.dead) f(); }, s * 1000); };
  const mark = function (B) { return B.ped || null; };
  function answerOf(B, line) { if (!line) return; if (B.say) B.say(line); else if (B.ped) says(B.ped, line); else if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: B.name, text: line }); }
  function send(s, to) {
    const n = N(), P = CBZ.player, B = party(to); if (/^\//.test(s) && n) { n.chat(s); return { chat: true }; }
    says(P, s, 3.2); if (n) n.chat(s); if (to && to.pos) hold(to, 7);
    for (const f of HEAR) if (safe(function () { return f(s, B); }, false)) return { heard: true };
    const t = T(); if (!t) return {}; const A = t.you();
    if (B && B.phone && !t.read(s, A, B).c.length && onCall(s)) return { word: true };
    if (B && B.net != null) { if (CBZ.netTerms) CBZ.netTerms.offer(s, B, A); return { net: true }; }
    if (!B) { if (!A.country) return {}; const r = t.read(s, A, A); if (!r.c.length) return {}; const d = t.decree(r.c, A); if (CBZ.city && CBZ.city.note) CBZ.city.note(d.line, 3.5); return d; }
    // said to his face it is an order and no deal: his guards, his police, his own hands take him, whichever stands on the card
    if (B.ped && !B.phone && NOW.test(s) && word("detain them", to, B)) return { word: true };
    const r = t.read(s, A, B);
    if (!r.c.length) { if (word(s, to, B)) return { word: true }; if (r.threat && threat(B, r.threat)) return { threat: true }; small(s, B); return {}; }
    const o = t.put(r.c, A, B, r.threat); if (o.own) { if (CBZ.city && CBZ.city.note) CBZ.city.note(o.line, 3); return o; }
    later(0.9 + Math.min(1.4, s.length * 0.012), function () { reply(o, A, B, r.threat); }); return o;
  }
  // his answer; a price is a question of his: Accept, Reject, or another sum on the line
  function reply(o, A, B, th) {
    if (B.ped && B.ped.dead) return; answerOf(B, o.line); if (o.honest) { if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(45, "bribery", { x: B.ped.pos.x, z: B.ped.pos.z }); }); return; }
    if (o.ok) { if (B.ped && !B.phone) { hold(B.ped, 4); if (CBZ.verbs && CBZ.verbs.shake) safe(function () { CBZ.verbs.shake(CBZ.verbs.playerActor(), B.ped); }); } return; }
    if (o.more && B.ped && !B.phone) ask(B, o.line, function () { const c = T().top(o.c, o.more), no = T().why(c, A, B); if (no) { says(B.ped, no.who && no.who.you ? "Come back when you have it." : no.line); if (no.who && no.who.you && CBZ.city && CBZ.city.note) CBZ.city.note(no.line, 3); return; } const d = T().run(c, A, B); says(B.ped, d.ok ? "Deal." : d.line); });
    else if (o.more && B.choose) B.choose(o.line, [{ id: "yes", label: "Accept", run: function () { const c = T().top(o.c, o.more), d = T().run(c, A, B); return { ok: d.ok, line: d.ok ? "Good. It is done." : d.line }; } }, { id: "no", label: "Reject", run: function () { return { ok: true, line: "Then not." }; } }]);
    else if (th) threat(B, th);
  }
  function ask(B, line, yes) { const J = I(); if (!J || !J.then) return; J.then(B.ped, [{ id: "terms-yes", label: "Accept", fn: yes }, { id: "terms-no", label: "Reject", fn: function () { says(B.ped, ["Your choice.", "Then no.", "As you like."][Math.floor((line.length * 7) % 3)]); } }], { secs: 25, person: true, reach: 7, armed: true }); }
  // he does what his kind does when somebody says that to him
  function threat(B, th) { const p = B.phone ? null : B.ped; if (!p || p.netKind || !p.pos) return false; const J = I(), c = J && J._raw ? null : null; if (th.k === "war") return false; const o = option(p, /threaten/i); if (o) return fire(p, o); if (p.gang || (p.aggr || 0) > 0.6) { p.rage = CBZ.player; p.state = "fight"; return true; } if (CBZ.cityFlee) { safe(function () { CBZ.cityFlee(p, CBZ.player.pos.x, CBZ.player.pos.z); }); return true; } return false; }

  // ================================================================ a word that stands on his card, said instead of pressed
  const STOP = /\b(?:the|a|an|to|me|my|you|your|him|her|them|please|now|and|of|on|at|in|it|i|we|us|with|for|come|here|hey)\b/g, bare = function (s) { return String(s).toLowerCase().replace(/[^a-z ]/g, " ").replace(STOP, " ").replace(/\s+/g, " ").trim(); };
  const NOW = /\b(?:(?:you'?re|you are|he'?s|she'?s) under arrest|(?:guards?|officers?|men|boys)[,!.]? *(?:arrest|seize|take|cuff|grab|detain|hold)|(?:arrest|seize|cuff|detain) (?:him|her|them|this (?:man|woman|clown|traitor))|hands behind your back)\b/i;
  const SAME = [[/^(?:yes|yeah|yep|ok|okay|sure|deal|fine|agreed|all right|alright|i accept|accepted|you have it)\b/i, /^(?:accept|yes\b|agree|take it)/i], [/^(?:no|nope|never|not a chance|forget it|no way|i refuse|get lost)\b/i, /^(?:reject|no\b|refuse)/i], [/\b(?:follow me|come with me|with me|let'?s go)\b/i, /^(?:follow|come|join|recruit)/i], [/\b(?:wait here|stay here|hold here|don'?t move|stay)\b/i, /^(?:hold|wait|stay)/i], [/\b(?:hands up|get your hands up|this is a robbery|give me (?:all )?your money)\b/i, /^(?:mug|rob|hands up|threaten)/i], [/\b(?:cuff|arrest|detain|take) (?:him|her|them)\b/i, /^(?:detain|arrest|cuff)/i], [/\b(?:kill|shoot|whack) (?:him|her|them)\b/i, /^(?:kill|shoot)/i], [/\b(?:go home|you can go|dismissed|get lost|leave)\b/i, /^(?:dismiss|go home|send off|let go)/i], [/\b(?:work for me|join (?:me|us|my gang)|come work)\b/i, /^(?:recruit|hire|join)/i]];
  function options(p) { const J = I(); if (!J || !J.candidateOf && !J.approach) return []; const c = J.currentCand && J.currentCand(); if (!c || c.t !== p) return []; const L = safe(function () { return J.listOf(c); }, []), out = []; for (const r of L) { out.push({ c: c, o: r.opt, l: String(r.label || "") }); const nx = r.opt && r.opt.next ? safe(function () { return r.opt.next(p); }, []) : []; for (const q of nx || []) out.push({ c: c, o: q, l: typeof q.label === "function" ? safe(function () { return q.label(p); }, "") : String(q.label || ""), step: true }); } return out; }
  const option = function (p, re) { return options(p).find(function (x) { return re.test(x.l); }); };
  function fire(p, x) { if (x.step) { const f = x.o.fn || x.o.onSelect; if (!f) return false; safe(function () { f(p, I().ctx()); }); return true; } return !!safe(function () { return I().fireOn(x.c, x.o); }, false); }
  function word(s, to, B) {
    if (!to || !to.pos) return false; const L = options(to); if (!L.length) return false; for (const m of SAME) if (m[0].test(s)) { const x = L.find(function (q) { return m[1].test(q.l); }); if (x) return fire(to, x); }
    const w = bare(s); if (!w || w.split(" ").length > 5) return false; const x = L.find(function (q) { const l = bare(q.l); return l.length > 2 && (" " + w + " ").indexOf(" " + l + " ") >= 0; }); return x ? fire(to, x) : false;
  }
  // ... and on the telephone the same: what stands on the glass, said into it. "Come to my office" is Invite, "I'll come to you" is Visit
  const CALL = [["visit", /\b(?:(?:i'?ll|i will|i can|can i|may i|let me|i want to|i'?d like to) (?:come|visit|stop by|drop by|see you)|come to (?:you|yours|your \w+)|meet at your|your (?:place|office|house|palace))\b/i], ["come", /\b(?:come (?:here|over|by|in|round|around|quick|now|alone|see me|and see me|to (?:me|my|mine|the))|come$|get (?:over )?here|get in here|let'?s (?:meet|talk in person|sit down)|meet (?:me|here|up|with me|in my|at my)|see me|see you in my|visit me|(?:in|to|at) my (?:office|house|place|palace))\b/i], ["yes", /^(?:yes|yeah|yep|ok|okay|sure|deal|fine|agreed|i accept|accept|accepted|done|you have a deal)\b/i], ["no", /^(?:no|nope|never|not a chance|forget it|reject|i refuse|no deal|no way)\b/i], ["threat", /\b(?:or else|i'?ll (?:kill|end|ruin|bury|destroy|hurt|get) you|you'?re dead|watch your back|you will regret|you'?ll regret)\b/i]];
  const LOOKS = { yes: /^(?:accept|yes|agree|deal|take it)/i, no: /^(?:reject|no\b|refuse|decline)/i, come: /^(?:invite|come|let'?s meet|call .* in|bring)/i, visit: /visit|i'?ll come|host/i, threat: /threat/i };
  function onCall(s) {
    const Ap = CBZ.phoneApps, c = Ap && Ap.conv && Ap.conv(), L = c && c.choices || []; if (!L.length || !Ap.choose) return false;
    const pick = function (o) { if (!o) return false; later(0.7, function () { safe(function () { Ap.choose(o.id); }); }); return true; };
    for (const q of CALL) if (q[1].test(s)) { const o = L.find(function (x) { return x.id === q[0]; }) || L.find(function (x) { return LOOKS[q[0]].test(String(x.label || "")); }); if (o) return pick(o); }
    const w = bare(s); if (!w || w.split(" ").length > 6) return false; return pick(L.find(function (x) { const l = bare(x.label); return l.length > 2 && (" " + w + " ").indexOf(" " + l + " ") >= 0; }));
  }
  // nothing to weigh in it: he says something back, as anybody would
  const TALK = [[/^(?:hi|hey|hello|yo|good (?:morning|evening|day))\b/i, ["Hey.", "Hello.", "Do I know you?", "Evening."]], [/how are you|what'?s up|how is it going/i, ["Can't complain.", "Long day.", "Same as yesterday."]], [/who are you|your name/i, null], [/where (?:is|are|can)/i, ["Ask somebody who lives here.", "Your phone has a map, no?"]], [/thank/i, ["Sure.", "Don't mention it."]], [/fuck|idiot|stupid|asshole|bitch/i, ["Say that again.", "Watch your mouth.", "Nice. Real nice."]], [/\?$/, ["I couldn't tell you.", "Why do you ask?", "Hard to say."]], [/./, ["If you say so.", "Uh huh.", "What do you want from me?", "Right."]]];
  function small(s, B) { const p = B.phone ? null : B.ped; if (B.phone && B.say) later(0.8, function () { B.say(["I'm listening.", "Go on.", "And what do you want?"][s.length % 3]); }); if (!p) return; later(0.8, function () { for (const t of TALK) if (t[0].test(s)) { let l = t[1] ? t[1][(s.length + (p.name || "").length + (PAST.length * 3)) % t[1].length] : null; if (!l) { p.nameKnown = true; l = p.name + ". And you?"; } says(p, l); return; } }); }

  // ================================================================ the key, and on a phone the bubble
  addEventListener("keydown", function (e) {
    if (open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || g.mode !== "city" || g.state !== "playing") return; const a = document.activeElement; if (a && /^(?:INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if (e.key === "t" || e.key === "T" || e.key === "Enter" && N()) { if (show()) { e.preventDefault(); e.stopPropagation(); } }
  });
  // (the mouse stays the camera's while one writes: he looks at whom he speaks to, and a click is no shot)
  ["mousedown", "pointerdown"].forEach(function (k) { addEventListener(k, function (e) { if (open && !CBZ.touchMode && !(el && el.contains(e.target))) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); });
  let btn = null; function bubble() {
    if (!CBZ.touchMode) { if (btn) btn.classList.remove("on"); return; }
    if (!btn) { build(); btn = document.createElement("button"); btn.id = "sayBtn"; btn.type = "button"; btn.setAttribute("aria-label", "Say something"); btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"><path d="M4 5h16v11h-8.5L7 20v-4H4z"/></svg>'; document.body.appendChild(btn); ["touchstart", "pointerdown", "mousedown"].forEach(function (k) { btn.addEventListener(k, function (e) { e.stopPropagation(); }); }); btn.addEventListener("click", function (e) { e.stopPropagation(); show(); }); }
    const t = open || CBZ.cityMenuOpen && !onPhone() || g.mode !== "city" || g.state !== "playing" || !CBZ.player || CBZ.player.dead ? null : onPhone() || facing() || (N() ? {} : T() && T().land.mine() && !CBZ.player.driving ? {} : null); btn.classList.toggle("on", !!t); if (!t) return;
    // (over the words, by the same thumb: systems/touch_layout.js wordPlace gives their right edge and their foot)
    const w = CBZ.wordPlace && CBZ.wordPlace(); btn.style.right = (w ? Math.max(12, innerWidth - w.x) : 210) + "px"; btn.style.bottom = (w ? Math.max(12, innerHeight - w.y + 3 * 52 + 12) : 24) + "px";
  }
  if (CBZ.onAlways) CBZ.onAlways(47.4, function (dt) {
    if (open) { if (g.state !== "playing" || g.mode !== "city" || CBZ.player && CBZ.player.dead) { close(true); return; } if (who && who.pos) { const P = CBZ.player.pos; if (!alive(who) || Math.hypot(who.pos.x - P.x, who.pos.z - P.z) > 9) { who = null; draw(); } } if (at > 0 && (at -= dt) <= 0) draw(); }
    if ((acc += dt) < 0.25) return; acc = 0; bubble();
  });
  CBZ.sayLine = { phone: onPhone, open: show, close: close, get isOpen() { return open; }, to: facing, send: send, hear: function (f) { HEAR.push(f); }, examples: examples, reply: reply, ask: ask, _el: function () { return el; }, _draw: draw };
})();
