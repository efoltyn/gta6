/* ============================================================
   systems/debugview.js — Settings → Debug: red text over people's heads
   saying what the code is doing with their bodies.

   Owner 2026-12-12: "players do really whack animations, debug mode should
   show red text above players heads saying what they are doing in the code
   so i can see what is triggering and causing these weird animations".

   Each label, for the nearest people in view (and you, in third person):
     1  who · state · what the brain decided (response, intent, threat)
     2  body: the branch entities/character.js animCharBody ran this frame
        (ch._ab), its speed, and the arm branch (ch._aa)
     3  the flags those branches read (hands up, cower, aim, held pose, ko…)
     4+ WHO MOVED EACH PART: every frame updater (CBZ.updaters / CBZ.always)
        is wrapped while debug is on; the watched bodies' arms, legs, torso
        and root are fingerprinted before and after each one, and the
        updater that changed a part is credited. Listed in run order, so the
        LAST name on a line is the one whose pose you see; a % under 100
        is a writer that comes and goes — the usual cause of a twitch.
        Names are file:line of the registration (config.js keeps them when
        debug was on at load; turned on mid-game it shows the order number
        until the next load).
     +  WHO FLIPPED IT: the flags and brain fields those branches read (state,
        surrender, hands up, held pose, aim, crouch, brain response, intent…)
        are watched: the last few changes are listed with the function and
        line that wrote them and how long ago ("set surrender off→on ←
        markGunpoint peds.js:6905 ← _gunpointOne peds.js:7210 · 1.2s ago").

   Costs nothing while off: no wrappers, no labels. On, it adds one
   fingerprint per watched body per updater per frame (8 bodies max).

   Exposes CBZ.debugView = { set(on), on(), refresh(), texts(), stats() }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || typeof document === "undefined") return;
  const THREE = window.THREE;

  const MAX = 8;              // bodies labelled at once
  const RANGE = 45;           // metres from the camera
  const PICK_S = 0.25;        // re-pick who to watch
  const TEXT_S = 0.2;         // rewrite label text
  const KEEP = 0.9;           // per-frame decay of a writer's score (~10 frames)
  const GROUPS = ["arms", "legs", "torso", "root"];

  let on = false;
  let root = null;            // label container
  const recs = [];            // watched: { a, ch, tag, el, w: [Map x4] }
  let nW = 0;
  const cur = new Float64Array(MAX * 4), nxt = new Float64Array(MAX * 4), endSig = new Float64Array(MAX * 4);
  let fresh = true, haveEnd = false;
  let pickT = 0, textT = 0, wrappedN = -1, rescanT = 0;
  let curNow = -1, prevNow = -1;                  // the frame clock now and one frame back
  const why = { people: 0, culled: 0, hidden: 0, far: 0, behind: 0, picked: 0 };
  const OUTSIDE = { order: 1e9, seq: 0, _dbgName: "outside the updaters (draw/input)" };

  // ---- fingerprints -----------------------------------------------------------
  const NONE = {};
  function rs(o, k) { if (!o) return 0; const r = o.rotation; return (r.x + r.y * 1.618 + r.z * 2.718) * k; }
  function ps(o, k) { if (!o) return 0; const p = o.position; return (p.x + p.y * 1.414 + p.z * 1.732) * k; }
  function sig(ch, out, i) {
    const P = ch.parts || NONE, L = ch.low || NONE;
    out[i] = rs(P.la, 1) + rs(P.ra, 3.1) + rs(L.la, 5.3) + rs(L.ra, 7.7) + ps(P.la, 11.3) + ps(P.ra, 13.1);
    out[i + 1] = rs(P.ll, 1) + rs(P.rl, 3.1) + rs(L.ll, 5.3) + rs(L.rl, 7.7) + ps(P.ll, 11.3) + ps(P.rl, 13.1);
    out[i + 2] = rs(ch.body, 1) + ps(ch.body, 3.1) + rs(ch.neck, 5.3);
    out[i + 3] = rs(ch.model, 1) + ps(ch.model, 3.1) + (ch.group ? ch.group.rotation.y * 17.3 : 0);
  }
  function snapAll(out) { for (let i = 0; i < nW; i++) sig(recs[i].ch, out, i * 4); }

  // ---- WHO FLIPPED THE STATE: the decisions the pose branches read, watched
  // the same way. A change between two updaters is logged with that updater.
  const KEYS = [
    ["a", "state"], ["a", "surrender"], ["a", "poseHandsUp"], ["a", "poseCower"], ["a", "poseAimBack"],
    ["a", "armed"], ["a", "_holstered"], ["a", "_drawWhy"], ["a", "raging"], ["a", "ko"],
    ["c", "handsUp"], ["c", "surrender"], ["c", "pose"], ["c", "aimingPose"], ["c", "carryPose"],
    ["c", "crouch"], ["c", "sitting"], ["c", "lying"], ["c", "koPose"], ["c", "reachT"], ["c", "punchT"],
    ["b", "response"], ["i", "kind"],
  ];
  function holderOf(R, k) {
    const w = KEYS[k][0];
    return w === "a" ? R.a : w === "c" ? R.ch : w === "b" ? R.a._brain : (R.a._brain && R.a._brain.intent);
  }
  function norm(v) {
    if (typeof v === "number") return v > 0;          // a weight or a timer: on/off is the decision
    return v == null || v === false ? null : v;
  }
  function keyVal(R, k) { const o = holderOf(R, k); return o ? norm(o[KEYS[k][1]]) : null; }

  /* THE EXACT LINE. Between two updaters only says which updater; a watched
     body's flags are turned into accessors while it is watched, so the write
     itself is caught and its call stack read: "markGunpoint peds.js:6905 ←
     _gunpointOne peds.js:7210". Only on a change of the decision, and only
     for the few bodies labelled; put back to plain fields when unwatched. */
  function stackHere() {
    const lines = String((new Error()).stack || "").split("\n"), out = [];
    for (let i = 0; i < lines.length && out.length < 3; i++) {
      const L = lines[i];
      const m = L.match(/(src\/[^:?)\s]+\.js)(?:\?[^:)\s]*)?:(\d+)/);
      if (!m || /systems\/debugview\.js/.test(m[1])) continue;
      const fn = (L.match(/at\s+(?:[\w$.]+\.)?([\w$<>]+)\s+\(/) || L.match(/^\s*(?:[\w$.]+\.)?([\w$<>]+)@/) || [])[1];
      out.push((fn && fn !== "Object" ? fn + " " : "") + m[1].replace(/^src\/(city|systems|entities|core)\//, "") + ":" + m[2]);
    }
    return out.join(" ← ");
  }
  function trap(R, k) {
    const o = holderOf(R, k), key = KEYS[k][1];
    if (!o || typeof o !== "object") return;
    const d = Object.getOwnPropertyDescriptor(o, key);
    if (d && (d.get || d.set || !d.configurable || !d.writable)) return;   // already an accessor, or locked
    if (!d && !Object.isExtensible(o)) return;
    let val = d ? d.value : undefined;
    Object.defineProperty(o, key, {
      configurable: true, enumerable: d ? d.enumerable : true,
      get: function () { return val; },
      set: function (v) {
        if (on && norm(v) !== norm(val) && R.vals[k] !== norm(v)) {
          R.log.push({ k: k, from: R.vals[k], to: norm(v), u: null, how: stackHere(), t: CBZ.now });
          if (R.log.length > 6) R.log.shift();
          R.vals[k] = norm(v);
        }
        val = v;
      },
    });
    R.traps.push([o, key, !d]);
  }
  function untrapAll(R) {
    for (const [o, key, wasAbsent] of R.traps) {
      const v = o[key];
      delete o[key];
      if (!(wasAbsent && v === undefined)) o[key] = v;
    }
    R.traps.length = 0;
  }
  function seedVals(R) { for (let k = 0; k < KEYS.length; k++) { R.vals[k] = keyVal(R, k); trap(R, k); } }
  function scanVals(u) {
    for (let i = 0; i < nW; i++) {
      const R = recs[i];
      for (let k = 0; k < KEYS.length; k++) {
        const v = keyVal(R, k);
        if (v === R.vals[k]) continue;
        R.log.push({ k: k, from: R.vals[k], to: v, u: u, t: CBZ.now });
        if (R.log.length > 6) R.log.shift();
        R.vals[k] = v;
      }
    }
  }
  function credit(u, a, b) {
    for (let i = 0; i < nW; i++) {
      const R = recs[i];
      for (let g = 0; g < 4; g++) {
        const x = a[i * 4 + g], y = b[i * 4 + g];
        if (x === y || Math.abs(x - y) <= 1e-7 * (1 + Math.abs(x))) continue;
        let e = R.w[g].get(u);
        if (!e) { e = { score: 0, wrote: false }; R.w[g].set(u, e); }
        e.wrote = true;
      }
    }
  }

  // ---- naming the code ----------------------------------------------------------
  function nameOf(u) {
    if (u._dbgName) return u._dbgName;
    let n = u.source ? String(u.source).replace(/^src\//, "") : "";
    if (!n || n === "micro") n = "order " + u.order + (u._dbgOrig && u._dbgOrig.name ? " " + u._dbgOrig.name : "");
    return (u._dbgName = n);
  }

  // ---- wrapping every frame updater ---------------------------------------------
  function wrap(u) {
    if (!u || u._dbgOrig || typeof u.fn !== "function" || u.fn === frame) return;   // never the reader itself
    const f = u.fn;
    u._dbgOrig = f;
    u.fn = function (dt) {
      if (!nW) return f(dt);
      if (fresh) {
        snapAll(cur);
        if (haveEnd) { credit(OUTSIDE, endSig, cur); scanVals(OUTSIDE); }
        fresh = false;
      }
      const r = f(dt);
      snapAll(nxt);
      credit(u, cur, nxt);
      cur.set(nxt);
      scanVals(u);
      return r;
    };
  }
  function unwrap(u) {
    if (!u || !u._dbgOrig) return;
    u.fn = u._dbgOrig;
    u._dbgOrig = null;
  }
  function wrapAll() {
    const U = CBZ.updaters || [], A = CBZ.always || [];
    for (let i = 0; i < U.length; i++) wrap(U[i]);
    for (let i = 0; i < A.length; i++) wrap(A[i]);
    wrappedN = U.length + A.length;
  }
  function unwrapAll() {
    const U = CBZ.updaters || [], A = CBZ.always || [];
    for (let i = 0; i < U.length; i++) unwrap(U[i]);
    for (let i = 0; i < A.length; i++) unwrap(A[i]);
    wrappedN = -1;
  }

  // ---- who is in view -------------------------------------------------------------
  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  function headPos(ch, out) {
    const h = ch.head || ch.neck;
    if (h && h.getWorldPosition) { h.getWorldPosition(out); out.y += 0.42; return out; }
    out.copy(ch.group.position); out.y += 2.1; return out;
  }
  function pick() {
    const cam = CBZ.camera; if (!cam) return;
    cam.getWorldDirection(_f);
    const cp = cam.position, seen = new Set(), cand = [];
    why.people = why.culled = why.hidden = why.far = why.behind = 0;
    const consider = (a, ch, tag) => {
      if (!a || !ch || !ch.group || seen.has(ch)) return;
      seen.add(ch);
      why.people++;
      if (a.culled) { why.culled++; return; }
      if (!ch.group.parent || ch.group.visible === false) { why.hidden++; return; }
      headPos(ch, _v);
      const dx = _v.x - cp.x, dy = _v.y - cp.y, dz = _v.z - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > RANGE || d < 0.9) { why.far++; return; }                  // too far, or the lens is in the head
      if ((dx * _f.x + dy * _f.y + dz * _f.z) / d < 0.25) { why.behind++; return; }   // behind or far off to the side
      cand.push({ a, ch, tag, d });
    };
    const P = CBZ.player;
    if (P && CBZ.playerChar && CBZ.playerChar.parts) consider(P, CBZ.playerChar, "YOU");
    const lists = [[CBZ.cityPeds, null], [CBZ.cityCops, "cop"], [CBZ.guards, "guard"], [CBZ.npcs, null]];
    for (const [L, tag] of lists) {
      if (!L) continue;
      for (let i = 0; i < L.length; i++) { const a = L[i]; if (a && a.char) consider(a, a.char, tag); }
    }
    cand.sort((p, q) => p.d - q.d);
    const keep = cand.slice(0, MAX);
    why.picked = keep.length;
    // keep the records (and their writer history) of bodies still watched
    const old = recs.splice(0, recs.length);
    for (const c of keep) {
      let R = null;
      for (let i = 0; i < old.length; i++) if (old[i] && old[i].ch === c.ch) { R = old[i]; old[i] = null; break; }
      if (!R) { R = { a: c.a, ch: c.ch, tag: c.tag, el: null, w: [new Map(), new Map(), new Map(), new Map()], vals: [], log: [], traps: [] }; seedVals(R); }
      if (R.a !== c.a) {                       // a pooled rig now wears someone else
        untrapAll(R); R.a = c.a; R.log.length = 0; seedVals(R);
      }
      R.tag = c.tag;
      recs.push(R);
    }
    for (const R of old) if (R) { untrapAll(R); if (R.el) R.el.remove(); }
    nW = recs.length;
    fresh = true; haveEnd = false;
  }

  // ---- what the label says ----------------------------------------------------------
  function num(v) { return Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1); }
  function str(v) { return typeof v === "string" && v ? v : null; }
  function who(R) {
    const a = R.a, b = a._brain;
    if (R.tag === "YOU") return "YOU";
    const kind = R.tag || str(a.role) || str(a.kind) || str(a.type) || str(a.job) || (b && b.archId) || "person";
    const nm = str(a.name) || str(a.first);
    return nm ? kind + " " + nm : kind;
  }
  function brainLine(R) {
    const a = R.a, b = a._brain, out = [];
    const st = str(a.state); if (st) out.push("state " + st);
    for (const k of ["task", "activity", "doing", "plan"]) { const v = str(a[k]); if (v) out.push(k + " " + v); }
    if (b) {
      let r = b.response || "";
      if (b.threatHow && b.threatHow !== b.response) r += "/" + b.threatHow;
      if (r) out.push("brain " + r);
      const it = b.intent;
      if (it && it.kind && it.kind !== "none") out.push("intent " + it.kind + (it.posture && it.posture !== "stand" ? " " + it.posture : ""));
      const th = b.threatR;
      if (th && th.source && th.kind) out.push("threat " + th.kind + (th.aimingAtMe ? " (aimed at me)" : "") + (th.armed ? " armed" : ""));
    }
    return out.join(" · ");
  }
  function bodyLine(R) {
    const ch = R.ch;
    const ran = ch._animAt != null && ch._animAt > prevNow;   // animChar ran since the last frame's pass
    let s = "body: " + (ran ? (ch._ab || "?") : "NOT ANIMATED THIS FRAME (last: " + (ch._ab || "?") + ")");
    if (ran && ch._ab === "locomotion") {
      const v = ch._abSpd || 0;
      s += " " + (v <= 0.2 ? "standing" : v.toFixed(1) + " m/s");
    }
    s += " · arms: " + (ch._aa || "?");
    if (ch._aa === "held pose" && ch.pose) s += " \"" + ch.pose + "\"";
    return s;
  }
  // [read from, key, label]: anything truthy is listed; numbers show their value
  const FLAGS = [
    ["a", "dead", "dead"], ["a", "ko", "ko"], ["a", "surrender", "surrender"], ["a", "surrenderT", "surrenderT"],
    ["a", "poseHandsUp", "poseHandsUp"], ["a", "poseCower", "poseCower"], ["a", "poseAimBack", "poseAimBack"],
    ["a", "armed", "armed"], ["a", "_holstered", "holstered"], ["a", "_holster", "holster"], ["a", "_gunLowered", "gunLowered"],
    ["a", "_gunHidden", "gunHidden"], ["a", "_drawWhy", "drawWhy"], ["a", "raging", "raging"], ["a", "fleeing", "fleeing"],
    ["a", "_cbAfter", "after-cower"], ["a", "_traversal", "traversal"], ["a", "cuffed", "cuffed"], ["a", "ragdoll", "ragdoll"],
    ["c", "handsUp", "ch.handsUp"], ["c", "surrender", "ch.surrender"], ["c", "aimingPose", "aimingPose"],
    ["c", "carryPose", "carryPose"], ["c", "crouch", "crouch"], ["c", "koPose", "koPose"], ["c", "koT", "koT"],
    ["c", "reachT", "reachT"], ["c", "punchT", "punchT"], ["c", "punchKind", "punch"], ["c", "_huT", "handsUpT"],
    ["c", "kneelB", "kneel"], ["c", "legGone", "legGone"], ["c", "legHurt", "legHurt"], ["c", "handCarry", "handCarry"],
    ["c", "mount", "mount"], ["c", "cuffed", "ch.cuffed"],
  ];
  function flagLine(R) {
    const out = [];
    for (const [w, k, label] of FLAGS) {
      const v = (w === "a" ? R.a : R.ch)[k];
      if (!v) continue;
      if (typeof v === "number") out.push(label + " " + num(v));
      else if (typeof v === "string") out.push(label + " " + v);
      else out.push(label);
    }
    return out.length ? "flags: " + out.join(", ") : "flags: none";
  }
  function shortVal(v) { return v === true ? "on" : v == null ? "off" : String(v); }
  function changeLines(R) {
    const out = [];
    for (let i = R.log.length - 1; i >= 0 && out.length < 3; i--) {
      const e = R.log[i], ago = (CBZ.now - e.t) / 1000;
      if (ago > 10) break;
      const key = KEYS[e.k], label = (key[0] === "c" ? "ch." : key[0] === "b" ? "brain." : key[0] === "i" ? "intent." : "") + key[1];
      out.push("set " + label + " " + shortVal(e.from) + "→" + shortVal(e.to) +  " ← " + (e.how || (e.u ? nameOf(e.u) : "?")) + " · " + ago.toFixed(1) + "s ago");
    }
    return out;
  }
  function writerLines(R) {
    const lines = [];
    for (let g = 0; g < 4; g++) {
      const ents = [];
      R.w[g].forEach((e, u) => { if (e.score > 0.03) ents.push([u, e.score]); });
      if (!ents.length) continue;
      ents.sort((p, q) => (p[0].order - q[0].order) || ((p[0].seq || 0) - (q[0].seq || 0)));
      lines.push(GROUPS[g] + " ← " + ents.map(([u, sc]) => nameOf(u) + (sc > 0.95 ? "" : " " + Math.round(sc * 100) + "%")).join(" → "));
    }
    return lines.length ? lines : ["nothing moved it"];
  }

  // ---- the labels -----------------------------------------------------------------
  /* ONE FULL READOUT, THE REST SHORT, NONE ON TOP OF EACH OTHER. The person
     nearest the middle of the screen (where you look or aim) gets every
     line; everyone else gets who/state, the arm branch and their latest
     change. A label that would cover another moves up, with a thin stem
     back down to its head. */
  function ensureRoot() {
    if (root) return root;
    root = document.createElement("div");
    root.id = "debugLabels";
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:40;overflow:hidden";
    document.body.appendChild(root);
    return root;
  }
  function labelEl(R) {
    if (R.el) return R.el;
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;left:0;top:0;will-change:transform";
    const tx = document.createElement("div");
    tx.style.cssText = "white-space:pre;font:600 12px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;" +
      "color:#ff3b3b;text-align:left;background:rgba(0,0,0,.55);padding:3px 6px;border-radius:4px;" +
      "text-shadow:0 1px 1px #000";
    const st = document.createElement("div");
    st.style.cssText = "position:absolute;left:50%;top:100%;width:1px;background:#ff3b3b;height:0";
    el.appendChild(tx); el.appendChild(st);
    ensureRoot().appendChild(el);
    R.tx = tx; R.st = st; R.bw = 0; R.bh = 0;
    return (R.el = el);
  }
  const _p = new THREE.Vector3();
  function project(R, W, H) {
    headPos(R.ch, _p);
    _p.project(CBZ.camera);
    R.vis = !(_p.z > 1 || _p.z < -1 || Math.abs(_p.x) > 1.2 || Math.abs(_p.y) > 1.2);
    R.sx = (_p.x * 0.5 + 0.5) * W; R.sy = (-_p.y * 0.5 + 0.5) * H;
  }
  function firstFrame(how) { return how ? how.split(" ← ")[0] : how; }
  function fullText(R) {
    const bl = brainLine(R);
    return [who(R) + (bl ? " · " + bl : ""), bodyLine(R), flagLine(R)].concat(changeLines(R), writerLines(R)).join("\n");
  }
  function shortText(R) {
    const ch = R.ch, st = str(R.a.state);
    let t = who(R) + (st ? " · " + st : "") + "\n" + (ch._ab || "?") + " · arms: " + (ch._aa || "?");
    const e = R.log[R.log.length - 1];
    if (e && (CBZ.now - e.t) / 1000 <= 10) {
      const key = KEYS[e.k];
      t += "\n" + key[1] + " →" + shortVal(e.to) + " ← " + (firstFrame(e.how) || (e.u ? nameOf(e.u) : "?"));
    }
    return t;
  }
  const _placed = [];
  function layout(W, H, writeText) {
    // focus: the visible label nearest the middle of the screen
    let focus = null, best = Infinity;
    for (let i = 0; i < nW; i++) {
      const R = recs[i];
      if (!R.vis) continue;
      const dx = R.sx - W / 2, dy = R.sy - H / 2, d = dx * dx + dy * dy;
      if (d < best) { best = d; focus = R; }
    }
    const order = [];
    for (let i = 0; i < nW; i++) {
      const R = recs[i], el = labelEl(R);
      if (!R.vis) { el.style.display = "none"; continue; }
      el.style.display = "block";
      const full = R === focus;
      if (writeText || R.full !== full) {
        R.full = full;
        const t = full ? fullText(R) : shortText(R);
        if (R.tx.textContent !== t) { R.tx.textContent = t; R.bw = R.tx.offsetWidth; R.bh = R.tx.offsetHeight; }
      }
      order.push(R);
    }
    // the focused label first (it keeps its spot), then nearest the bottom
    order.sort((p, q) => (q === focus) - (p === focus) || q.sy - p.sy);
    _placed.length = 0;
    for (const R of order) {
      const w = R.bw, h = R.bh, gap = 8;
      let x = Math.max(4, Math.min(W - w - 4, R.sx - w / 2)), y = R.sy - h - gap;
      for (let n = 0; n < 12; n++) {
        let hit = null;
        for (const o of _placed) if (x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y) { hit = o; break; }
        if (!hit) break;
        y = hit.y - h - 3;
      }
      _placed.push({ x: x, y: y, w: w, h: h });
      R.el.style.transform = "translate(" + (x | 0) + "px," + (y | 0) + "px)";
      R.el.style.zIndex = R === focus ? "2" : "1";
      // the stem from the label's bottom-middle down to the head
      R.st.style.left = ((R.sx - x) | 0) + "px";
      R.st.style.height = Math.max(0, (R.sy - (y + h)) | 0) + "px";
    }
  }

  // the end-of-frame pass: decay the writer scores, re-pick, draw the labels
  function frame(dt) {
    if (!on) return;
    const newFrame = CBZ.now !== curNow;
    if (newFrame) { prevNow = curNow; curNow = CBZ.now; }
    const U = CBZ.updaters || [], A = CBZ.always || [];
    rescanT -= dt || 0;
    if (U.length + A.length !== wrappedN || rescanT <= 0) { wrapAll(); rescanT = 2; }
    for (let i = 0; i < nW && newFrame; i++) {     // a refresh() inside one frame is not a frame
      const R = recs[i];
      for (let g = 0; g < 4; g++) {
        R.w[g].forEach((e, u, m) => {
          e.score = e.score * KEEP + (e.wrote ? 1 - KEEP : 0);
          e.wrote = false;
          if (e.score < 0.01) m.delete(u);
        });
      }
    }
    pickT -= dt || 0;
    if (pickT <= 0) { pick(); pickT = PICK_S; }
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const rect = canvas ? canvas.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
    textT -= dt || 0;
    const writeText = textT <= 0;
    if (writeText) textT = TEXT_S;
    for (let i = 0; i < nW; i++) { const R = recs[i]; if (R.ch && R.ch.group) project(R, rect.width, rect.height); else R.vis = false; }
    layout(rect.width, rect.height, writeText);
    snapAll(endSig); haveEnd = nW > 0;
    fresh = true;
  }

  function set(v) {
    v = !!v;
    if (v === on) return;
    on = v;
    if (on) {
      wrapAll();
      pickT = 0; textT = 0;
    } else {
      unwrapAll();
      for (const R of recs) { untrapAll(R); if (R.el) R.el.remove(); }
      recs.length = 0; nW = 0;
      if (root) { root.remove(); root = null; }
    }
  }
  CBZ.debugView = {
    set: set,
    on: function () { return on; },
    // re-pick and re-place now (a capture that moved the camera by hand)
    refresh: function () { if (!on) return; pickT = 0; textT = 0; frame(0); },
    // the label texts and why people were skipped, for probes
    texts: function () { return recs.map(function (R) { return R.tx ? R.tx.textContent : ""; }); },
    stats: function () { return Object.assign({ on: on, boot: !!CBZ.debugBoot, wrapped: wrappedN, watched: nW }, why); },
  };

  // last in the frame: every updater and always-runner has posed the bodies
  if (CBZ.onAlways) CBZ.onAlways(1e7, frame);
  if (CBZ.debugBoot) set(true);
})();
