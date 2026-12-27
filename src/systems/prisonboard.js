/* ============================================================
   systems/prisonboard.js: THE WAY OUT THROUGH THE FRONT DOOR.

   MAIL. An envelope is on his bunk when he comes back to his cell. The first
     one is from the Board and has a date in it. He holds it and reads it; it is
     a piece of paper, not a message on the glass.
   DANA, his sister, two in the afternoon, the third window, a phone each side
     of the glass. She remembers: this visit, the one before, and the last man
     you were (kept on this machine, across runs): whether you kept your word to
     her, whether you went over the wall and came back, whether you came home.
     She can put money on your books, write to the Board, or have something left
     in the yard for you. An officer walks up and down behind the stools and
     hears what is said when he is behind yours. Look over your shoulder.
   THE BOARD. Three people, your file, your photograph. They ask about what is
     in it, and only what is in it: every write-up that stuck
     (systems/prisondiscipline.js), whether you own it, where you would go. Each
     of the three has a mind of their own and it takes two. A no is a new date.
     A yes is a door: S.released (systems/prisonarrival.js), and the run is over
     without anybody chasing him.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, S = CBZ && CBZ.prisonStory;
  if (!S) return;
  const g = CBZ.game, player = CBZ.player, PI = Math.PI;
  const intake = function () { return CBZ.prisonIntake; };
  const root = function () { return CBZ.prisonRoot || CBZ.scene; };

  /* ---- what she remembers (this machine) ---- */
  const KEY = "cbz.prison.dana";
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY) || "null"); if (o && isFinite(o.n)) return o; } catch (e) {} return { n: 0, trust: 0, last: "", promised: false, asked: 0 }; }
  let M = load();
  function save() { M.trust = Math.max(-2, Math.min(4, M.trust || 0)); try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) {} }
  const DANA = { name: "Dana", look: { build: "f", hair: 0x4a2e1c, legs: 0x2c3646, torso: 0x7c4a52, collar: 0x7c4a52, arms: 0x7c4a52, skin: 0xd7a27e, shoes: 0x2a2522 } };
  const WEAR = ["blouse", "denim_jacket", "hoodie"];

  /* ==========================================================
     1. MAIL
     ========================================================== */
  const letters = {
    date: function () { const t = S.rec.board; return { board: true, lines: ["Your case comes before the", "Board on " + S.weekday(t) + ",", "at " + S.clock(t) + ".", "", "We will read your file from", "the day you arrived to the", "day we see you.", "", "What is in it is up to you."] }; },
    moved: function () { const t = S.rec.board; return { board: true, lines: ["Because of a write-up in", "your file, your hearing has", "been moved.", "", "The new date is " + S.weekday(t) + ",", "at " + S.clock(t) + "."] }; },
    denied: function () { const t = S.rec.board; return { board: true, lines: ["The Board voted not to", "release you at this time.", "", "You will be seen again on", S.weekday(t) + ", at " + S.clock(t) + "."] }; },
    absent: function () { const t = S.rec.board; return { board: true, lines: ["You were called and did not", "come. The Board has put that", "in your file.", "", "You will be called again on", S.weekday(t) + ", at " + S.clock(t) + "."] }; },
    money: function () { return { lines: ["Forty on your books, like", "I said.", "", "Eat something that isn't", "out of a bag.", "", "D."], give: function () { if (CBZ.econ && CBZ.econ.addCigs) CBZ.econ.addCigs(14); if (CBZ.econ && CBZ.econ.addItem) CBZ.econ.addItem("Energy Bar", 2); } }; },
    turned: function () { return { lines: ["Drove two hours. They said", "you were in the hole and", "sent me home.", "", "I'll try again tomorrow.", "", "D."] }; },
    sent: function () { return { lines: ["I wrote to them. Two pages.", "I told them about the roof,", "and about Dad.", "", "Don't make me a liar.", "", "D."] }; },
  };
  let env = null, page = null, here = null;                      // here = the letter lying on the bunk
  function envelope() {
    if (env) return env;
    const p = new CBZ.corridorKit.Paint(); env = new THREE.Group(); env.userData.dynamic = env.userData.mover = true;
    p.box(0, 0.003, 0, 0.225, 0.005, 0.115, 0xe9e7de); p.box(0.08, 0.0062, -0.034, 0.026, 0.001, 0.03, 0x9a4b43); for (let i = 0; i < 3; i++) p.box(-0.01, 0.0062, -0.005 + i * 0.016, 0.09 - i * 0.015, 0.0008, 0.0035, 0x3a3f47);
    p.mesh(env, true); return env;
  }
  // a sheet of paper with that on it: typed by the Board, by hand from her
  function sheet(L) {
    if (!page) {
      const cv = document.createElement("canvas"); cv.width = 512; cv.height = 660; const tx = new THREE.CanvasTexture(cv);
      if (THREE.SRGBColorSpace && CBZ.renderer && CBZ.renderer.outputColorSpace === THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.216, 0.279), new THREE.MeshLambertMaterial({ map: tx, emissiveMap: tx, emissive: 0x6a6a66, side: THREE.DoubleSide }));
      page = new THREE.Group(); page.userData.dynamic = page.userData.mover = true; page.add(m); page.cv = cv; page.tx = tx;
    }
    const c = page.cv.getContext("2d"), W = 512, H = 660;
    c.fillStyle = L.board ? "#f1f0ea" : "#f3efdf"; c.fillRect(0, 0, W, H); c.textBaseline = "alphabetic";
    if (L.board) { c.fillStyle = "#1c1e22"; c.font = "700 27px Georgia, serif"; c.fillText("PAROLE BOARD", 46, 74); c.fillRect(46, 90, W - 92, 2); c.font = "25px 'Courier New', Courier, monospace"; }
    else { c.strokeStyle = "rgba(90,120,170,.32)"; c.lineWidth = 1.5; for (let y = 98; y < H - 30; y += 44) { c.beginPath(); c.moveTo(24, y); c.lineTo(W - 24, y); c.stroke(); } c.fillStyle = "#23315a"; c.font = "33px 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive"; }
    for (let i = 0; i < L.lines.length; i++) c.fillText(L.lines[i], L.board ? 46 : 40, L.board ? 150 + i * 46 : 90 + i * 44);
    // the folds it came in
    c.fillStyle = "rgba(0,0,0,.05)"; for (const y of [H / 3, H * 2 / 3]) c.fillRect(0, y, W, 5);
    page.tx.needsUpdate = true; return page;
  }
  function bunkSpot() {
    const cb = CBZ.cellblock, c = cb && cb.playerCell, b = c && c.bunk; if (!b) return null;
    // on the bare sheet between the pillow and the fold, toward the side he gets in at (bunk.top is a world height)
    const k = (b.mattLon || 1.8) / 2 - 0.62, z = b.along === "z", q = { x: z ? b.x : b.x - k, z: z ? b.z - k : b.z }, by = S.bedside(q);
    return { x: q.x + by.nx * 0.2, y: b.top + 0.006, z: q.z + by.nz * 0.2, by: by, along: z };
  }
  function deliver() {
    const q = S.rec.mail; if (here || !q || !q.length) return;
    const h = CBZ.prisonSchedule ? CBZ.prisonSchedule.hour() : 12, s = bunkSpot(); if (!s || h < 7.2 || h > 20) return;
    if (S.near(s.x, s.z, 11)) return;                                       // (nobody watches it arrive)
    here = letters[q.shift()]; if (!here) return; here = here();
    const e = envelope(); root().add(e); e.visible = true; e.position.set(s.x, s.y, s.z); e.rotation.y = (s.along ? PI / 2 : 0) + 0.35;
  }
  function* reading() {
    const me = S.me, L = here, s = bunkSpot(), e = env; if (!L || !s) return;
    me.take().go([[s.by.x, s.by.z]], 1.2, s.by.yaw); yield [me.at, 4];
    me.ch._custAt = { x: s.x, y: s.y, z: s.z, fx: -s.by.nx, fz: -s.by.nz }; me.ch._custSign = null; me.pose = "custCounter"; yield 0.6;
    here = null; e.visible = false; S.sfx("cloth", s, { ref: 3, volume: 0.6 });
    const p = sheet(L); root().add(p); me.pose = "custRead"; me.hold = { o: p, x: 0, y: 0.60, z: 0.36, ry: PI, rx: -0.85 }; S.onEnd(function () { if (p.parent) p.parent.remove(p); });
    yield 0.6;
    const c = new THREE.Vector3(), n = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(); p.updateWorldMatrix(true, false); p.getWorldPosition(c); n.applyQuaternion(p.getWorldQuaternion(q));
    S.view([c.x + n.x * 0.42, c.y + n.y * 0.42, c.z + n.z * 0.42], [c.x, c.y, c.z]);
    const a = S.ask({ verb: "Put it away", at: c, key: "e" }); yield [a, 60]; S.unask();
    S.view(null); me.hold = null; p.visible = false; me.pose = null; S.sfx("cloth", player.pos, { ref: 3, volume: 0.4 }); if (L.give) L.give(); yield 0.2; p.visible = true;
  }
  CBZ.prisonLetterRead = function () { if (here && S.plain() && !S.busy()) S.play("letter", reading(), { custody: false }); };
  CBZ.onUpdate(31.3, function () {
    if (!here || !env || g.mode !== "escape" || S.busy() || !CBZ.prisonPrompt) return;
    const p = env.position, d2 = (player.pos.x - p.x) * (player.pos.x - p.x) + (player.pos.z - p.z) * (player.pos.z - p.z);
    if (d2 < 2.6 && Math.abs(player.pos.y - p.y) < 1.6) CBZ.prisonPrompt("prison-letter", "@prisonLetterRead", "Read the letter", { at: p, d2: d2 * 0.5, key: "e", bind: true, noReach: true });
  });

  /* ==========================================================
     2. BEING SENT FOR
     ========================================================== */
  // something is going on with him that comes before any of this
  function trouble() {
    return !!(player.captureState && player.captureState !== "normal" || player.dead || (g.detection || 0) > 40 || CBZ.prisonOffenseNow && CBZ.prisonOffenseNow() ||
      CBZ.lockdownActive && CBZ.lockdownActive() || CBZ.playerDowned && CBZ.playerDowned());
  }
  function able() {
    if (!S.plain() || S.busy() || S.held() || player.driving || CBZ.crawling || trouble() || CBZ.playerCellSealed && CBZ.playerCellSealed()) return false;
    const p = player.pos; if (CBZ.restrictedZoneAt && CBZ.restrictedZoneAt(p) || CBZ.prisonOutOfBounds && CBZ.prisonOutOfBounds(p.x, p.z) || CBZ.prisonOutside && CBZ.prisonOutside.isOut && CBZ.prisonOutside.isOut()) return false;
    for (const n of CBZ.npcs || []) if (n && n.huntPlayer > 0 && !n.dead) return false;
    return CBZ.moves.posture(player) === "stand";
  }
  /* he comes over to you, wherever you have got to, and says it once. He goes
     where he can walk: put a wall between you and he stops, and after a moment
     he leaves it and asks again later. In your own cell he comes to the door of
     it. -1 = it did not come to an answer. */
  function* fetch(o, line, yes, no) {
    let t = 0, re = 0, lost = 0, door = null;
    yield function (dt) {
      t += dt; const p = player.pos, d = Math.hypot(p.x - o.pos.x, p.z - o.pos.z); o.look = player;
      if (o.gone || trouble()) return true;
      if (S.inCell()) {
        if (!door) { door = S.mouth(0.85, 0); const out = S.mouth(1.4, 0); o.go([[out.x, out.z], [door.x, door.z]], 1.7, door.yaw); }
        return t > 16 || o.at();
      }
      door = null;
      if ((re -= dt) <= 0) {
        re = 0.4;
        if (Math.abs(p.y - o.pos.y) > 1.2 || CBZ.wallBetween && CBZ.wallBetween(o.pos.x, o.pos.z, p.x, p.z, o.pos.y + 0.9)) { o.path.length = 0; lost += 0.4; }
        else if (d >= 1.9) { lost = 0; const k = 1.5 / Math.max(d, 1.5); o.go([[p.x + (o.pos.x - p.x) * k, p.z + (o.pos.z - p.z) * k]], d > 7 ? 2.6 : 1.7); } else lost = 0;
      }
      return t > 16 || lost > 3 || d < 1.9 && !lost;
    };
    if (lost || trouble() || o.gone || Math.hypot(player.pos.x - o.pos.x, player.pos.z - o.pos.z) > (door ? 4.6 : 3)) return -1;
    o.path.length = 0; o.face(player); o.say(line, 3.4);
    const at = function () { return { x: o.pos.x, y: (o.pos.y || 0) + 1.35, z: o.pos.z }; }, a = S.ask([{ verb: yes, at: at, near: 5 }, { verb: no, at: at, near: 5 }]);
    yield [function () { o.face(player); return a() || o.gone || trouble(); }, 13]; S.unask();
    if (a.pick < 0 && (o.gone || trouble())) return -1;
    return a.pick === 0 ? 1 : 0;
  }
  const mark = function () { const p = player.pos; return { x: p.x, y: p.y, z: p.z, yaw: CBZ.playerChar.group.rotation.y }; };
  function back(from) { S.put(from.x, from.z, from.yaw, from.y); }

  /* ==========================================================
     3. THE VISIT
     ========================================================== */
  const BX = 76, GZ = 110, OFF = 0.70;
  let calls = [];                                                  // phones that are off the hook: { m, A, rest }
  function handset(f) { const V = CBZ.prisonVisitPhones; return V && V.sets[f > 0 ? 1 : 0] || null; }
  function lift(A, f) { const m = handset(f); if (m) { calls.push({ m: m, A: A }); A.ch.sitPose = "custPhone"; S.sfx("click", { x: BX, z: GZ }, { ref: 3, volume: 0.6 }); } }
  function hang() { for (const c of calls) { c.m.g.position.copy(c.m.at); c.m.g.quaternion.identity(); c.m.cord.visible = false; if (CBZ.human && CBZ.human.phoneHold) CBZ.human.phoneHold.release(c.A.ch, "r"); if (c.A.ch.sitPose === "custPhone") c.A.ch.sitPose = "custTable"; } if (calls.length) S.sfx("click", { x: BX, z: GZ }, { ref: 3, volume: 0.8 }); calls = []; }
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _e = new THREE.Vector3(), _z = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4();
  // the earpiece is at his ear and the rest of it runs down through his fist, its cord back to the cradle
  CBZ.onUpdate(41.62, function (dt) {
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i], ch = c.A.ch; if (!ch || !ch.neck || !CBZ.charGripAt || !CBZ.charGripAt(ch, "r", _p)) continue;
      const lobe = c.lobe || (c.lobe = CBZ.charHeadLandmarks ? CBZ.charHeadLandmarks(ch).lobe : [0.27, 0.30, -0.02]), side = ch.parts.ra.position.x >= 0 ? 1 : -1, G = c.m.g;
      ch.neck.updateWorldMatrix(true, false);
      _e.set(Math.abs(lobe[0]) * side, lobe[1], lobe[2]); ch.neck.localToWorld(_e); _z.set(0, lobe[1], lobe[2]); ch.neck.localToWorld(_z).sub(_e).normalize();   // (_z: in toward the head)
      _d.copy(_e).sub(_p); _d.addScaledVector(_z, -_d.dot(_z)).normalize();                                                                                      // (_d: up the handset, palm to ear)
      _x.crossVectors(_d, _z); _m.makeBasis(_x, _d, _z); _q.setFromRotationMatrix(_m); _e.addScaledVector(_d, -0.080).addScaledVector(_z, -0.034);
      c.k = Math.min(1, (c.k || 0) + dt / 0.55); const u = c.k * c.k * (3 - 2 * c.k);
      G.position.lerpVectors(c.m.at, u < 1 ? _p.lerp(_e, u) : _e, Math.min(1, u * 1.25)); G.quaternion.identity().slerp(_q, u);
      const w = c.m.cord; w.visible = true; _e.set(0, -0.105, 0).applyQuaternion(G.quaternion).add(G.position); _p.copy(_e).sub(c.m.at); const L = Math.max(0.02, _p.length());
      w.position.copy(c.m.at).addScaledVector(_p, 0.5); w.quaternion.setFromUnitVectors(_up, _p.multiplyScalar(1 / L)); w.scale.set(1, L, 1);
    }
  });
  function greeting(rec) {
    if (rec.turned) { rec.turned = false; return "I came yesterday. They said you were in the hole."; }
    if (rec.missed) { rec.missed = false; return "Two hours I sat here yesterday."; }
    if (rec.visits > 1) return M.promised && rec.seg > (rec.segThen || 0) ? "You said you'd stay out of trouble. You looked right at me." : ["You're eating. Good.", "Traffic was murder. Hi.", "Sit up. Let me see your face."][rec.visits % 3];
    if (M.last === "out") return "The radio said you got over the wall. And here we are again.";
    if (M.last === "parole") return "You were home eleven days.";
    if (M.last === "shipped") return "They moved you and nobody called me. I had to find out where.";
    if (M.last === "dead") return "Somebody told me you were dead. For a whole night.";
    return "Two hours on that road. Don't tell me you're fine.";
  }
  function* visit(gd) {
    const me = S.me, rec = S.rec, from = mark(), o = S.adopt(gd); if (!o) return;
    const r = yield* fetch(o, "You've got a visitor. Coming?", "Go with him", '"Not today."');
    if (r < 0) return;                                              // (he never got to you: he tries again)
    rec.visitAt = S.next(14, S.hours() + 2);
    if (r === 0) { rec.missed = true; o.say("I'll tell her."); yield 1.2; return; }
    S.setCustody(true); S.fade(1, 0.5); yield S.black; S.drop(o);
    M.n++; rec.visits++; const kept = M.promised && rec.visits > 1 && rec.seg <= (rec.segThen || 0), broke = M.promised && rec.visits > 1 && !kept;
    if (kept) M.trust += 1; if (broke) M.trust -= 1;
    const her = S.cast("v:dana", { name: "Dana", look: DANA.look, wear: WEAR[M.n % WEAR.length] });
    her.sit({ x: BX, y: 0, z: GZ - OFF, face: 0, kind: "stool", cushion: 0.46, floorBelow: 0 }, true); her.ch.sitPose = "custTable"; her.ch._custAt = { x: BX, y: 0.765, z: GZ - 0.46, fx: 0, fz: 1 }; her.look = player; her.ch._custGlass = null; her.ch._custHead = 0;
    let watch = null; for (const v of CBZ.guards || []) if (v && v.post === "visitation") { watch = S.adopt(v); break; }
    if (!watch) watch = S.cast("o:visit", { name: "Officer Marsh" }); watch.place(BX + 5, GZ + 3.6, -PI / 2, 0); watch.y = 0;
    me.take(); S.put(BX + 2.6, GZ + 6.4, Math.atan2(-2.6, -5.4), 0); S.onEnd(hang); S.fade(0, 0.7);
    let leg = 0, still = 0, tread = 0;
    // up and down behind the stools; you hear him come before you see him
    const pace = function (dt) { if (watch.gone) return; if (watch.gs > 0.3 && (tread -= dt * watch.gs) <= 0) { tread = 0.74; S.sfx("step", watch.pos, { ref: 3.2, volume: 0.9 }); } if (watch.at()) { if ((still += dt) > 2.4) { still = 0; leg ^= 1; watch.go([[BX + (leg ? -5.4 : 5.4), GZ + 3.4]], 1.05); } } };
    const near = function () { return !watch.gone && Math.abs(watch.pos.x - BX) < 2.5 && Math.abs(watch.pos.z - GZ) < 5; };
    const W = function (s) { return [function (dt) { pace(dt); return false; }, s]; };
    watch.say("Third window. Keep it short."); me.free();
    const sit = S.ask({ verb: "Sit down", at: { x: BX, y: 0.65, z: GZ + OFF }, near: 1.9 }); yield [function (dt) { pace(dt); return sit(); }, 26]; S.unask();
    me.take().go([[BX + 0.75, GZ + OFF + 0.15]], 1.2); yield [me.at, 8];
    me.sit({ x: BX, y: 0, z: GZ + OFF, face: PI, kind: "stool", cushion: 0.46, floorBelow: 0, entry: { x: BX + 0.5, z: GZ + OFF + 0.1 }, exit: { x: BX + 0.62, z: GZ + OFF + 0.2 } });
    me.ch.sitPose = "custTable"; me.ch._custAt = { x: BX, y: 0.765, z: GZ + 0.46, fx: 0, fz: -1 }; me.ch._custGlass = null; me.ch._custHead = 0;
    yield [function (dt) { pace(dt); return !me.busy(); }, 5]; S.eye(true);
    lift(her, -1); const V = CBZ.prisonVisitPhones, pick = S.ask({ verb: "Pick up the phone", at: V ? V.sets[1].at : { x: BX + 0.5, y: 0.9, z: GZ + 0.3 } });
    yield [function (dt) { pace(dt); return pick(); }, 9]; S.unask(); lift(me, 1); yield W(0.9);
    her.say(greeting(rec), 3.6); yield W(3.2);
    if (kept) { her.say("You kept your word. I noticed.", 2.6); yield W(2.4); }
    // ---- what you came to say
    const at = { x: BX, y: 1.30, z: GZ + 0.1 }, asked = {}; let over = false;
    for (let i = 0; i < 3 && !over; i++) {
      const L = [];
      if (!asked.money) L.push(["money", '"Can you put something on my books?"']);
      if (!rec.letter && !asked.board) L.push(["board", '"Would you write to the Board?"']);
      if (!rec.bring && !asked.bring) L.push(["bring", '"I need something brought in."']);
      if (!asked.you) L.push(["you", '"I just wanted to see you."']);
      if (!L.length) break;
      const q = S.ask(L.map(function (x) { return { verb: x[1], at: at }; }));
      yield [function (dt) { pace(dt); return q(); }, 15]; S.unask(); if (q.pick < 0) break;
      const what = L[q.pick][0]; asked[what] = 1; yield W(0.5);
      if (what === "money") {
        if (M.asked && rec.money) { her.say("I did, yesterday. I'm not the bank.", 3); M.trust -= 0.5; }
        else { rec.money = true; M.asked++; her.say(M.trust < 0 ? "Twenty minutes, and it's money. Fine." : "Forty. That's what there is till Friday.", 3.2); rec.mail.push("money"); }
      } else if (what === "board") {
        if (rec.seg > 0 && S.hours() - (rec.segLast || 0) < 20) her.say("Not while you're in and out of that hole. Give me one clean day.", 3.8);
        else if (M.trust < -1) her.say("And say what? That you'd never lie to them?", 3.2);
        else { rec.letter = true; her.say("I'll write it tonight. I'm telling the truth in it, so think about that.", 4); rec.mail.push("sent"); }
      } else if (what === "bring") {
        const heard = near(); her.look = watch; yield W(0.4);
        if (heard) {
          watch.path.length = 0; watch.face(player); watch.look = player; watch.say("I heard that. Phones down.", 3); over = true; rec.bring = "heard"; rec.noVisit = true; M.trust -= 1;
          rec.writeups.push({ t: S.hours(), line: "Asking a visitor to bring something in", kind: "contraband", verdict: "restricted", hours: 0, plea: "" });
          yield W(1.2); her.say("Are you out of your mind?", 2.4);
        } else if (M.trust < 1) { M.trust -= 0.5; rec.bring = "no"; her.say("Don't you ever ask me that on this phone.", 3); }
        else { rec.bring = "yes"; rec.dropAt = S.next(4.5, S.hours()); her.say("There's a boy with a good arm. West side of the yard, first thing. Once. I'm only doing this once.", 5); yield W(1.6); }
        her.look = player;
      } else { M.trust += 0.6; her.say(["I know. Me too.", "You never used to say things like that.", "Shut up. You'll make me cry in front of him."][M.n % 3], 3); }
      yield W(3.4);
    }
    // ---- a promise, once, and the glass
    if (!over && rec.visits === 1) {
      her.say("Look at me. Stay out of trouble till I come back.", 3.2); yield W(2.6);
      const q = S.ask([{ verb: '"I promise."', at: at }, { verb: '"I can\'t promise that."', at: at }]); yield [function (dt) { pace(dt); return q(); }, 12]; S.unask();
      M.promised = q.pick === 0; rec.segThen = rec.seg; her.say(q.pick === 0 ? "Okay. Okay." : q.pick === 1 ? "At least that's honest." : "Right.", 2.4); if (q.pick === 1) M.trust += 0.3; yield W(2);
    }
    if (!over) {
      watch.say("Time."); her.ch._custGlass = { x: BX, y: 1.18, z: GZ - 0.03, nx: 0, nz: -1 }; yield W(0.8);
      const h = S.ask({ verb: "Put your hand on the glass", at: { x: BX, y: 1.18, z: GZ + 0.05 } }); yield [function (dt) { pace(dt); return h(); }, 6]; S.unask();
      if (h.pick >= 0) { me.ch._custGlass = { x: BX, y: 1.18, z: GZ + 0.03, nx: 0, nz: 1 }; M.trust += 0.3; yield W(2.6); her.say(S.hours() > S.rec.board - 30 ? S.weekday(S.rec.board) + ". I'll be outside, if they let you." : "Tomorrow, if the car starts.", 3); yield W(2.4); me.ch._custGlass = null; }
      her.ch._custGlass = null;
    }
    save(); hang(); yield W(0.9); S.fade(1, 0.6); yield S.black; S.eye(false); me.rise(true); S.drop(her); back(from); S.fade(0, 0.7); yield 0.2;
  }

  /* ==========================================================
     4. THE BOARD
     ========================================================== */
  const upheld = function (w) { return w.verdict === "seg" || w.verdict === "restricted"; };
  /* WHAT THEY MAKE OF HIM: a number out of the file and what he said to it.
     says = { own, blame, lie, home, did }, counts and flags out of the room. */
  function weigh(rec, says) {
    let k = 3;                                                          // (a man with nothing written down)
    for (const w of rec.writeups) {
      const old = Math.max(0, S.hours() - w.t) / 24, fresh = Math.max(0.45, 1 - old * 0.22);     // (a long time ago is worth something)
      k -= (w.verdict === "warned" ? 0.4 : w.verdict === "restricted" ? 1.0 : w.verdict === "seg" ? 1.9 : 0) * fresh * (w.kind === "assault" || w.kind === "escape" ? 1.6 : 1);
      if (w.W && w.W.dead && upheld(w)) k -= 12;
    }
    k -= Math.min(2, rec.absent || 0) * 0.6;
    if (rec.letter) k += 1.4; if (rec.denied) k += Math.min(2, rec.denied); if (says.own) k += Math.min(2, says.own * 1.2); if (says.blame) k -= says.blame * 0.6;
    if (says.lie) k -= says.lie * 1.6; if (says.home) k += 1; if (says.did) k += says.did;
    return k;
  }
  // called, and not there: a day later, and it is in the file
  function missed(rec) { rec.absent = (rec.absent || 0) + 1; rec.board += 24; rec.mail.push("absent"); }
  // three people. The captain only cares what you were like to hold
  function votes(rec, says, lv) {
    const k = weigh(rec, says), need = 3.2 + lv * 0.7, seg = rec.writeups.filter(function (w) { return w.verdict === "seg"; }).length;
    return [seg === 0 || seg === 1 && rec.writeups[rec.writeups.length - 1].verdict !== "seg" && k > 1.5, k >= need, k >= need + 1.2];
  }
  const PANEL = [
    { id: "o:captain", o: { name: "Captain Doyle", wear: false, look: { legs: 0x1b2230, torso: 0xe6e8e4, collar: 0xe6e8e4, arms: 0xe6e8e4, skin: 0xc68d68, hair: 0x9b9b95, shoes: 0x111419 } } },
    { id: "v:hollis", o: { name: "Mrs. Hollis", wear: "blouse", look: { build: "f", hair: 0xb9b4aa, skin: 0xe0b592, legs: 0x2b2f38, torso: 0x4d5a6a, collar: 0xe8e6de, arms: 0x4d5a6a, shoes: 0x1c1e22 } } },
    { id: "v:abel", o: { name: "Mr. Abel", wear: "suit", look: { hair: 0x1d1a18, skin: 0x7a4f35, legs: 0x23262e, torso: 0x23262e, collar: 0xe8e6de, arms: 0x23262e, shoes: 0x111419 } } },
  ];
  function* board(gd) {
    const me = S.me, rec = S.rec, from = mark(), I = intake(), R = I.R, H = R.hearing, T = R.desk, stool = R.stool, lv = CBZ.prisonTier && CBZ.prisonTier.level ? CBZ.prisonTier.level() : 0;
    let o = S.adopt(gd); if (!o) return;
    const r = yield* fetch(o, "The Board's ready for you. Tuck your shirt in.", "Go with him", '"I\'m not going."');
    if (r < 0) return;
    if (r === 0) { missed(rec); o.say("I'll tell them that."); yield 1.4; return; }
    S.setCustody(true); S.fade(1, 0.5); yield S.black;
    const P = PANEL.map(function (p, i) {
      const A = S.cast(p.id, p.o), c = R.chairs[i]; A.sit({ x: c.x, y: 0, z: c.z, face: 0, kind: "chair", cushion: c.cushion, floorBelow: 0 }, true);
      A.ch.sitPose = "custTable"; A.ch._custAt = { x: c.x, y: T.top, z: T.z - T.d / 2 + 0.06, fx: 0, fz: 1 }; A.ch._custLook = i === 1; return A;
    }), cap = P[0], ch = P[1], ab = P[2];
    S.folder(true); S.prop(I.doors.hearing); me.take(); S.put(H.dx, H.z1 + 2.0, PI, 0); o.place(H.dx + 0.9, H.z1 + 3.4, PI, 0); o.y = 0; S.fade(0, 0.7);
    o.say("Go on in."); me.free();
    const sit = S.ask({ verb: "Sit down", at: { x: stool.x, y: 0.6, z: stool.z }, near: 1.9 });
    yield [function () { S.shadow(o, 1.7, 0.7); const inside = player.pos.z < H.z1 - 0.5; for (const A of P) A.look = inside ? player : null; return sit(); }, 24]; S.unask();
    me.take().go([[stool.x - 0.8, stool.z + 0.1], [stool.x - 0.55, stool.z - 0.6]], 1.1); yield [me.at, 8];
    me.sit({ x: stool.x, y: 0, z: stool.z, face: PI, kind: "stool", cushion: stool.cushion, floorBelow: 0, entry: { x: stool.x, z: stool.z - 0.55 }, exit: { x: stool.x, z: stool.z - 0.55 } }); me.ch.sitPose = "custLap"; me.ch._custHead = 0;
    yield [function () { return !me.busy(); }, 5]; S.eye(true); S.prop(I.doors.hearing, false); o.go([[H.x1 - 1.1, H.z1 - 1.4]], 1.3, -PI * 0.7);
    const at = { x: stool.x, y: 1.28, z: stool.z - 0.75 }, says = { own: 0, blame: 0, lie: 0, home: 0, did: 0 };
    const put = function* (who, line, secs, opts) {
      for (const A of P) A.look = A === who ? player : who; who.ch._custLook = true; who.say(line, secs + 0.8); yield secs;
      const q = S.ask(opts.map(function (x) { return { verb: x, at: at }; })); for (const A of P) A.look = player; yield [q, 24]; S.unask(); yield 0.4; return q.pick;
    };
    // ---- what is in the file
    const days = Math.max(1, Math.round((S.hours() - S.at(rec.day0, 6)) / 24)), held = rec.writeups.filter(upheld);
    ch.ch._custLook = false; ch.say(rec.absent ? "You were called once and didn't come." : rec.denied ? "You've sat there before." : days < 2 ? "You haven't been with us long." : "You've been here " + S.num(Math.min(24, days)) + " days.", 3); yield 2.8;
    if (!held.length) { ab.ch._custLook = false; ab.say(rec.writeups.length ? "One warning. Nothing that stuck." : "There's nothing written on this page.", 3); yield 2.8; }
    // the worst of it, and the latest of it: two at the most
    const ask = held.slice().sort(function (a, b) { return (b.hours || 0) - (a.hours || 0) || b.t - a.t; }).slice(0, 2);
    for (const w of ask) {
      const pick = yield* put(w === ask[0] ? ab : cap, S.weekday(w.t) + ". " + w.line + (w.hours ? ". " + S.num(w.hours).charAt(0).toUpperCase() + S.num(w.hours).slice(1) + " hours in segregation" : "") + ". Why?", 3.2, ['"I did it. It was stupid."', '"He started it."', '"That isn\'t how it happened."']);
      if (pick === 0) { says.own++; ab.ch.sitPose = "custWrite"; yield 1.4; ab.ch.sitPose = "custTable"; }
      else if (pick === 1) { const him = w.W && w.W.starter === "him"; if (him) { says.own += 0.6; cap.say("He did, as it happens.", 2.4); } else { says.blame++; says.lie += w.W && w.W.starter === "me" ? 1 : 0.4; cap.say("That's not what the report says.", 2.6); } yield 2.4; }
      else if (pick === 2) { says.blame++; if (w.plea === "own") { says.lie++; ch.say("You told the captain you did it.", 2.8); yield 2.6; } }
      else says.blame += 0.5;
    }
    // ---- what got him here, and where he would go
    const did = yield* put(ch, "And the thing that brought you here. Did you do it?", 3.0, ['"Yes. I think about it most nights."', '"I was in the wrong car."', '"You\'ve got the file."']);
    says.did = did === 0 ? 1 : did === 1 ? -0.3 : -0.8; ch.ch.sitPose = "custWrite"; yield 1.2; ch.ch.sitPose = "custTable";
    const where = yield* put(ab, "If that gate opens tomorrow, where do you go?", 2.8, ['"My sister\'s. She has a room."', '"Work. A friend has work for me."', '"Anywhere that isn\'t here."']);
    if (where === 0) { if (rec.letter) { says.home = 1; ab.say("She wrote us. Two pages.", 2.6); } else if (rec.visits > 0) { says.home = 0.5; ab.say("She's been to see you. She hasn't written.", 3); } else { says.lie++; ab.say("Nobody has been to see you.", 2.8); } }
    else if (where === 1) ab.say("What friend?", 2); else if (where === 2) { says.home = 0.3; ab.say("That's honest.", 2.2); } yield 2.8;
    // ---- one at a time
    const V = votes(rec, says, lv), yes = V.filter(Boolean).length >= 2;
    for (const A of P) { A.look = null; A.ch._custLook = false; } yield 1.2;
    const vote = function* (A, v) { A.ch.sitPose = "custWrite"; yield 1.1; A.ch.sitPose = "custTable"; A.ch._custLook = true; A.look = player; A.say(v ? "Yes." : "No.", 2); yield 1.5; };
    yield* vote(cap, V[0]); yield* vote(ab, V[2]); yield* vote(ch, V[1]);
    S.sfx("metal_hit", T, { ref: 3, volume: 0.35 });
    if (!yes) {
      rec.denied++; rec.board = S.at(Math.floor(S.hours() / 24) + 1, 10); ch.say((V[1] ? "I'd have opened the gate. It takes two. " + S.weekday(rec.board) + "." : "Not this time. " + S.weekday(rec.board) + ", and bring us a better page."), 4); yield 3.4;
      S.fade(1, 0.6); yield S.black; S.eye(false); me.rise(true); S.folder(false); back(from); S.fade(0, 0.7); yield 0.2; return;
    }
    ch.say(rec.denied ? "You brought us a better page. Go home." : "Then it's done. Get your things.", 3.4); yield 3.0;
    // ---- out
    rec.paroled = true; S.skipping(function () { if (CBZ.winGame) CBZ.winGame("parole"); });
    S.fade(1, 0.7); yield S.black; S.eye(false); me.rise(true); S.folder(false); S.drop(o); for (const A of P) S.drop(A); S.prop(I.doors.hearing, false);
    yield* S.released(rec.visits > 0 && M.trust > -1 && !rec.noVisit ? { id: "dana", name: "Dana", look: DANA.look, wear: WEAR[M.n % WEAR.length], hello: rec.letter ? "Two pages! I wrote them two pages!" : "Over here. Come on, before they change their minds." } : null);
  }

  /* ==========================================================
     5. THE CALENDAR: twice a second, what is due
     ========================================================== */
  let acc = 0, cool = 0, wasState = "", fresh = false;
  CBZ.onUpdate(31.31, function (dt) {
    if ((acc += dt) < 0.5) return; const step = acc; acc = 0; cool = Math.max(0, cool - step);
    if (!S.plain() || !S.rec || !S.rec.mail) return;
    const rec = S.rec, now = S.hours();
    deliver();
    // a write-up that stuck moves the date, once each
    let n = 0; for (const w of rec.writeups) if (w.verdict === "seg") n++;
    if (n > (rec.pushed || 0)) { rec.pushed = n; rec.segLast = now; if (rec.board - now < 60) { rec.board += 24; if (rec.mail.indexOf("date") < 0) rec.mail.push("moved"); } }
    // what she had left for him
    if (rec.dropAt && now >= rec.dropAt) { rec.dropAt = 0; if (CBZ.prisonDropOne) { const it = CBZ.prisonDropOne(M.trust >= 2 ? "Hacksaw Blade" : "Handcuff Key", -24, 0.3, 30, { speed: 0, up: 0 }); if (it && it.data) it.data.life = Infinity; } }
    // nobody is sent for on the heels of something else, and not in the hours he is being booked in
    if (S.busy()) { cool = Math.max(cool, 25); if (S.now() === "arrival") fresh = true; return; }
    if (fresh) { fresh = false; if (rec.visitAt < now + 1.5) rec.visitAt = S.next(14, now + 1.5); }
    if (!rec.noVisit && now >= rec.visitAt) {
      if (S.held()) { rec.turned = true; rec.visitAt += 24; rec.mail.push("turned"); return; }
      if (now > rec.visitAt + 3) { rec.visitAt = S.next(14, now); rec.missed = true; return; }
    }
    if (now >= rec.board && (S.held() || now > rec.board + 3)) { if (S.held()) { rec.board += 24; rec.mail.push("moved"); } else missed(rec); return; }
    const due = now >= rec.board ? board : !rec.noVisit && now >= rec.visitAt ? visit : null;
    if (!due || cool > 0 || !able() || !intake()) return;
    const m = S.inCell() ? S.mouth(1.4, 0) : player.pos, gd = S.officer(m.x, m.z, 28, true); if (!gd) return;
    cool = 12; S.play(due === board ? "board" : "visit", due(gd), { custody: false });
  });
  // how it ended, for the next time she sees you
  CBZ.onAlways(43.1, function () {
    const st = g.state; if (st === wasState) return; const was = wasState; wasState = st;
    if (was !== "playing" || g.mode !== "escape" || !S.rec || g._cityArrestRun || CBZ.jailHost && CBZ.jailHost.on || g.role === "cop") return;
    if (st === "won") { M.last = S.rec.paroled ? "parole" : "out"; M.promised = false; save(); }
    else if (st === "lost") { M.last = g._tierArrive ? "shipped" : "dead"; save(); }
  });
  S.resets.push(function () {
    const rec = S.rec, now = S.hours(), lv = CBZ.prisonTier && CBZ.prisonTier.level ? CBZ.prisonTier.level() : 0;
    here = null; if (env) env.visible = false; M = load(); hang();
    rec.day0 = Math.floor(now / 24); rec.board = S.at(rec.day0 + 2 + Math.min(2, lv), 10); rec.visitAt = S.next(14, now + 1.2);
    rec.mail = ["date"]; rec.pushed = rec.writeups.filter(function (w) { return w.verdict === "seg"; }).length; rec.noVisit = false; rec.dropAt = 0; rec.bring = "";
  });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { env = page = here = null; calls = []; });
})();
