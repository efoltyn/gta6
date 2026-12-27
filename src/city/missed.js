/* ============================================================
   city/missed.js: SOMEBODY WAITS FOR HIM. (Gang City, Frontier)

   Whoever dies by your hand, or in front of you, was expected at home. That
   evening, or the next one if it was dark already, his wife or his brother or his
   mother goes to where he was last seen. She stands there a while. Then she asks
   whoever is about, with his picture in her hand, and you too if you are near.

     who she is    the one he really had (city/social.js couples), else one of his
                   name: a wife, a mother, a brother, a sister, a father, a husband.
                   Never a child
     what they say those who saw it say what they saw: what you wore, or only that
                   you had a mask on. Whoever saw it and is dead says nothing. The
                   others are sorry
     what you say  that you never saw him; that it was you; nothing; or you give
                   her money. If they told her what the man had on and you still
                   have it on, she can see it
     then          she knows and goes to the police; or she comes again, three
                   nights in all, and asks. When the ambulance had him she does not
                   ask where he is but who did it

     the morning   a sheet with his picture on the lamp post nearest to the place,
                   until somebody takes it down
     the police    ask for a man in what you had on. An officer who sees you in it
                   knows you; and they come to your door at night
                   (city/motelcaller.js). Three days, or until they have talked to you

   ONE AT A TIME IN A DISTRICT, five in all: it is a story, not a crowd. Soldiers and
   policemen have others who ask for them. Nights you are elsewhere go by the same
   way, without bodies.

   ONE LIST, saved with the city (w.missed). Cost: a look four times a second at five
   records; one body while you are within 110 m.

   API  CBZ.cityMissed
     list()            the open cases
     wants()           somebody has told the police about you: the case | null (three nights)
     seeker()          { p, c, ph } who is out there now, for tools
 cleared(c)        they have talked to you about it
 accuse(type, at)  somebody points at you: the crime's own stars
     counts(p) relative(p, mate) likeness(p) wore(outfit)    city/hospital.js asks the same
     report(q)         somebody who lived has told them: { n, g, x, z, look, wore, rel, how }
     bereave(q)        somebody died of it later: his people come and ask who did it
     answer(what)      "never" | "me" | "saw" | "money" | "what"
   Flag: CONFIG.MISSED (?cfg_MISSED=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.cityMissed) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.MISSED == null) CFG.MISSED = true;
  const NEAR = 110, MOST = 5, NIGHTS = 3, ASKS = 5, MONEY = 200;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const late = function () { const h = hour(); return h >= 20 ? h - 20 : h < 6 ? h + 4 : -1; };                  // hours since eight in the evening; -1 by day
  const PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const seeded = function (s) { return CBZ.seedStream ? CBZ.seedStream(s) : Math.random; };
  const first = function (n) { return String(n || "").split(" ")[0]; }, last = function (n) { return String(n || "").split(" ").slice(1).join(" "); };

  // what a stranger remembers of what you had on. What everybody wears proves nothing
  const WORE = { street: "ordinary clothes", civvies: "ordinary clothes", basics: "ordinary clothes", hoodie: "a hoodie", tracksuit: "a tracksuit", wifebeater: "a white undershirt", puffer: "a puffer jacket", denim_jacket: "a denim jacket", varsity: "a varsity jacket", hiker: "hiking clothes",
    fisherman: "a fisherman's oilskins", ski: "a ski jacket", ski_patrol: "a ski patrol jacket", cabincrew: "a cabin crew uniform", bartender: "black, like a barman", athletic: "a sports kit", racer: "a racing suit", dress: "an evening dress", sundress: "a summer dress", blouse: "a blouse", security: "a guard's uniform",
    inmate: "prison clothes", inmate_tank: "prison clothes", inmate_orderly: "prison clothes", inmate_chapel: "prison clothes", detective: "a plain suit", leather: "a leather jacket", tactical: "all black", suit: "a suit", designer: "expensive clothes", tuxedo: "a tuxedo", homeless: "rags" };
  function wore(o) { return !o ? "ordinary clothes" : WORE[o.id] || (/police/i.test(o.id + o.name) ? "a police uniform" : /army|military|soldier/i.test(o.id + o.name) ? "an army uniform" : /gang/i.test(o.id + o.tier) ? "gang colours" : "dark clothes"); }

  let L = [], W = null, S = null, LAST = null, acc = 0;                    // the cases; the ledger they came from; who is out there now

  /* ---- the book */
  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (!w) return; w.missed = L.map(function (c) { const o = {}; for (const k in c) if (k.charAt(0) !== "_") o[k] = c[k]; o.rel = { k: c.rel.k, n: c.rel.n, g: c.rel.g, s: c.rel.s }; return o; }); if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit, 0); }
  function load(w) { drop(); for (const c of Array.from(UP.keys())) unhang(c); L = w && Array.isArray(w.missed) ? w.missed.filter(function (c) { return c && c.n && c.rel; }).map(function (c) { return JSON.parse(JSON.stringify(c)); }) : []; }
  function district(x, z) { const E = CBZ.cityEcon, d = E && E.districtAt ? safe(function () { return E.districtAt(x, z); }, "") : ""; return d + ":" + Math.round(x / 600) + ":" + Math.round(z / 600); }
  const open = function (c) { return c.st === "open" || c.st === "police" && night() - c.tell < NIGHTS; };

  // somebody people miss: a grown man or woman with a name and a life of his own
  function counts(p) {
    return !!(p && p.name && p.pos && !p.child && !(CBZ.cityIsChild && CBZ.cityIsChild(p)) && !p.cop && p.kind !== "cop" && !p.swat && p.organization !== "military" && p.organization !== "state" && p.kind !== "military" && p.kind !== "soldier" &&
      !p._vip && !p.companion && !p._motelCaller && !p.isPlayer && (p.kind == null || p.kind === "civilian" || p.gang));
  }
  const ONE = { wife: "f", mother: "f", sister: "f", husband: "m", father: "m", brother: "m" };
  function relative(p, mate) {
    const man = !(p.gender === "f" || p.female), h = hash(p.pos.x * 3.1, p.pos.z * 1.7, 0x5e1), r = seeded("missed:" + p.name + ":" + Math.round(p.pos.x));
    if (mate && mate.name && !mate.dead) return { k: man ? "wife" : "husband", n: mate.name, g: ONE[man ? "wife" : "husband"], s: "missed:" + mate.name, _p: mate };
    const k = p.gang ? (h < 0.55 ? "mother" : h < 0.85 ? "brother" : "sister") : h < 0.38 ? (man ? "wife" : "husband") : h < 0.6 ? "mother" : h < 0.78 ? "brother" : h < 0.93 ? "sister" : "father";
    const nm = CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(r, ONE[k]); }, "") : ""; return { k: k, n: ((first(nm) || "Rosa") + " " + last(p.name)).trim(), g: ONE[k], s: "missed:" + p.name + ":" + k };
  }
  // who stood where he could see him fall and you do it
  function saw(p) {
    const P = CBZ.player, out = []; if (!P || !P.pos || !CBZ.cityPeds) return out;
    for (const q of CBZ.cityPeds) {
      if (q === p || !q || q.dead || q.ko > 0 || !q.pos || q.culled || q._parked || q.child || Math.abs((q.pos.y || 0) - (p.pos.y || 0)) > 4 || hyp(q.pos, p.pos) > 26 || hyp(q.pos, P.pos) > 38) continue;
      if (CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, P.pos.x, P.pos.z, (q.pos.y || 0) + 1.5)) continue;
      out.push(q); if (out.length > 5) break;
    }
    return out;
  }
  // his picture: what city/mugshot.js needs to take it again when he is long gone
  function likeness(p) {
    const ch = p.char, hm = ch && ch.skinSlots && ch.skinSlots.hair && ch.skinSlots.hair[0], o = CBZ.cityOutfitOf ? safe(function () { return CBZ.cityOutfitOf(p); }, null) : null, hex = hm && hm.material && hm.material.color && hm.material.color.getHex ? hm.material.color.getHex() : undefined;
    const L = ch && ch.look, own = L ? { heritage: L.heritage, face: L.face, eye: L.eye, beard: L.beard, bodySeed: L.bodySeed, physique: L.physique, stature: L.stature, faceId: ch.faceRest ? ch.faceRest.id : undefined } : undefined;      // (his own face, not that of anybody with his skin)
    return { own: own, age: p.ageYears, skin: ch && ch.skinTone != null ? ch.skinTone : undefined, hair: hex, hairStyle: (hm && hm.userData && hm.userData.hairStyle) || undefined, build: p.gender === "f" ? "f" : "m", outfit: o && o.colors ? safe(function () { return JSON.parse(JSON.stringify({ id: o.id, name: o.name, colors: o.colors })); }, null) : null };
  }
  const photo = function (c, w, h) { return CBZ.cityMugshotCanvas && c.pic ? safe(function () { const s = Object.assign({}, c.pic); if (!s.outfit) delete s.outfit; return CBZ.cityMugshotCanvas(s, { w: w || 168, h: h || 224 }); }, null) : null; };
  // head and shoulders out of the booth's head-to-knee picture
  function face(c, x, X, Y, w, h) { const p = photo(c, 336, 448); if (p) x.drawImage(p, 80, 14, 176, 176 * h / w, X, Y, w, h); return !!p; }
  let soon = 0;
  function died(p, imp, mate, cause) {
    if (CFG.MISSED === false || g.mode !== "city" || !counts(p)) return null;
    const P = CBZ.player, att = imp && imp.attacker && imp.attacker !== PA() && !imp.attacker.isPlayer ? imp.attacker : null, me = !att && (imp ? imp.byPlayer !== false : true); if (!P || !P.pos || !me && hyp(p.pos, P.pos) > 45) return null;
    // whoever was out there for him is dead now as well: then he has nobody left who comes
    for (const c of L) if (S && S.p === p && S.c === c) { c.st = "closed"; drop(); }
    const dk = district(p.pos.x, p.pos.z); L = L.filter(open); if (L.length >= MOST || L.some(function (c) { return c.dk === dk; })) return null;
    const h = hour(), wit = saw(p), out = g.cityWornOutfit, c = { id: p.name + "@" + night(), n: p.name, g: p.gender === "f" || p.female ? "f" : "m", rel: relative(p, mate), x: Math.round(p.pos.x * 10) / 10, z: Math.round(p.pos.z * 10) / 10, y: p.pos.y || 0, dk: dk, day: night(),
      from: h >= 6 && h < 20 ? night() : night() + 1, me: me ? 1 : 0, by: att ? (att.gang && CBZ.cityGangById ? safe(function () { return CBZ.cityGangById(att.gang).name; }, "") : att.cop || att.kind === "cop" ? "police" : "") : "", saw: wit.length, mask: me && g.cityMasked ? 1 : 0, look: me && out ? out.id || "" : "", wore: me ? wore(out) : "", how: /shot|bled/.test(cause || "") ? "shot" : /run over|crash/.test(cause || "") ? "ran down" : /stab/.test(cause || "") ? "stabbed" : /beat|punch|kick/.test(cause || "") ? "beat" : "killed",
      pic: likeness(p), found: 0, knows: 0, nights: 0, went: -1, st: "open", _w: wit, _b: p };
    // (written down once for all who fall together, not in the frame they fall in: a whole world's save each)
    L.push(c); if (!(soon > 0 && Math.abs((CBZ.now || 0) - soon) < 3000)) { soon = (CBZ.now || 0) + 1; const f = function () { soon = 0; save(); }; if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("missed.save", f))) f(); }
    if (me && CBZ.cityWindow) safe(function () { return CBZ.cityWindow.saw("murder", c.x, c.z, c); }, 0);        // (somebody at a lit window: city/windowman.js)
    return c;
  }
  function wrap() {
    const f = CBZ.cityKillPed; if (typeof f !== "function" || f._missedWrap) return;
    const w = function (ped, imp, cause) { const was = !ped || ped.dead, mate = ped && ped.partner; const r = f.apply(this, arguments); if (!was && ped && ped.dead && !ped._missed) { ped._missed = true; safe(function () { return died(ped, imp || null, mate, cause); }, 0); } return r; };
    for (const k in f) if (Object.prototype.hasOwnProperty.call(f, k) && k.charAt(0) === "_") w[k] = f[k];
    w._missedWrap = true; CBZ.cityKillPed = w;
  }

  /* ---- words */
  const HIM = function (c) { return c.g === "f" ? "her" : "him"; }, HE = function (c) { return c.g === "f" ? "She" : "He"; };
  const MINE = function (c) { const w = c.g === "f", k = c.rel.k; return k === "wife" ? "my husband" : k === "husband" ? "my wife" : k === "mother" || k === "father" ? (w ? "my daughter" : "my son") : w ? "my sister" : "my brother"; };
  function when(c) { const n = night() - c.day; return n < 1 ? "today" : n < 2 ? "last night" : n < 3 ? "two days ago" : "three days ago"; }
  function asks(c, k) {
    if (c.found || c.masked) return ["Did you see who did it? It was " + when(c) + ". " + MINE(c).charAt(0).toUpperCase() + MINE(c).slice(1) + ".", (c.how === "ran down" ? "Somebody ran " + HIM(c) + " down here." : "Somebody " + c.how + " " + HIM(c) + " here.") + " Did you see it?", "Were you here " + when(c) + "?"][k % 3];
    return ["Have you seen " + HIM(c) + "? It's " + MINE(c) + ".", "Please look at it. " + HE(c) + " was here " + when(c) + ".", first(c.n) + ". " + HE(c) + "'s called " + first(c.n) + ". Have you seen " + HIM(c) + "?"][k % 3];
  }
  const NO = ["No. Sorry.", "I don't know the face.", "I wasn't here.", "No. Have you tried the hospital?", "I didn't see anything."];
  function told(c) {
    if (!c.me) return c.by === "police" ? "It was the police. I saw it." : c.by ? "One of the " + c.by.replace(/^the /i, "") + ". Don't say I told you." : "Some man. He ran.";
    return c.mask ? "A man with a mask on. That's all I saw." : "It was a man in " + (c.wore || "dark clothes") + ". He did it, and he walked off.";
  }
  function say(p, line, secs) { if (p && !p.dead && CBZ.speech && CBZ.speech.say) safe(function () { return CBZ.speech.say(p, line, { secs: secs || Math.max(2.4, line.length * 0.06), ear: 20, force: p === (S && S.p) }); }, 0); if (S) S.log.push((p === S.p ? "" : first(p && p.name) + ": ") + line); }

  /* ---- one of them, out there */
  function stand(p, q) { if (CBZ.cityErrand) CBZ.cityErrand.stand(p); if (q && CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, q.x, q.z, 1); }, 0); }
  // she holds it out to whoever she asks: the print stands before her at the height of the chest, her right hand under it
  function hold(p, on) {
    const ch = p && p.char, F = p && p._photo; if (!ch || !F || !ch.group || !!p._photoUp === !!on) return; p._photoUp = !!on;
    if (F.parent) F.parent.remove(F);
    if (on) { CBZ.handCarry(ch, null); const s = 1 / (ch.group.matrixWorld && ch.group.matrixWorld.getMaxScaleOnAxis ? ch.group.matrixWorld.getMaxScaleOnAxis() || 1 : 1); ch.group.add(F); F.scale.setScalar(s); F.position.set(-0.1 * s, 1.3 * s, 0.46 * s); F.rotation.set(-0.12, 0, 0.05); F._up.rotation.y = -Math.PI / 2; F._up.position.set(0, 0.1, 0); ch._shown = F; ch._shownK = 0; ch.pose = "showPicture"; if (CBZ.charPoses && !CBZ.charPoses.showPicture) CBZ.charPoses.showPicture = showing; }
    else { ch._shown = null; if (ch.pose === "showPicture") ch.pose = null; F.scale.setScalar(1); F.position.set(0, 0, 0); F.rotation.set(0, 0, 0); F._up.rotation.y = 0; F._up.position.set(0, 0, 0); CBZ.handCarry(ch, F, "r"); }
  }
  const AT = THREE && THREE.Vector3 ? new THREE.Vector3() : null;
  function showing(ch, dt) { const F = ch._shown; if (!F || !AT || !CBZ.charArmTo) return; ch._shownK = Math.min(1, (ch._shownK || 0) + (dt || 0) * 3); F.updateWorldMatrix(true, false); F.localToWorld(AT.set(-0.015, -0.085, -0.012)); CBZ.charArmTo(ch, AT, "r", ch._shownK); }
  function picture(p, c) {
    if (!THREE || !CBZ.handCarry || !p.char) return; const ink = function (h) { return CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }); };
    safe(function () { const F = new THREE.Group(), U = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.2, 0.15), ink(0xf6f3ea)); a.position.y = -0.1; U.add(a); F.add(U); F._up = U; p._photo = F; p._photoUp = false;
      const cv = typeof document !== "undefined" ? document.createElement("canvas") : null, cx = cv && cv.getContext ? (cv.width = 135, cv.height = 180, cv.getContext("2d")) : null; if (cx && face(c, cx, 0, 0, 135, 180) && THREE.CanvasTexture) for (const s of [-1, 1]) { const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; const f = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.18), new THREE.MeshLambertMaterial({ map: t })); f.position.set(s * 0.003, -0.1, 0); f.rotation.y = s * Math.PI / 2; U.add(f); }
       CBZ.handCarry(p.char, F, "r"); }, 0);
  }
  // where she comes from: a door not far off that you are not looking at
  // (nobody begins his way where a car is about to be)
  function inLane(q) { return (CBZ.cityCars || []).some(function (k) { return k && k.pos && !k.dead && hyp(k.pos, q) < 5; }); }
  // (his picture is taken a step a frame, city/mugshot.js; nobody sets out with it before it is there)
  function photographed(c) { return !c.pic || !CBZ.cityMugshotSoon || safe(function () { const s = Object.assign({}, c.pic); if (!s.outfit) delete s.outfit; return CBZ.cityMugshotSoon(s, { w: 336, h: 448 }) === null ? "wait" : ""; }, "") !== "wait"; }
  function comesFrom(c) {
    const A = CBZ.city && CBZ.city.arena, E = CBZ.cityErrand, at = { x: c.x, z: c.z }, hidden = function (q) { return !CBZ.leave || CBZ.leave.unseen({ x: q.x, y: 0, z: q.z }); }; let best = null, bd = 1e9;
    for (const l of (A && A.lots) || []) { const d = l && !l.demolished && l.building && l.building.door; if (!d) continue; const r = Math.hypot(d.x - c.x, d.z - c.z); if (r < 16 || r > 70 || r >= bd) continue; const w = E && E.wayIn ? safe(function () { return E.wayIn(l); }, null) : null, q = w && w.out ? w.out : d; if (hidden(q)) { bd = r; best = q; } }
    for (let i = 0; !best && i < 12; i++) { const a = i * 2.4 + c.x, r = 26 + (i % 4) * 8, q = { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r }; if (hidden(q) && !inLane(q) && !(CBZ.wallBetween && CBZ.wallBetween(q.x, q.z, c.x, c.z, 1.2))) best = q; }
    return best;
  }
  function comes(c) {
    const E = CBZ.cityErrand, A = CBZ.city && CBZ.city.arena; if (!E || !A || !CBZ.cityPostNpc || !photographed(c)) return false; let p = c.rel._p, mine = !!p && p === c._mine;
    if (mine && !p.dead && (!CBZ.cityPeds || CBZ.cityPeds.indexOf(p) >= 0) && !E.fit(p)) return false;        // (he is still running: the same man comes back, not a second one)
    if (!(p && !p.dead && E.fit(p) && hyp(p.pos, c) < 160 && (!CBZ.cityPeds || CBZ.cityPeds.indexOf(p) >= 0))) {
      const q = comesFrom(c); if (!q) return false; mine = true;
      p = safe(function () { return CBZ.cityPostNpc(q.x, q.z, { src: "missed", job: "resident", archetype: "resident", kind: "civilian", gender: c.rel.g, name: c.rel.n, aggr: c.rel.g === "m" ? 0.5 : 0.15, wealth: 0.35, rng: seeded(c.rel.s), age: c.rel.k === "mother" || c.rel.k === "father" ? 58 : undefined }); }, null);
    }
    if (!p) return false; p._missedSeeker = c; E.hold(p); picture(p, c); S = { c: c, p: p, mine: mine, from: [Math.round(p.pos.x), Math.round(p.pos.z)], ph: "come", t: 0, go: 0, n: 0, wait: 0, had: [], who: null, you: false, log: [] }; rows(p); return true;
  }
  function phase(ph) { hold(S.p, ph === "hear" || ph === "you"); S.ph = ph; S.t = 0; S.go = 0; }
  function leave() {
    const s = S; S = null; if (!s) return; const p = s.p; hold(p, false); p._missedSeeker = null; if (p.dead) return; if (CBZ.cityErrand) CBZ.cityErrand.free(p);
    if (s.mine && !p.rage && CBZ.leave && CBZ.leave.go) safe(function () { return CBZ.leave.go(p, { tag: "missed" }); }, 0);
  }
  function drop() { const s = S; S = null; if (s && s.p && !s.p.dead) { s.p._missedSeeker = null; if (CBZ.cityErrand) safe(function () { CBZ.cityErrand.free(s.p); }, 0); if (s.mine && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(s.p); }, 0); } }
  // the night is over for her: what she has learned stays learned
  function home(c) { c.went = night(); c.nights++; if (c.knows) police(c); else if (c.nights >= NIGHTS) c.st = "closed"; save(); }
  function police(c) {
    if (c.st === "police") return; c.st = "police"; c.tell = night(); save();
    // the morning paper has what they have
    const text = c.me ? "Police want to talk to a man in " + (c.wore || "dark clothes") + " about the death of " + c.n + "." : "Police say they have a name in the death of " + c.n + (c.by && c.by !== "police" ? ": the " + c.by.replace(/^the /i, "") : "") + ".", f = CBZ.cityPhoneNotify || CBZ.phoneNotify;
    if (f) safe(function () { f({ app: "news", from: "Street Desk", text: text }); }, 0);
  }

  function near(q) { return q && !q.dead && q.pos && q !== S.p && S.had.indexOf(q) < 0 && !q.child && !q.inCar && !q.controlled && !q.rage && !q.gang && !q.cop && !(q.ko > 0) && !q.vendor && !q.staffPost && !q._parked && !q.culled && q.state !== "flee" && q.state !== "fight" && (q.kind == null || q.kind === "civilian") && hyp(q.pos, S.p.pos) < 28 && Math.abs((q.pos.y || 0) - (S.p.pos.y || 0)) < 2; }
  function next() {
    const P = CBZ.player, c = S.c; if (c.knows || S.n >= ASKS) { over(); return; }
    const you = P && P.pos && !P.dead && !P.driving && !S.you && hyp(P.pos, S.p.pos) < 18 && Math.abs((P.pos.y || 0) - (S.p.pos.y || 0)) < 2 && !(CBZ.wallBetween && CBZ.wallBetween(P.pos.x, P.pos.z, S.p.pos.x, S.p.pos.z, (S.p.pos.y || 0) + 1.5));
    let best = null, bd = 1e9; for (const q of CBZ.cityPeds || []) if (near(q)) { const d = hyp(q.pos, S.p.pos) - (c._w && c._w.indexOf(q) >= 0 ? 8 : 0); if (d < bd) { bd = d; best = q; } }
    if (you && (S.n > 0 || !best)) { S.who = PA(); S.at = P; S.you = true; phase("go"); return; }
    if (best) { S.who = best; S.at = best; phase("go"); return; }
    if (++S.wait > 3) over(); else phase("rest");
  }
  function quiet() { home(S.c); leave(); }
  function over() { say(S.p, S.c.knows ? "Thank you. I know enough." : S.c.nights + 1 >= NIGHTS ? "Then nobody saw it." : "I'll come back tomorrow.", 3); home(S.c); leave(); }

  function step(dt) {
    const c = S.c, p = S.p, P = CBZ.player, E = CBZ.cityErrand; S.t += dt;
    /* WHAT CAN COME BETWEEN. Every one of these used to be the end of the night, and nobody knew which it had been (page:
       "she asked nobody", every second time). A car knocks him over: he gets up and goes on. A fright: he runs, and in half a
       minute he is back, twice at most. Only his death, blows, a gun in his face or a pair of cuffs end it. */
    const cut = p.dead ? "dead" : p.restraint || p.hostage ? "in somebody's hands" : p.surrender ? "hands up" : p.rage || p.state === "fight" ? "a fight with " + ((p.rage && (p.rage.name || p.rage.kind || (p.rage.isPlayer && "you"))) || "somebody") : p.ko > 0 ? "on the ground" : p.state === "flee" ? "a fright" : CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0 ? "taken off the street" : "";
    if (cut === "on the ground" && (S.lay = (S.lay || 0) + dt) < 25) { LAST = { why: "knocked over, and up again", ph: S.ph }; if (S.ph !== "come") phase("come"); return; }
    if (cut) {
      LAST = { why: cut, ph: S.ph, t: Math.round(S.t * 10) / 10, x: Math.round(p.pos.x), z: Math.round(p.pos.z), from: S.from }; const back = /fright|taken|ground/.test(cut) && (c._again = (c._again || 0) + 1) <= 2;
      if (S.confessed) police(c); if (back) { c._try = -26; if (S.mine) c._mine = c.rel._p = p; } else c.went = night(); save(); S = null; p._missedSeeker = null; if (!p.dead && E) { p.controlled = false; p._navOk = false; } return;
    }
    if (!P || !P.pos || hyp(P.pos, p.pos) > NEAR + 60) { home(c); drop(); return; }
    if (late() > 5.4 || late() < 0) { over(); return; }
    if (S.ph === "come") { if (hyp(p.pos, c) < 1.6 || S.t > 45) { phase("look"); stand(p); } else if ((S.go -= dt) <= 0) { S.go = 1; E.go(p, c.x, c.z); } return; }
    if (S.ph === "look") { stand(p); if (S.t > 1.5 && !S.sighed) { S.sighed = true; say(p, c.tore ? "Somebody took his picture down.".replace("his", c.g === "f" ? "her" : "his") : c.found ? "Here. It was here." : first(c.n) + "?", 2.6); if (c.tore) { c.tore = 0; c.post = null; } } if (S.t > 5.5) {
        // somebody saw it from his window, and there she stands
        const w = c.me && !c.knows && CBZ.cityWindow ? safe(function () { return CBZ.cityWindow.calls(c); }, null) : null; if (w) { S.up = w; phase("up"); } else next(); } return; }
    if (S.ph === "up") { stand(p, S.up.pos); if (S.t > 1.2 && !S.heard) { S.heard = true; safe(function () { return CBZ.speech.say(S.up, told(c), { secs: 4, force: true, ear: 60 }); }, 0); S.log.push(first(S.up.name) + ", from a window: " + told(c)); if (!c.mask) c.knows = 1; else c.masked = 1; save(); } if (S.t > 6) { S.heard = false; next(); } return; }
    if (S.ph === "rest") { stand(p); if (S.t > 5) next(); return; }
    if (S.ph === "go") {
      const q = S.at.pos; if (S.who.dead || S.t > 14 || S.who !== PA() && S.who.state === "flee") { S.had.push(S.who); next(); return; }
      if (hyp(p.pos, q) < 2) { S.n++; S.had.push(S.who); stand(p, q); if (S.who !== PA()) { S.who.state = "chat"; S.who.chatT = 6; S.who.speed = 0; if (CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(S.who, p.pos.x, p.pos.z, 1); }, 0); } say(p, asks(c, S.n - 1), 3.2); phase(S.who === PA() ? "you" : "hear"); return; }
      if ((S.go -= dt) <= 0) { S.go = 0.6; E.go(p, q.x, q.z); } return;
    }
    stand(p, S.at && S.at.pos);
    if (S.ph === "hear") {
      if (S.t > 3 && !S.heard) {
        S.heard = true; const sawIt = c._w ? c._w.indexOf(S.who) >= 0 : false, alive = c._w ? c._w.filter(function (q) { return q && !q.dead; }).length : c.saw, r = sawIt || alive > 0 && hash(c.x + S.n * 3.7 + night(), c.z, 0x5e4) < Math.min(0.4, 0.1 * alive);
        if (r) { say(S.who, told(c), 3.4); if (!c.mask) c.knows = 1; else c.masked = 1; save(); } else say(S.who, NO[Math.floor(hash(c.x - S.n * 2.3, c.z + night(), 0x5e5) * NO.length) % NO.length], 2.4);
      }
      if (S.t > 6.4) { S.heard = false; next(); }
      return;
    }
    if (S.ph === "you") {
      if (hyp(P.pos, p.pos) > 7) { if (!S.said) say(p, "You could have looked at it."); S.said = false; phase("rest"); return; }
      if (S.t > 11 && !S.said) { say(p, "You could have looked at it."); phase("rest"); }
      if (S.said && S.t > S.said) { S.said = 0; if (S.then) { const f = S.then; S.then = null; f(); } else phase("rest"); }
    }
  }

  /* ---- what you tell her */
  const wears = function (c) { const o = g.cityWornOutfit; return !!(c.me && c.look && !g.cityMasked && o && o.id === c.look && WORE[c.look] !== "ordinary clothes"); };
  function reply(line, secs, then) { say(S.p, line, secs); S.said = S.t + (secs || 3); S.then = then || null; }
  function answer(what) {
    if (!S || S.ph !== "you" || S.said) return false; const c = S.c, p = S.p, k = c.rel.k, hard = c.rel.g === "m" && hash(c.x, c.z, 0x5e7) < 0.55;
    if (what === "what") { if (S.asked) return false; S.asked = true; S.t = 0; say(p, c.found ? "They rang me from the hospital. They had " + HIM(c) + " in a drawer with a number." : HE(c) + " went out " + when(c) + " and said ten minutes.", 3.6); return true; }
    if (what === "never") {
      if (c.knows && wears(c)) { reply("They told me what he had on. It's what you have on.", 3.4, function () { police(c); c.went = night(); c.nights++; save(); leave(); }); return true; }
      reply(c.knows ? "No. Of course not." : c.found || c.masked ? "Somebody must have." : "All right. If you see " + HIM(c) + ", tell " + HIM(c) + " to ring home.", 3.2); c.lied = c.me ? 1 : 0; save(); return true;
    }
    if (what === "money") {
      const C = CBZ.city; if (!C || !C.spend || !C.spend(MONEY)) return false; p.cash = (p.cash | 0) + MONEY; if (CBZ.sfx) CBZ.sfx("coin"); c.paid = (c.paid | 0) + MONEY;
      if (c.knows && c.me) reply("Is that what " + first(c.n) + " was worth?", 3.2, quiet); else reply("What is this for? ... Thank you. I'll go home now.", 3.6, quiet); save(); return true;
    }
    if (what === "saw" && !c.me) { reply(c.by ? "The " + c.by.replace(/^the /i, "") + ". Thank you. Nobody else would say it." : "Thank you. Nobody else would say it.", 3.4, function () { c.knows = 1; quiet(); }); return true; }
    if (what === "me" && c.me) {
      S.confessed = true; c.knows = 1; save();
      reply(hard ? "You." : k === "mother" || k === "father" ? "Why? What did " + (c.g === "f" ? "she" : "he") + " do to you?" : "No. No, no.", 2.8, function () {
        if (hard) { const s = S; S = null; police(c); s.p._missedSeeker = null; s.p.controlled = false; s.p.armed = true; s.p.weapon = "Pistol"; s.p.ammo = 12; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(s.p); }, 0); s.p.rage = PA(); s.p.state = "fight"; return; }
        police(c); c.went = night(); c.nights++; save(); accuse("murder", p.pos); leave();
      }); return true;
    }
    return false;
  }
  const on = function () { return !!S && S.ph === "you" && !S.said; }, ROWS = [
    { id: "missed-never", slot: "e", prio: 60, label: function () { return "Deny it"; }, ok: on, a: function () { return "never"; } },
    { id: "missed-what", slot: "i", prio: 59, label: function () { return "Ask more"; }, ok: function () { return on() && !S.asked; }, a: function () { return "what"; } },
    { id: "missed-money", slot: "j", prio: 58, label: function () { return "Give $" + MONEY; }, ok: function () { return on() && (g.cash | 0) >= MONEY; }, a: function () { return "money"; } },
    { id: "missed-me", slot: "k", prio: 57, label: function () { return S && S.c.me ? "Confess" : "Name killer"; }, ok: on, a: function () { return S.c.me ? "me" : "saw"; } }];
  function rows(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor || p._missedRows) return; p._missedRows = true; const his = function () { return !!S && S.p === p; };
    for (const r of ROWS) I.registerFor(p, { id: r.id, slot: r.slot, prio: r.prio, campaignSafe: true, label: r.label, canShow: function () { return his() && r.ok(); }, onSelect: function () { answer(r.a()); } });
  }
  // the same answers by the thumb (city/interactions.js)
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { return on() ? { name: "", set: ROWS.filter(function (r) { return r.ok(); }).map(function (r) { return { id: r.id, label: r.label(), fn: function () { answer(r.a()); } }; }) } : null; });

  /* ---- the sheet on the lamp post */
  const ROUND = 0.158; let paper = null; const UP = new Map();                     // case -> what hangs there
  function postFor(c) {
    const A = CBZ.city && CBZ.city.arena, C = (A && A._lightCandidates) || []; let best = null, bd = 45 * 45;
    for (let i = 0; i < C.length; i++) { const t = C[i] && C[i].ref; if (!t || t.px == null) continue; const q = (t.px - c.x) * (t.px - c.x) + (t.pz - c.z) * (t.pz - c.z); if (q < bd) { bd = q; best = t; } }
    return best ? { x: Math.round(best.px * 100) / 100, z: Math.round(best.pz * 100) / 100, a: Math.round((best.ang + Math.PI) * 100) / 100, d: night() } : null;
  }
  function draw(c) {
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 420; const x = cv.getContext && cv.getContext("2d"); if (!x) return null; const dead = c.found || c.masked || c.knows;
    x.fillStyle = "#efebdf"; x.fillRect(0, 0, 300, 420); x.fillStyle = "#17150f"; x.textAlign = "center"; x.font = "bold 40px Georgia, serif"; x.fillText(dead ? "WHO SAW IT?" : "MISSING", 150, 48);
    x.fillStyle = "#c9c3b2"; x.fillRect(66, 64, 168, 224); face(c, x, 66, 64, 168, 224); x.strokeStyle = "#17150f"; x.lineWidth = 2; x.strokeRect(66, 64, 168, 224);
    x.fillStyle = "#17150f"; x.font = "bold 28px Georgia, serif"; x.fillText(c.n, 150, 322, 280); x.font = "19px Georgia, serif"; x.fillText(dead ? HE(c) + " died here." : "Last seen here.", 150, 349);
    x.fillText("Please ring " + first(c.rel.n) + ".", 150, 374); x.fillText("555 0" + (100 + Math.floor(hash(c.x, c.z, 0x5f3) * 900)), 150, 400); return cv;
  }
  function hang(c) {
    const A = CBZ.city && CBZ.city.arena, q = c.post; if (!THREE || !A || !A.root || typeof document === "undefined" || !q) return; const cv = safe(function () { return draw(c); }, null); if (!cv) { UP.set(c, { G: null }); return; }
    // pasted round the post: at a man's height a street lamp is 14 to 15 cm to a side (city/street_hardware.js, city/towngen.js), the sheet lies just off it
    if (!paper) paper = new THREE.CylinderGeometry(ROUND, ROUND, 0.42, 14, 1, true, -0.15 / ROUND, 0.3 / ROUND); const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; const front = new THREE.MeshLambertMaterial({ map: t });
    const m = new THREE.Mesh(paper, front), y = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(q.x, q.z, 40); }, 0) || 0 : 0; m.name = "missed-sheet"; m.position.set(q.x, y + 1.6, q.z); m.rotation.y = q.a;
    A.root.add(m); UP.set(c, { G: m, t: t, f: front, x: q.x + Math.sin(q.a) * ROUND, y: y + 1.6, z: q.z + Math.cos(q.a) * ROUND, c: c });
  }
  function unhang(c) { const u = UP.get(c); UP.delete(c); if (!u || !u.G) return; if (u.G.parent) u.G.parent.remove(u.G); u.t.dispose(); u.f.dispose(); }
  function sheets(P, n, h) {
    for (const c of UP.keys()) if (L.indexOf(c) < 0) unhang(c);
    for (const c of L) {
      // she has been round with paste and a roll the morning after the first night nobody knew
      if (!c.post && !c.tore && c.st === "open" && c.nights > 0 && h < 0 && hyp(P.pos, c) < 200) { c.post = postFor(c) || { none: 1 }; save(); }
      const q = c.post, want = q && !q.none && !c.tore && (c.st !== "closed" || n - c.went < 4) && hyp(P.pos, q) < (UP.has(c) ? 95 : 70); if (want && !UP.has(c)) { if (photographed(c)) hang(c); } else if (!want && UP.has(c)) unhang(c);
    }
  }
  function takeDown(c) { if (!c || !c.post || c.post.none) return false; unhang(c); c.tore = 1; save(); if (CBZ.sfx) CBZ.sfx("pickup"); return true; }
  let zoned = false; function zone() {
    const I = CBZ.interactions; if (zoned || !I || !I.registerZone) return; zoned = true; const T = { x: 0, y: 0, z: 0, c: null };
    I.registerZone({ id: "zone-missed-sheet", kind: "missedsheet", prio: 6, driving: false,
      find: function (px, pz) { for (const u of UP.values()) if (u.G && Math.hypot(u.x - px, u.z - pz) < 1.7) { T.x = u.x; T.y = u.y; T.z = u.z; T.c = u.c; return T; } return null; },
      options: [{ id: "missed-sheet-down", slot: "i", bad: true, label: "Tear down", canShow: function (t) { return !!(t && t.c); }, onSelect: function (t) { takeDown(t.c); } }] });
    if (I.describe) I.describe("missedsheet", function (t) { return { label: t.c.n, note: t.c.found || t.c.masked || t.c.knows ? "Dead" : "Missing" }; });
  }

  /* SOMEBODY POINTS AT YOU. An amount alone is not a star: sixty makes 96 of heat and the first star stands at 300, so an officer
     who knew you, a man on the telephone and a confession brought nobody. `firsthand` is wanted.js's own word for what was seen with
     one's own eyes: the crime's own stars. The dead were counted when they died, not again */
  const charge = function (c) { return !c.lives ? "murder" : c.how === "shot" || c.how === "stabbed" ? "attempted-murder" : "assault"; };
  function accuse(type, q, n) { if (!CBZ.cityCrime) return; const m = g.cityMurders; safe(function () { CBZ.cityCrime(n || 60, { x: q.x, z: q.z, type: type, instant: true, firsthand: true }); }, 0); if (m != null || g.cityMurders) g.cityMurders = m || 0; }

  /* ---- an officer looks at you, and at what you have on */
  let look = 0; function known(dt, P) {
    if ((look += dt) < 1) return; look = 0; if ((g.wanted | 0) > 0 || P.driving) return; const c = CBZ.cityMissed.wants(); if (!c || !wears(c)) return;
    for (const k of CBZ.cityCops || []) { if (!k || k.dead || k.ko > 0 || !k.pos || hyp(k.pos, P.pos) > 13 || Math.abs((k.pos.y || 0) - (P.pos.y || 0)) > 3 || CBZ.wallBetween && CBZ.wallBetween(k.pos.x, k.pos.z, P.pos.x, P.pos.z, (k.pos.y || 0) + 1.5)) continue;
      safe(function () { return CBZ.speech.say(k, "You there. In " + c.wore + ". Stay where you are.", { secs: 3, force: true }); }, 0); accuse(charge(c), P.pos); cleared(c); return; }
  }
  function cleared(c) { if (c) { c.cleared = 1; save(); } }

  /* ---- four times a second */
  function tick(dt) {
    if ((acc += dt || 0.016) < 0.25) return; const d = acc; acc = 0; if (g.mode !== "city") { if (S) drop(); return; } if (g.state !== "playing") return;
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; load(w); } wrap(); if (CFG.MISSED === false) return;
    const P = CBZ.player, n = night(), h = late(); if (!P || !P.pos) return;
    for (const c of L) if (!c.found && c._b && (c._b.collected || c._b._stretcher)) { c.found = 1; save(); }                        // the ambulance had him
    zone(); sheets(P, n, h); known(d, P);
    if (S) { step(d); return; }
    for (const c of L) {
      if (c.st !== "open" || n < c.from || c.went === n || h < 0) continue;
      if (h < 5 && hyp(P.pos, c) < NEAR) { if (h >= 0.3 && (c._try = (c._try || 0) + d) > 2) { c._try = 0; if (comes(c)) return; } continue; }
      if (h < 5) continue;
      // one in the morning, and you were elsewhere: it went the way it goes
      const alive = c._w ? c._w.filter(function (q) { return q && !q.dead; }).length : c.saw; if (!c.mask && alive && hash(c.x + n * 1.3, c.z, 0x5e9) < Math.min(0.75, 0.22 * alive)) c.knows = 1; home(c);
    }
  }
  CBZ.onUpdate(41.96, tick);
  CBZ.cityMissed = { list: function () { return L.filter(open); }, wants: function () { return L.filter(function (c) { return c.st === "police" && c.me && night() - c.tell < NIGHTS && !c.cleared; })[0] || null; }, seeker: function () { return S; }, last: function () { return LAST; }, answer: answer, accuse: accuse, charge: charge, cleared: cleared, takeDown: takeDown, sheets: function () { return Array.from(UP.values()); }, counts: counts, relative: relative, likeness: likeness, wore: wore,
    report: function (q) { L = L.filter(open); const old = L.filter(function (c) { return c.n === q.n; })[0]; if (old) return old; if (L.length >= MOST) { const i = L.findIndex(function (c) { return !c.me || c.cleared; }); L.splice(Math.max(0, i), 1); }
      const c = { id: q.n + "@" + night(), n: q.n, g: q.g, rel: { k: q.rel.k, n: q.rel.n, g: q.rel.g, s: q.rel.s }, x: q.x, z: q.z, y: 0, dk: "witness:" + q.n, day: night(), from: 1e9, me: 1, by: "", saw: 1, mask: 0, look: q.look, wore: q.wore, how: q.how, pic: null, found: 1, knows: 1, nights: 0, went: -1, st: "police", tell: night(), lives: 1 }; L.push(c); save(); return c; },
    bereave: function (q) { const dk = district(q.x, q.z); L = L.filter(open); if (L.length >= MOST || L.some(function (c) { return c.dk === dk; })) return null;
      const c = { id: q.n + "@" + night(), n: q.n, g: q.g, rel: { k: q.rel.k, n: q.rel.n, g: q.rel.g, s: q.rel.s }, x: q.x, z: q.z, y: 0, dk: dk, day: q.day, from: night(), me: q.me, by: "", saw: 1, mask: q.mask, look: q.look, wore: q.wore, how: q.how, pic: q.pic || null, found: 1, knows: 0, nights: 0, went: -1, st: "open" }; L.push(c); save(); return c; },
    told: function (c) { if (c && c.st === "open") { c.knows = 1; police(c); } }, _died: died, _wrap: wrap, _all: function () { return L; }, _comes: comes };
})();
