/* ============================================================
   systems/speech.js — SPEECH IS OVER THE SPEAKER'S HEAD. EVERYWHERE.

   The one mouth of every game on this page. A spoken line is a few words
   pinned above the head of the person saying it, in world space:

     CBZ.speech.say(speaker, text, opts) -> true if it reached the screen
     CBZ.speech.phone(text, opts)        -> a voice on the phone: the line
                                            sits by the player's hand
     CBZ.speech.clear()                  -> drop every live line
     CBZ.speech.audit()                  -> counters + the live lines
     CBZ.speech.speakers()               -> who is talking now (facial.js: heads
                                            turn to them; the speaker's rig gets
                                            rig._say so his lips move with the words)

   speaker is anything with a place: an actor (.group.position / .pos /
   .position), a THREE.Vector3, or a plain {x,y,z}. opts:
     secs       how long it hangs (clamped 1.6..4)
     force      the answer to something the player just did: longer earshot,
                always wins a slot
     important  if the speaker is just off screen, the line rides the
                screen edge instead of vanishing (force implies it)
     ear        earshot override in metres
     headY      head height override (default: actor height or 1.85)
     to         whom it is said to (an actor); else worked out: you, when he is dealing
                with you, whoever spoke last beside him, whoever stands nearest
     act        what kind of thing it is, for his hand and his face, when the words do
                not show it: offer, ask, refuse, threaten, grieve, greet, stop, go,
                thanks, tell (KINDS below)
     radio      a voice out of a set (city/nightradio.js): one line, never
                broken, and never over a button of the touch screen

   RULES (owner, 2026-09-27: "move it above the head... you don't need to
   see the dialogue in the HUD"):
     - one line per speaker; a new line replaces his old one
     - at most MAX lines on screen; the nearest speakers win
     - three short lines at a time, cut where a sentence ends; the rest is said
       in the next breath. Never a wall of text, and never half of what he said
     - scales down and fades out with distance; fades when a wall is between
       you and the speaker
     - the player does not narrate himself. Lines with no one in the world to
       say them (narration, inner monologue, system chatter) are not speech:
       there is no bottom-of-screen band to put them in any more, so callers
       delete them at the source.
     - third-person narration ("Marcus backs off.") is dropped: his body
       already did it.
     - the dead, the knocked-out and the escaped do not talk.

   Replaces: #citySpeech (city/social.js), #campaignDialogue's line
   (city/campaign_ui.js), #prisonSpeech (systems/interact.js), and the
   subtitle claim desk (systems/subtitlebus.js, deleted: with one surface
   there is nothing to arbitrate).
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});

  const EAR = 14, EAR_ENGAGED = 22, MAX = 3, CHARS = 84, DIAL = 56;   // (three short lines over a head; one line out of a set)
  const EDGE = 28;                     // px inset for an off-screen important line
  let root = null;
  const live = [];                     // {spk, el, t, life, d, imp, occ, occT, phone}
  let said = 0, refused = 0, narration = 0, lastMode = null;
  const V = typeof THREE !== "undefined" ? new THREE.Vector3() : null;
  const HEAD = { x: 0, y: 0, z: 0 };

  // ---- where a speaker is -------------------------------------------------
  function spot(s) {
    if (!s) return null;
    // Seated actors have a position relative to the cockpit. Use the
    // vehicle's world position for earshot and the line above the window.
    if (s._occCar?.pos && s.inCar === s._occCar) return s._occCar.pos;
    if (typeof s.x === "number" && typeof s.z === "number" && !s.group) return s;
    if (s.group && s.group.position) return s.group.position;
    if (s.pos && typeof s.pos.x === "number") return s.pos;
    if (s.position && typeof s.position.x === "number") return s.position;
    if (s.mesh && s.mesh.position) return s.mesh.position;
    return null;
  }
  function headOf(s, opts, out) {
    const p = spot(s);
    if (!p) return null;
    let hy = opts && opts.headY;
    if (hy == null) hy = (s && (s.headY || s.height)) || 1.85;
    // a Vector3 speaker is already the mouth; don't lift it twice
    if (s === p && !(opts && opts.headY != null)) hy = 0.25;
    out.x = p.x; out.y = (p.y || 0) + hy + 0.3; out.z = p.z;
    return out;
  }
  function isPlayer(s) { return !!(s && CBZ.player && (s === CBZ.player || s === CBZ.player.pos)); }
  function downed(s) {
    return !!(s && (s.dead || s.escaped || (s.ko || 0) > 0 || s.ragdoll === true || s.knockedOut));
  }
  function nameOf(s) {
    const n = s && ((s.data && s.data.name) || s.name);
    return n ? String(n).replace(/\s*\(.*\)\s*$/, "").replace(/^(the|a|an)\s+/i, "").trim() : "";
  }
  function playerDist(p) {
    const P = CBZ.player;
    if (!p) return 0;
    // no player (a spectator page like NPC War): the ear is the camera
    const from = (P && P.pos) ? P.pos : (CBZ.camera ? CBZ.camera.position : null);
    if (!from) return 0;
    return Math.hypot(from.x - p.x, from.z - p.z);
  }
  function engaged(s) {
    if (!s) return false;
    if (s.approach && (typeof s.approach !== "object" || s.approach.t == null || s.approach.t > 0)) return true;
    if (s._demand) return true;               // a prison man collecting from you (entities/ai.js)

    if (s.reportState) return true;
    const reg = CBZ.interactions;
    try { const cur = reg && reg.current ? reg.current() : null; if (cur && cur.target === s) return true; } catch (e) {}
    return false;
  }

  // ---- the words ----------------------------------------------------------
  const QO = "“‘\"'", QC = "”’\"'";
  function words(s, spk) {
    s = String(s == null ? "" : s).replace(/<[^>]*>/g, "").trim();
    if (!s) return "";
    // "Name: words" -> words
    const colon = s.indexOf(":");
    if (colon > 0 && colon <= 34 && !/[.!?]/.test(s.slice(0, colon))) {
      const head = s.slice(0, colon).trim().toLowerCase().replace(/^(the|a|an)\s+/, "");
      const me = nameOf(spk).toLowerCase();
      if ((me && head === me) || /^[A-Z][\w .'#-]{0,30}$/.test(s.slice(0, colon).trim()) && QO.indexOf(s.slice(colon + 1).trim().charAt(0)) >= 0) s = s.slice(colon + 1).trim();
    }
    for (let i = 0; i < 2 && s.length > 1; i++) {
      if (QO.indexOf(s.charAt(0)) < 0) break;
      const last = s.charAt(s.length - 1);
      s = s.slice(1);
      if (QC.indexOf(last) >= 0) s = s.slice(0, -1);
      s = s.trim();
    }
    return s;
  }
  function isNarration(spk, s) {
    const n = nameOf(spk).toLowerCase();
    if (!n || n === "someone") return false;
    const low = s.toLowerCase();
    const first = n.split(/\s+/)[0];
    return low.indexOf(n + " ") === 0 || low.indexOf(n + "'s ") === 0 ||
      (first.length > 2 && (low.indexOf(first + " ") === 0 && /^\S+ (is|was|has|backs|nods|shrugs|looks|turns|walks|runs|counts|takes|hands|grins|laughs|smiles|spits|glances|stares|leans|steps|shakes|pockets|sizes)\b/.test(low)));
  }

  // ---- DOM ----------------------------------------------------------------
  function ensureRoot() {
    if (root && root.parentNode) return root;
    root = document.getElementById("speech") || document.createElement("div");
    root.id = "speech";
    root.setAttribute("aria-live", "polite");
    if (!root.parentNode) document.body.appendChild(root);
    return root;
  }
  function drop(i) {
    const s = live[i];
    if (s && s.el.parentNode) s.el.parentNode.removeChild(s.el);
    live.splice(i, 1);
  }
  function clear() { while (live.length) drop(live.length - 1); TAIL.forEach(function (t) { clearTimeout(t); }); TAIL.clear(); }

  function playing() {
    const g = CBZ.game;
    return !g || g.state === undefined || g.state === "playing";
  }

  /* ---- WHAT KIND OF THING IS SAID --------------------------------------------
     Read off the words, sentence by sentence: his hand (entities/poses.js SAYING) and
     his face (systems/facial.js) do something with it. The first that fits; a caller
     who knows better says opts.act. */
  const KINDS = [
    ["grieve", /\b(my|our) (son|boy|girl|kid|baby|daughter|husband|wife|brother|sister|mother|father|mom|dad|man)\b.*\b(dead|gone|missing|killed|shot|took|taken|lost|buried|never)|\b(killed|shot|took|buried) (him|her|my|our)\b|\b(he|she)('s| is) (dead|gone)\b|\boh,? god\b|\bplease,? god\b|never came (home|back)|\bi miss (him|her)\b|\bfuneral\b|what have you done/],
    ["threaten", /\bor (else|i('| wi)ll)\b|\bi('| wi)ll (kill|break|cut|shoot|end|bury|hurt|burn)\b|don't (make me|you (dare|ever))|last (chance|warning)|you('re| are) (dead|finished|done)\b|watch (it|yourself|your)|\bi warned\b|\bback off\b|get (lost|out|off)\b|touch (me|my|her|him|that)\b|\b(pay|paid) (me|up)\b|\byou owe\b|not going to (ask|say it) (again|twice)|next time|say that again|you picked the wrong/],
    ["refuse", /^(no|nope|nah|never|not (today|for|a|my|here|any)|forget it|sorry, no|closed)\b|\bwe're closed\b|\bi (don't|won't|can't|will not|cannot)\b|\bcan't (do|help|sell)|\bleave me\b|no deal|not for sale/],
    ["stop", /^(stop|halt|freeze|hold it|hold on|wait|stay|easy|hands|drop|down)\b|\bhands (up|where)\b/],
    ["go", /^(go|run|move|come on|come with|this way|over here|over there|follow|get (in|up|down|back)|in there|out|keep (moving|walking))\b/],
    ["thanks", /\b(thank|thanks|bless you|much obliged|i owe you one)\b/],
    ["offer", /\$ ?\d|\bdollars?\b|\b(take|have) (it|this|one|a|some|your)\b|\bhere('s| is| you| are)\b|^here\b|\bfor you\b|\bi('| wi)ll (pay|give|take you|show|throw)\b|\bwant (a|some|to|one|work)\b|\b(a|some) (job|work|room|bed|ride|coffee)\b|\bcome in\b|\bsit( down)?\b|\bbuy\b|\bcash\b/],
    ["ask", /\?["')]*$/],
    ["greet", /^(hey|hi|hello|morning|afternoon|evening|good (morning|afternoon|evening|night)|welcome|howdy)\b/],
    ["you", /^(you|sir|ma'am|miss|mister|kid|son|friend)[.!,]?$/],
  ];
  function kindOf(s) { s = s.toLowerCase().trim(); for (let i = 0; i < KINDS.length; i++) if (KINDS[i][1].test(s)) return KINDS[i][0]; return "tell"; }
  // [{ at: the letter it starts with, kind }]
  function partsOf(line, act) {
    const out = [], re = /[^.!?]+[.!?]*["')]*\s*/g; let m;
    while ((m = re.exec(line))) if (/[a-z0-9]/i.test(m[0])) out.push({ at: m.index, kind: act || kindOf(m[0]) });
    return out.length ? out : [{ at: 0, kind: act || "tell" }];
  }
  // whom he says it to
  const lastSaid = { spk: null, t: -1e9 };
  function toWhom(s, opts, now) {
    if (opts.to) return opts.to;
    if (isPlayer(s)) return null;
    const p = spot(s), P = CBZ.player; if (!p) return null;
    if (P && P.pos && !P.dead && (opts.force || engaged(s)) && playerDist(p) < 16) return P;
    const L = lastSaid.spk; if (L && L !== s && now - lastSaid.t < 9000) { const q = spot(L); if (q && Math.hypot(q.x - p.x, q.z - p.z) < 6) return isPlayer(L) ? P : L; }
    let best = null, bd = 3.6 * 3.6; const list = CBZ.cityPeds || CBZ.npcs || [];
    for (let i = 0; i < list.length; i++) { const x = list[i]; if (!x || x === s || x.dead || !x.group || !x.group.visible) continue; const q = x.pos || x.group.position, d = (q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z); if (d < bd) { bd = d; best = x; } }
    // (you, when you are about as near: he is saying it to be heard)
    if (P && P.pos && !P.dead) { const d = playerDist(p); if (d < 7 && (!best || d * d < bd * 2.2)) return P; }
    return best;
  }

  // ---- say ----------------------------------------------------------------
  function say(spk, text, opts) {
    opts = opts || {};
    if (!spk || !text || !playing() || !V) { refused++; return false; }
    // no inner monologue; the player speaks only when he says it ALOUD to
    // someone (a speech at a podium)
    if (isPlayer(spk) && !opts.phone && !opts.aloud) { narration++; return false; }
    if (downed(spk)) { refused++; return false; }
    if (!headOf(spk, opts, HEAD)) { refused++; return false; }
    if (typeof CBZ.speechGate === "function" && CBZ.speechGate(spk, opts) === false) { refused++; return false; }
    // (small talk stops where they are shooting: who shouts, runs, fights, is hurt, is on duty, belongs to one of the sides or to you still speaks)
    if (!opts.phone && !opts.force && !opts.important && !opts.radio && !opts.aloud && CBZ.cityQuiet && spk.kind === "civilian" && !spk.gang && !spk.companion && !spk.recruited && !(spk.alarmed > 0) && !spk.rage && !(spk.fear > 4) && !/flee|fight|confront|surrender/.test(spk.state || "") && !(spk.maxHp > 0 && spk.hp < spk.maxHp * 0.9) && !CBZ.cityQuiet()) { refused++; return false; }
    const d = opts.phone ? 0 : playerDist(HEAD);
    const ear = opts.ear || ((opts.force || engaged(spk)) ? EAR_ENGAGED : EAR);
    if (!(d <= ear)) { refused++; return false; }      // (nor is anybody heard who is nowhere)
    const raw = words(text, spk);
    if (!raw || (!opts.phone && !opts.aloud && isNarration(spk, raw))) { narration++; return false; }
    /* WHAT IS SAID IS SAID TO ITS END, a breath at a time, whoever says it. This used to hold for the telephone and for
       whoever was forced or important; a passer-by was cut at fifty-six letters: the second sentence was dropped, and one
       long sentence was not said at all, so everybody in the street talked in stumps. A new line from the same mouth ends it. */
    const mouth = opts.phone ? "phone" : spk; hush(mouth);
    const breaths = pieces(raw, opts.radio ? DIAL : CHARS), line = breaths[0], more = breaths.length > 1;
    if (!line) { refused++; return false; }
    // (as long as it takes to read, and longer if the caller asks)
    const life = more ? secsOf(line) + 0.2 : Math.max(1.6, 1.2 + line.length * 0.045, Math.min(4, +opts.secs || 0));
    let s = null;
    for (let i = 0; i < live.length; i++) if (live[i].spk === spk) { s = live[i]; break; }
    if (!s) {
      if (live.length >= MAX) {
        let far = 0;
        for (let i = 1; i < live.length; i++) if (live[i].d > live[far].d) far = i;
        if (!opts.force && !opts.phone && d >= live[far].d) { refused++; return false; }
        drop(far);
      }
      const el = document.createElement("div");
      el.className = "say";
      ensureRoot().appendChild(el);
      s = { spk: spk, el: el, t: 0, life: life, d: d, imp: false, occ: 0, occT: 0, opts: opts };
      live.push(s);
    }
    s.el.textContent = line;
    s.el.classList.remove("out");
    s.el.classList.toggle("phone", !!opts.phone);
    s.el.classList.toggle("radio", !!opts.radio);
    s.t = 0; s.life = life; s.d = d; s.opts = opts; s.phone = !!opts.phone;
    s.imp = !!(opts.important || opts.force);
    s.occT = 0;
    place(s, 0);
    said++;
    // THE MOUTH SAYS IT: systems/facial.js opens the speaker's lips in time
    // with these words (rig._say), and the people around him look at him
    const rig = rigOf(spk), now = CBZ.now || 0;
    if (rig && rig.faceRest && !opts.phone) {
      // (for as long as it stands there: it was fourteen letters a second, and then two seconds of a shut mouth under the words)
      const ms = Math.max(700, life * 1000 - 350);
      rig._say = { t0: now, text: line, rate: Math.max(7, Math.min(17, line.length / (ms / 1000))), ms, loud: line.indexOf("!") >= 0, to: toWhom(spk, opts, now), parts: partsOf(line, opts.act), n: (rig._say ? rig._say.n | 0 : 0) + 1 };
      if (rig._fa) rig._fa.nextPick = 0;
    }
    lastSaid.spk = spk; lastSaid.t = now;
    if (more) TAIL.set(mouth, setTimeout(function () { TAIL.delete(mouth); say(spk, breaths.slice(1).join(" "), Object.assign({}, opts, { force: !!(opts.force || opts.important || opts.phone || +opts.secs >= 2.6), secs: 0 })); }, (life - 0.2) * 1000));
    return true;
  }
  const TAIL = new Map();                          // mouth -> the timer of its next breath
  function hush(mouth) { const t = TAIL.get(mouth); if (t != null) { clearTimeout(t); TAIL.delete(mouth); } }
  function rigOf(s) {
    if (!s) return null;
    if (isPlayer(s)) return CBZ.playerChar || null;
    return s.char || (s.group && s.group.userData && typeof s.group.userData.charRig === "object" ? s.group.userData.charRig : null) || (s.faceRest ? s : null);
  }
  // who is talking right now (live, non-phone lines): facial.js turns heads to them
  const _speakers = [];
  function speakers() {
    _speakers.length = 0;
    for (let i = 0; i < live.length; i++) if (!live[i].phone && live[i].spk) _speakers.push(live[i].spk);
    return _speakers;
  }

  // a voice on the phone: by the player's hand, not in a HUD box
  function phone(text, opts) {
    const P = CBZ.player;
    if (!P) { refused++; return false; }
    opts = Object.assign({}, opts || {}, { phone: true, important: true });
    return say(P, text, opts);
  }

  // ---- occlusion (throttled; a wall between you and him mutes the line) ----
  function occluded(s) {
    const cam = CBZ.camera;
    if (!cam || s.phone) return false;
    try {
      if (typeof CBZ.clearLineOfFire === "function") {
        return !CBZ.clearLineOfFire(cam.position.x, cam.position.y, cam.position.z, HEAD.x, HEAD.y - 0.2, HEAD.z);
      }
    } catch (e) {}
    return false;
  }

  function firstPerson() {
    const cam = CBZ.camera, P = CBZ.player;
    if (!cam || !P || !P.pos) return false;
    const dx = cam.position.x - P.pos.x, dz = cam.position.z - P.pos.z;
    return dx * dx + dz * dz < 0.5;
  }

  // where the answer buttons stand while a question is up (city/campaign_ui.js), else null
  let stackTop = 1e9, cardTop = 1e9;
  function answers() { const U = CBZ.campaignUI; try { return U && U.answersRect ? U.answersRect() : null; } catch (e) { return null; } }
  /* A SET SPEAKS LOW (a dashboard, a nightstand), and low is where the thumbs
     are. The buttons as they stand now, twice a second and only while it talks. */
  const PRESS = "#tveh button,#tveh .tv-btn,#tbtns button,#tstick,#hotbar,#tExit,#cRadar,#cTopRight,#hudPauseBtn,.svbtn";
  const press = { t: -1e9, r: [] };
  function buttons() {
    const t = Date.now(); if (t - press.t < 500) return press.r; press.t = t; press.r = [];
    try { document.querySelectorAll(PRESS).forEach(function (el) { const q = el.getBoundingClientRect(); if (q.width > 2 && q.height > 2 && getComputedStyle(el).visibility !== "hidden") press.r.push(q); }); } catch (e) {}
    return press.r;
  }
  let mapAt = -1e9, map = null;
  function radar() { const t = Date.now(); if (t - mapAt > 700) { mapAt = t; map = null; try { const e = document.getElementById("cRadar"), q = e && e.getBoundingClientRect(); if (q && q.width > 2 && q.left < (window.innerWidth || 800) / 2) map = q; } catch (e) {} } return map; }
  function above(x, y, bw, bh) {
    const R = buttons(), y0 = y;
    for (let k = 0; k < 8; k++) { let hit = null; for (const r of R) if (x + bw / 2 > r.left - 6 && x - bw / 2 < r.right + 6 && y > r.top - 6 && y - bh < r.bottom + 6 && (!hit || r.top < hit.top)) hit = r; if (!hit) return y; y = hit.top - 8; if (y - bh < 6) break; }
    return y - bh < 6 ? y0 : y;
  }
  /* NO LINE LIES ON ANOTHER. Two who stand side by side and speak at once were read through each other (the crowd at the White
     House gate). Whoever spoke first keeps his place, the next one's words stand above his, and come down again as he walks off. */
  const taken = [];
  function clearOf(s, x, y, bw, bh, dt, alpha, h) {
    if (!bw || alpha < 0.05) return y;
    const hit = (py) => taken.find((q) => q.s !== s && x + bw / 2 > q.l - 4 && x - bw / 2 < q.r + 4 && py > q.t - 3 && py - bh < q.b + 3);
    let to = y, q;
    for (let k = 0; k < MAX && (q = hit(to)); k++) to = q.t - 4;
    if (to - bh < 4) { to = y; for (let k = 0; k < MAX && (q = hit(to)); k++) to = q.b + 4 + bh; if (to > h - 4) to = y; }      // (no room above: under it)
    const lift = to - y;
    s.lift = s.lift == null || !dt ? lift : s.lift + (lift - s.lift) * Math.min(1, dt * 14);
    y += s.lift;
    taken.push({ s, l: x - bw / 2, r: x + bw / 2, t: y - bh, b: y });
    return y;
  }
  function place(s, dt) {
    const cam = CBZ.camera;
    if (!cam) { s.el.style.visibility = "hidden"; return; }
    const w = window.innerWidth || 800, h = window.innerHeight || 600;
    let x, y, scale = 1, alpha = 1, edge = false;
    // the handset is up (city/phone.js): the voice sits BESIDE it, never on
    // the glass where the call's buttons are
    const pr = s.phone && CBZ.phoneScreenRect ? CBZ.phoneScreenRect() : null;
    if (pr) {
      s.el.style.visibility = "";
      const room = pr.left > 180;
      const px = room ? pr.left - 14 : (pr.left + pr.right) / 2, py = room ? pr.top + (pr.bottom - pr.top) * 0.32 : Math.max(40, pr.top - 8);
      s.el.style.transform = "translate(" + Math.round(px) + "px," + Math.round(py) + "px) translate(" + (room ? "-100%,-50%" : "-50%,-100%") + ")";
      s.el.style.setProperty("--a", "1");
      s.el.classList.remove("edge");
      return;
    }
    if (s.phone) {
      // the phone is in his right hand: bottom-right in first person, beside
      // his shoulder in third
      if (firstPerson() || !headOf(CBZ.player, { headY: 1.3 }, HEAD)) {
        x = w * 0.74; y = h * 0.66;
      } else {
        V.set(HEAD.x, HEAD.y, HEAD.z).project(cam);
        x = (V.x * 0.5 + 0.5) * w + 70; y = (-V.y * 0.5 + 0.5) * h;
      }
    } else {
      if (!headOf(s.spk, s.opts, HEAD)) { s.el.style.visibility = "hidden"; return; }
      V.set(HEAD.x, HEAD.y, HEAD.z).project(cam);
      if (isPlayer(s.spk) && firstPerson()) { V.x = 0; V.y = 0.62; V.z = 0; }          // (through his own eyes he has no head: his words stand over what he looks at)
      const behind = V.z > 1;
      let nx = V.x, ny = V.y;
      if (behind) { nx = -nx; ny = -ny; }
      const off = behind || Math.abs(nx) > 1.02 || Math.abs(ny) > 1.02;
      if (off) {
        if (!s.imp) { s.el.style.visibility = "hidden"; return; }
        // ride the nearest screen edge, pointing at him
        const m = Math.max(Math.abs(nx), Math.abs(ny), 1e-3);
        const k = behind ? 1 / m : Math.min(1, 1 / m);
        nx *= k; ny *= k;
        edge = true;
      }
      x = (nx * 0.5 + 0.5) * w; y = (-ny * 0.5 + 0.5) * h;
      if (edge) {
        x = Math.min(w - EDGE - 60, Math.max(EDGE + 60, x));
        y = Math.min(h - EDGE - 30, Math.max(EDGE + 40, y));
      }
      // distance: a man across the yard is smaller and fainter
      const ear = s.opts.ear || ((s.opts.force || engaged(s.spk)) ? EAR_ENGAGED : EAR);
      scale = Math.max(0.72, Math.min(1.12, 1.18 - s.d / 30));
      const far = s.d / ear;
      alpha = far < 0.6 ? 1 : Math.max(0, 1 - (far - 0.6) / 0.4);
      // a wall between: fade to a ghost
      s.occT -= dt;
      if (s.occT <= 0) { s.occT = 0.25; s.occ = occluded(s) ? 1 : 0; }
      if (s.occ) alpha *= s.opts && s.opts.wall ? 0.6 : 0.28;      // (wall: meant to be heard through it, city/motelnight.js)
      if (edge) alpha = Math.max(alpha, 0.8);
    }
    /* THE ANSWERS HAVE THEIR PLACE, THE WORDS STAND ABOVE IT. A line whose head
       is behind the answer buttons, or that rides the edge beside them, was
       read through "Stop them" (page run 2026-12-22, a phone). */
    // On portrait screens the pedals, steering and seated replies occupy
    // the lower half. Keep a driver's question above those controls.
    if (CBZ.touchMode && CBZ.player?.driving && s.spk._occCar && !s.phone) {
      y = Math.min(y, h * (h > w ? .41 : .50));
    }
    const A = answers();
    if (A) {
      const bw = (s.el.offsetWidth || 0) * scale, bh = (s.el.offsetHeight || 0) * scale;
      if (x + bw / 2 > A.left - 8 && x - bw / 2 < A.right + 8 && y > A.top - 10 && y - bh < A.bottom + 10) {
        y = Math.max(bh + 8, Math.min(A.top - 12, stackTop));
        stackTop = y - bh - 6;                                       // (two of them: one above the other)
        x = Math.max(bw / 2 + 8, Math.min(w - bw / 2 - 8, x));
      }
    }
    // The card has its place as well: it stands beside the man who speaks, so his own words reach into it. The shortest way out of it.
    const K = CBZ.interactCardBox ? CBZ.interactCardBox() : null;
    if (K) {
      const bw = (s.el.offsetWidth || 0) * scale, bh = (s.el.offsetHeight || 0) * scale, hit = (px, py, R) => px + bw / 2 > R.left - 8 && px - bw / 2 < R.right + 8 && py > R.top - 8 && py - bh < R.bottom + 8;
      if (bw && hit(x, y, K)) {
        let best = null, bd = 1e9;
        for (const q of [[x, Math.min(K.top - 10, cardTop)], [K.left - 10 - bw / 2, y], [K.right + 10 + bw / 2, y], [x, K.bottom + 10 + bh]]) {
          if (q[0] - bw / 2 < 4 || q[0] + bw / 2 > w - 4 || q[1] - bh < 4 || q[1] > h - 4 || (A && hit(q[0], q[1], A))) continue;
          const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; }
        }
        if (best) { if (best[1] < K.top) cardTop = best[1] - bh - 6; x = best[0]; y = best[1]; }
      }
    }
    // (nobody's words lie on the map: Dro's did, beside his wife's bed)
    const M = s.opts.radio ? null : radar(); if (M) { const bw = (s.el.offsetWidth || 0) * scale, bh = (s.el.offsetHeight || 0) * scale; if (x - bw / 2 < M.right + 6 && x + bw / 2 > M.left && y - bh < M.bottom + 4 && y > M.top) { if (M.right + 14 + bw < w) x = M.right + 14 + bw / 2; else y = M.bottom + 8 + bh; } }
    // (and none is cut off at the edge of the screen)
    if (!s.opts.radio) { const hw = (s.el.offsetWidth || 0) * scale / 2 + 6; if (hw > 6 && hw * 2 < w) x = Math.max(hw, Math.min(w - hw, x)); }
    if (s.opts.radio) {
      const bw = s.el.offsetWidth || 0; if (bw * scale > w - 20) scale = (w - 20) / bw;
      const hw = bw * scale / 2 + 8; x = hw * 2 < w ? Math.max(hw, Math.min(w - hw, x)) : w / 2;
      y = above(x, y, bw * scale, (s.el.offsetHeight || 0) * scale);
    }
    y = clearOf(s, x, y, (s.el.offsetWidth || 0) * scale, (s.el.offsetHeight || 0) * scale, dt, alpha, h);
    s.el.style.visibility = "";
    s.el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px) translate(-50%,-100%) scale(" + scale.toFixed(2) + ")";
    s.el.style.setProperty("--a", alpha.toFixed(2));
    s.el.classList.toggle("edge", edge);
  }

  function tick(dt) {
    const g = CBZ.game;
    const mode = g ? g.mode : null;
    if (mode !== lastMode) { lastMode = mode; clear(); }
    if (!live.length) return;
    if (!playing()) { clear(); return; }
    if (CBZ.camera) CBZ.camera.updateMatrixWorld();
    stackTop = cardTop = 1e9;
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      s.t += dt;
      // the question stays to be read for as long as it waits for its answer
      if (s.opts.asking && answers()) s.t = Math.min(s.t, s.life * 0.5);
      if (s.t >= s.life || (!s.phone && downed(s.spk))) { drop(i); continue; }
      if (s.t > s.life - 0.3 && !s.el.classList.contains("out")) s.el.classList.add("out");
      if (!s.phone) { const p = spot(s.spk); if (p) s.d = playerDist(p); }
    }
    taken.length = 0;
    for (let i = 0; i < live.length; i++) place(live[i], dt);
  }

  /* LONG AUTHORED LINES, SAID IN BREATHS. say() goes on by itself; a story
     beat that somebody waits on (Voss's briefing, a cabinet pitch, a phone
     call) is played back to back from here, with a word when it is over:
       pieces(text, max?)                        -> ["piece", ...]
       lines([{ by, line, aloud? }], onEnd)  -> handle {stop()}; by = speaker or "phone"
       then(by, text, fn)                    -> says all but the last piece,
                                                then fn(lastPiece) (a question
                                                that lands on its reply buttons) */
  function pieces(line, max) {
    max = max || CHARS;
    const s = String(words(line) || "").replace(/\s*[—–·•]\s*/g, ". ").replace(/\s+/g, " ").trim();
    if (!s) return [];
    if (s.length <= max) return [s];
    const out = [];
    let cur = "";
    const push = function (bit) {
      bit = bit.trim(); if (!bit) return;
      if (cur && (cur + " " + bit).length <= max) { cur += " " + bit; return; }
      if (cur) out.push(cur);
      cur = bit;
    };
    // (cut where a sentence ends, and nowhere else: matched sentence by sentence, whatever fitted no sentence was dropped. The
    // Vice President's 'before I came in. "No."' lost the "No." and kept the mark; a "3.5" lost everything before the point)
    const whole = [];
    s.replace(/([.!?]["')\]”’]*)\s+/g, "$1\n").split("\n").forEach(function (sn) {
      // (words he quotes are not cut in two while they fit one breath: the second half began with nothing and ended on a mark)
      const last = whole[whole.length - 1], open = last && (last.match(/"/g) || []).length % 2;
      if (open && (last + " " + sn).length <= max) whole[whole.length - 1] = last + " " + sn; else whole.push(sn);
    });
    whole.forEach(function (sn) {
      sn = sn.trim();
      if (sn.length <= max) { push(sn); return; }
      sn.replace(/([,;:])\s+/g, "$1\n").split("\n").forEach(function (cl) {
        if (cl.length <= max) { push(cl); return; }
        let w = "";
        cl.split(" ").forEach(function (word) {
          if (w && (w + " " + word).length > max) { push(w); w = word; } else w = w ? w + " " + word : word;
        });
        push(w);
      });
    });
    if (cur) out.push(cur);
    return out;
  }
  const running = [];
  function secsOf(t) { return Math.min(5.4, 1.6 + String(t).length * 0.045); }
  function voice(L, t, secs) {
    if (L.by === "phone") return phone(t, { secs: secs });
    return say(L.by, t, { secs: secs, force: true, important: true, aloud: !!L.aloud });
  }
  function lines(list, onEnd) {
    const q = [];
    (list || []).forEach(function (L) { if (L && L.by) pieces(L.line).forEach(function (t) { q.push({ L: L, t: t }); }); });
    const mouth = q.length ? q[0].L.by : null;
    for (let k = running.length - 1; k >= 0; k--) if (mouth && running[k].by === mouth) running[k].stop();
    let i = 0, timer = 0, stopped = false;
    const h = {
      by: mouth,
      stop: function () { stopped = true; clearTimeout(timer); const k = running.indexOf(h); if (k >= 0) running.splice(k, 1); },
    };
    running.push(h);
    const next = function () {
      if (stopped) return;
      if (i >= q.length) { h.stop(); if (onEnd) { try { onEnd(); } catch (e) {} } return; }
      const it = q[i++], secs = secsOf(it.t);
      try { voice(it.L, it.t, secs + 0.2); } catch (e) {}
      timer = setTimeout(next, secs * 1000);
    };
    next();
    return h;
  }
  function then(by, text, fn) {
    const bits = pieces(text);
    const last = bits.length ? bits.pop() : "";
    return lines(bits.map(function (t) { return { by: by, line: t }; }), function () { fn(last); });
  }
  function stopAll() { while (running.length) running.pop().stop(); TAIL.forEach(function (t) { clearTimeout(t); }); TAIL.clear(); }

  CBZ.speech = {
    pieces: pieces,
    lines: lines,
    then: then,
    stopAll: stopAll,
    say: say,
    speakers: speakers,
    kindOf: kindOf,
    phone: phone,
    clear: clear,
    words: words,
    tick: tick,
    audit: function () {
      return {
        said: said, refused: refused, narration: narration, live: live.length, max: MAX, ear: EAR,
        lines: live.map(function (s) { return { who: nameOf(s.spk) || (s.phone ? "phone" : "?"), text: s.el.textContent, d: +s.d.toFixed(1) }; }),
      };
    },
  };
  // order 97: after the camera moved (50) and after the prompt layer (96)
  if (typeof CBZ.onAlways === "function") CBZ.onAlways(97, tick);
})();
