/* ============================================================
   systems/shieldhand.js   CBZ.shieldHand: YOU and a riot shield (entities/riotshield.js, shieldarm.js).

   It has a cell on the bar and its own place beside the gun: a pistol, a stun gun, a baton or a knife stays in the
   right hand with it. A long gun wants both hands, so the shield goes on your back until that is away.

     the cell            on your arm / on your back; held down: set down before you
     FIRE                no gun out: the bash (systems/melee.js). A pistol out: it shoots, and shoves a man who stands
                         against the shield
     V, R3, the button   the bash with a pistol out
     aim, guard          up before you
     E on one            taken: out of a rack, off the ground, from a fallen officer

   Owned as a thing in the pocket ("Riot Shield", "Ballistic Shield"); its wear stays on the thing itself.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, RS = CBZ && CBZ.riotShield;
  if (!RS || !RS.take || !CBZ.player) return;
  const NAME = { clear: "Riot Shield", ballistic: "Ballistic Shield" }, KIND = { "Riot Shield": "clear", "Ballistic Shield": "ballistic" }, ORDER = ["clear", "ballistic"];
  const V3 = THREE.Vector3, QT = THREE.Quaternion, cl = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, sm = (k) => k * k * (3 - 2 * k);
  const P = CBZ.player, G = CBZ.game;
  const HAVE = { clear: null, ballistic: null };                // the thing itself, once it has been out
  let cur = null, out = false, seen = null;                       // which one is on him; wanted on the arm; last body

  // where they are counted: the prison's pockets, the city's, nowhere else
  function bag() { const m = G && G.mode; if (m === "escape") return G.inventory || null; if (m === "city" || (CBZ.economyMode && CBZ.economyMode(m))) return G.cityInv || (G.cityInv = {}); return null; }
  const owns = (B, k) => ((B && B[NAME[k]]) | 0) > 0;
  const dirty = () => { if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) { /* no bar here */ } } };
  function gunOut() { if (!(CBZ.fpsArmed && CBZ.fpsArmed())) return null; return (CBZ.weaponById && CBZ.weaponById(CBZ.currentWeaponId)) || {}; }
  const long = (w) => !!w && !w.melee && !!CBZ.holds && CBZ.holds.classOf(w) === "long";
  const away = () => !!(P.driving || P._aircraft || P._seat || P._gunner || P.inTurret);
  function busy(ch) {
    if (long(gunOut()) || P._swim || P.prone || P._climb || P._chute || P._wingsuit || ch.verbHold) return true;
    if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return true; if (CBZ.grapple && CBZ.grapple.holding && CBZ.grapple.holding()) return true;
    if (CBZ.carry && CBZ.carry.of(ch, "l")) return true; const h = CBZ.heldItem && CBZ.heldItem.current(); return !!h && h !== "phone" && h !== "grenade";
  }
  function wear(ch, k, sling) { cur = k; const o = HAVE[k] || (HAVE[k] = RS.model(k, { word: "" })); return RS.take(ch, o, { sling }); }

  let at = null, atT = 0;
  function tick(dt) {
    const ch = CBZ.playerChar; if (!ch || !ch.body) return; const B = bag();
    if (seen !== ch) { if (seen && seen._rsh) RS.clear(seen); seen = ch; }
    let H = RS.of(ch);
    if (!B) { prompt(null); if (!H) return; at = null; }
    else {
      // it is off him and nobody here took it: broken, torn away, let go of
      if (cur && !H && HAVE[cur]) { const o = HAVE[cur]; if (o.parent !== ch.body) { HAVE[cur] = null; if (owns(B, cur)) { B[NAME[cur]]--; dirty(); } cur = null; out = false; if (!P.dead && CBZ.shake) CBZ.shake(0.1); } }
      if (cur && !owns(B, cur)) { if (H) { RS.clear(ch); H = null; } HAVE[cur] = null; cur = null; out = false; }      // (sold, taken from him, a new life)
      if (!P.dead && !H) for (const k of ORDER) if (owns(B, k)) { H = wear(ch, k, true); break; }
      if (H && !cur) { cur = H.S.kind; HAVE[cur] = H.obj; }
      find(ch, B, dt);
    }
    if (!H) return; RS.hide(ch, away());
    const on = B ? out && !busy(ch) && !away() : !long(gunOut()); if (H.slung === on && H.lay < 0) RS.sling(ch, !on);
    RS.guard(ch, on && CBZ.fpsAimHeld && CBZ.fpsAimHeld());
    button(on && !!gunOut());
  }

  // ---- taken up from the rack, the ground, a man who has no more use for it -----------------
  function find(ch, B, dt) {
    atT -= dt; if (atT <= 0) { atT = 0.12; at = P.dead || away() || P._swim || (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) || CBZ.cityMenuOpen ? null : RS.nearest(P.pos.x, P.pos.y || 0, P.pos.z, 1.7); }
    prompt(at);
  }
  function prompt(n) { if (n && CBZ.prisonPrompt) CBZ.prisonPrompt("riot-shield", "@riotShieldTake", "Take", { at: { x: n.at.x, y: n.at.y + 0.25, z: n.at.z }, d2: (n.at.x - P.pos.x) ** 2 + (n.at.z - P.pos.z) ** 2 + 0.3, key: "E", bind: true, city: true }); }
  CBZ.riotShieldTake = function () {
    const ch = CBZ.playerChar, B = bag(), n = RS.nearest(P.pos.x, P.pos.y || 0, P.pos.z, 1.9); if (!B || !n || !ch) return false; const { obj, rack, i, at: q } = n;
    const got = () => {
      const o = rack ? rack.take(i) : obj; if (!o || !o.parent) return; const S = RS.rec(o), k = S.kind, H = RS.of(ch);
      if (H) { if (H.S.kind === k) { HAVE[k] = null; cur = null; B[NAME[k]] = Math.max(0, (B[NAME[k]] | 0) - 1); RS.drop(ch); } else RS.clear(ch); }      // (one of a kind: he leaves the old one)
      HAVE[k] = o; cur = k; B[NAME[k]] = (B[NAME[k]] | 0) + 1; out = true; if (long(gunOut())) stow(); RS.take(ch, o, {}); if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.7 }); dirty();
    };
    at = null; atT = 0.6; if (CBZ.verbs && CBZ.verbs.pickup && CBZ.verbs.pickup(P, { x: q.x, y: q.y, z: q.z, kind: "box" }, { hand: "l", pose: "grip", copy: false, onTaken: got })) return true; got(); return true;
  };
  function stow() { if (G.mode === "escape") { if (CBZ.playerHolster) CBZ.playerHolster(true); } else if (CBZ.cityHolster) CBZ.cityHolster(true); }

  // ---- its cell (systems/inventory.js) ---------------------------------------------------------
  let hold = null;
  const API = CBZ.shieldHand = {
    cells() { const B = bag(), L = []; if (B) for (const k of ORDER) if (owns(B, k)) { const H = RS.of(P); L.push({ name: NAME[k], active: cur === k && !!H && !H.slung }); } return L; },
    select(name) {
      const k = KIND[name], ch = CBZ.playerChar, B = bag(); if (!k || !B || !owns(B, k) || P.dead || away()) return false; const H = RS.of(ch);
      if (cur !== k || !H) { if (H) RS.clear(ch); wear(ch, k, true); out = true; } else out = H.slung || !out;
      if (out && long(gunOut())) stow(); if (out && CBZ.heldItem && CBZ.heldItem.current() && CBZ.heldItem.clear) CBZ.heldItem.clear(); return true;
    },
    // the digit or the finger on its cell: let go at once it goes on the arm or on the back, kept on it he sets it down
    press(name) { hold = { name, t: 0 }; return true; },
    release() { const h = hold; hold = null; if (h && !h.done) API.select(h.name); },
    setDown() { return !!RS.held(P) && RS.setDown(P); },
    out: () => !!RS.held(P), state() { const H = RS.of(P); return H ? { kind: H.S.kind, stage: H.S.stage, slung: H.slung, up: H.up > 0.5 } : null; },
    /* a man stands against the sheet: FIRE with a pistol out is the shove (systems/fpsmode.js) */
    close(actor) { const H = RS.held(P); if (!H || !actor) return false; const p = actor.pos || (actor.group && actor.group.position); if (!p) return false; const dx = p.x - P.pos.x, dz = p.z - P.pos.z, y = CBZ.playerChar.group.rotation.y, l = Math.hypot(dx, dz); return l < 1.05 && dx * Math.sin(y) + dz * Math.cos(y) > 0.55 * l && !!CBZ.melee.bash(); },
  };
  addEventListener("keyup", (e) => { if (hold && hold.code && (e.code || e.key) === hold.code) API.release(); });
  addEventListener("blur", () => { hold = null; });
  API.key = (name, code) => { API.press(name); hold.code = code; };
  addEventListener("keydown", (e) => {
    if (e.code !== "KeyV" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !RS.held(P) || !G || G.state !== "playing") return; const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (CBZ.melee.bash()) e.preventDefault();
  });
  // the phone's: there only while both hands are full
  let btn = null, shown = false;
  function button(on) { if (on === shown) return; if (!btn) btn = document.getElementById("tbash"); if (!btn) return; shown = on; btn.classList.toggle("up", on); }

  CBZ.onUpdate(8.6, function (dt) { if (hold && (hold.t += dt) > 0.42 && !hold.done) { hold.done = true; if (!API.setDown()) API.select(hold.name); } tick(dt); });
  if (CBZ.controls && CBZ.controls.declare) CBZ.controls.declare("riotshield", { title: "Riot shield", rows: [["Click", "Bash. With a pistol out: shoot, or shove a man who stands against the shield"], ["V", "Bash with a pistol out"], ["Right mouse", "Shield up"], ["Its number", "On your arm or your back. Hold: set it down"]] });

  /* ---- AND ON THE OTHERS' MACHINES (net/net.js, net/netactors.js). With his state: which one, what it can still take,
     1 up + 2 on his back. As it happens: a blow with it, a hit on it (by whoever saw it land), broken, let go of. */
  let hearing = false;
  const net = () => CBZ.net && CBZ.net.sendEv && CBZ.net.players && CBZ.net.players.size ? CBZ.net : null, r2 = (v) => Math.round(v * 100) / 100;
  const word = (o) => { const N = net(); if (N && !hearing) N.sendEv(Object.assign({ e: "sheet" }, o)); };
  const mine = (H) => !!H && H.ch === CBZ.playerChar, host = () => !!(CBZ.net && CBZ.net.isHost && CBZ.net.isHost());
  // whose it is, for all of them: a player by his number, an officer by his (the host's town)
  const whose = (H) => { const a = H && H.own, N = CBZ.net; if (!a || !N) return null; if (mine(H)) return { o: N.id }; if (a.netKind === "player") return { o: a.netId }; return a.nid != null ? { i: a.nid } : null; };
  CBZ.shieldNet = {
    said() { const H = RS.of(P); return H && !H.S.dead && !H.hid ? [ORDER.indexOf(H.S.kind) + 1, Math.ceil(H.S.hp), (H.up > 0.5 ? 1 : 0) + (H.slung ? 2 : 0)] : null; },
    wear(R) {                                                       // each frame, for a man of another machine's (R.sh = what he said)
      let H = RS.of(R); const s = R.sh; if (!s || R.dead) { if (H && !(H.S.letGo > 0) && !R.dead) RS.clear(R); return; }
      const k = ORDER[s[0] - 1]; if (!k || (H && H.S.dead)) return; if (H && H.S.kind !== k) { RS.clear(R); H = null; }
      if (!H) { H = RS.take(R, k, { word: "", seed: 5 + (R.id | 0) * 7919, hp: s[1], sling: !!(s[2] & 2) }); if (!H) return; }
      if (H.slung !== !!(s[2] & 2)) RS.sling(R, !!(s[2] & 2)); RS.guard(R, !!(s[2] & 1)); if (s[1] < H.S.hp - 0.5) RS.wearTo(H, s[1]);
    },
    hear(m) {
      const who = m.i != null ? (CBZ.netPuppetByNid && CBZ.netPuppetByNid(m.i)) || (CBZ.cityCops || []).find((c) => c.nid === m.i) : m.o === (CBZ.net && CBZ.net.id) ? P : CBZ.netRemoteActor && CBZ.netRemoteActor(m.o == null ? m.id : m.o); if (!who) return; hearing = true;
      try {
        if (m.b && RS.isBlow(m.b)) { if (CBZ.verbs && RS.held(who)) CBZ.verbs.strike(who, null, { kind: m.b, lunge: false }); }
        else if (m.x === 1) RS.shatter(who, {}); else if (m.x === 2) RS.drop(who);
        else if (Number.isFinite(m.s) && Number.isFinite(m.y) && RS.held(who)) RS.hit(RS.held(who), { s: m.s, y: m.y, round: m.r, melee: m.m, force: m.f, pellets: m.n });
      } finally { hearing = false; }
    },
  };
  RS.onHit = (H, h, s, y) => { const w = net() && !hearing && !h.noDamage && whose(H); if (w) word({ o: w.o, i: w.i, s: r2(s), y: r2(y), r: typeof h.round === "string" ? h.round : undefined, m: h.melee, f: h.force != null ? r2(h.force) : undefined, n: h.pellets }); };
  const gone = (H, x) => { const w = net() && whose(H); if (w && (mine(H) || (w.i != null && host()))) word({ o: w.o, i: w.i, x }); };
  RS.onBreak = (H) => gone(H, 1);
  RS.onDrop = (H) => { if (!H.S.dead) gone(H, 2); };
  RS.onBlow = (kind) => word({ b: kind });

  /* ---- BEFORE HIS OWN EYES: the back of it, the bar in his fist, his forearm in the strap, the world through the sheet.
     Where the middle of the sheet is from between his eyes (m: left, up, ahead) and how it is turned (yaw, pitch, roll). */
  const EYE = {
    clear: { up: [0.15, -0.17, 0.46, 0.05, -0.02, 0.02], low: [0.37, -0.60, 0.40, 0.62, 0.05, 0.30], gun: [0.27, -0.22, 0.46, 0.12, -0.02, 0.02], lowgun: [0.33, -0.50, 0.50, 0.40, 0.02, 0.18], cr: [0.06, -0.10, 0.46, 0.0, 0.0, 0.0], ads: [0.355, -0.24, 0.45, 0.16, 0.0, 0.03] },
    ballistic: { up: [0.12, -0.45, 0.46, 0.04, -0.02, 0.01], low: [0.38, -0.72, 0.42, 0.62, 0.05, 0.28], gun: [0.27, -0.44, 0.46, 0.12, -0.02, 0.02], lowgun: [0.33, -0.60, 0.50, 0.40, 0.02, 0.18], cr: [0.02, -0.255, 0.46, 0.0, 0.0, 0.0], ads: [0.33, -0.43, 0.45, 0.14, 0.0, 0.02] },
  };
  const HALF = new QT().setFromAxisAngle(new V3(0, 1, 0), Math.PI), X = new V3(1, 0, 0), _o = [0, 0, 0, 0, 0, 0], _c = new V3(), _sq = new QT(), _f = new V3(), _n = new V3(), _x = new V3(), _z = new V3(), _W = new V3(), _E = new V3(), _S = new V3(), _g = new V3(), _pt = new V3(), _hq = new QT(), _t = new QT(), _vq = new QT(), _m = new THREE.Matrix4(), _vi = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, "YXZ"), L2 = [0, 0];
  let view = null, bob = 0;
  const twins = new WeakMap(), twin = (m) => { let t = twins.get(m); if (!t) { t = m.clone(); t.transparent = true; twins.set(m, t); } return t; };
  function lens(S, vm) {
    if (!view) { const g = new THREE.Group(), add = (ro) => { const m = new THREE.Mesh(); m.renderOrder = ro; m.frustumCulled = false; g.add(m); return m; }; view = { g, parts: add(1000), sheet: add(1001), pane: add(1002), marks: add(1003) }; }
    const v = view; if (v.g.parent !== vm) vm.add(v.g); v.g.visible = true;
    v.parts.geometry = S.parts.geometry; v.parts.material = twin(S.parts.material); v.sheet.geometry = S.sheet.geometry; v.sheet.material = S.K.win ? twin(S.sheet.material) : S.sheet.material; v.sheet.renderOrder = S.K.win ? 1000 : 1001;
    v.pane.visible = !!S.pane && S.pane.visible; if (S.pane) { v.pane.geometry = S.pane.geometry; v.pane.material = S.pane.material; } v.marks.visible = !!S.marks && S.marks.visible; if (S.marks) { v.marks.geometry = S.marks.geometry; v.marks.material = S.marks.material; } return v.g;
  }
  /* systems/fpsmode.js poseFpArms: vm the viewmodel, hand a left hand of its own, arm the left arm, U its units to a metre. -> drawn */
  RS.fp = function (vm, hand, arm, dt, U) {
    const ch = CBZ.playerChar, H = ch && RS.of(ch), F = CBZ.fpHands; if (view) view.g.visible = false; if (hand) hand.visible = false;
    if (!vm || !H || H.back > 0.85 || H.hid || !F || !F.bodyArmLens || !CBZ.carry) return false; const B = CBZ.carry.measure(ch); if (!B) return false;
    const K = H.K, T = EYE[H.S.kind], up = sm(H.up), gun = H.gun, cr = sm(cl(H.cr, 0, 1)), ads = CBZ.fpsAdsK ? CBZ.fpsAdsK() : 0, o = _o;
    for (let i = 0; i < 6; i++) o[i] = lerp(lerp(lerp(T.low[i], T.lowgun[i], gun), lerp(lerp(T.up[i], T.gun[i], gun), T.cr[i], cr * (1 - 0.6 * gun)), Math.max(up, cr * 0.8)), T.ads[i], ads * gun);
    // the walk, the turn, what hit it, the way to and from his back, the blow
    const go = cl(Math.abs(ch._carryV || P.speed || 0) / 1.4, 0, 1.4); bob += dt; const ph = ch.phase || 0; o[0] += Math.sin(ph) * 0.008 * go; o[1] += -Math.abs(Math.sin(ph)) * 0.010 * go + Math.sin(bob * 1.6) * 0.002; o[3] -= cl(H.turn, -4, 4) * 0.02; o[5] += Math.cos(ph) * 0.008 * go;
    o[2] -= cl(H.kick[0], -0.5, 0.5) * 0.30; o[3] += H.kick[1] * 0.8; o[4] += H.kick[2] * 0.8; const off = Math.max(sm(H.back), 1 - sm(H.k), H.lay >= 0 ? sm(cl(H.lay / 0.4, 0, 1)) : 0); o[1] -= 0.75 * off; o[0] += 0.15 * off;
    const b = ch.punchT > 0 ? RS.BLOWS[ch.punchKind] : null;
    if (b) { const p = cl(1 - ch.punchT / (ch.punchDur || 0.6), 0, 1), d = CBZ.meleePoses ? Math.min(CBZ.meleePoses.drive(p), ch.punchLandP >= 0 && p > ch.punchLandP && ch._mLandD != null ? ch._mLandD : 1) : 0, w = RS.step(0, 0.2, p) * (1 - RS.step(0.2, 0.42, p)), i = (j) => b.wind[j] * w + b.out[j] * d, drop = ch.punchKind === "shieldDrop";
      o[0] += i(1) * 0.30; o[1] += drop ? 0.22 * w - 0.34 * d : i(0) * 0.06; o[2] += i(0) * 0.30; o[3] += i(2) * 0.75; o[4] += i(3) * 0.8; o[5] += i(4); }
    _c.set(o[0], o[1], o[2]); _sq.setFromEuler(_e.set(o[4], o[3], o[5]));
    // the fist on the bar, the forearm down the strap
    const hk = F.bodyHandK ? F.bodyHandK() : 1, pose = RS.gripPose(B); F.contactOf(pose, _pt); _g.copy(K.grip).applyQuaternion(_sq).add(_c); _f.copy(RS.FORE).negate().applyQuaternion(_sq); _n.set(0, 0, 1).applyQuaternion(_sq).addScaledVector(_f, -_n.dot(_f)).normalize(); _z.copy(_f).negate(); _x.crossVectors(_n, _z);
    _W.copy(_g).addScaledVector(_x, _pt.x * hk).addScaledVector(_n, -_pt.y * hk).addScaledVector(_z, -_pt.z * hk); F.bodyArmLens(1, undefined, -1, L2); _E.copy(_W).addScaledVector(_f, -L2[1]); _hq.setFromRotationMatrix(_m.makeBasis(_x, _n, _z));
    // with his chest, and a little with his eyes
    CBZ.camera.getWorldDirection(_S); const pitch = Math.asin(cl(_S.y, -1, 1)); _t.setFromAxisAngle(X, cl(-pitch * 0.45, -0.5, 0.5)).multiply(HALF); vm.updateMatrix(); _vi.copy(vm.matrix).invert(); _vq.copy(vm.quaternion).invert();
    const g = lens(H.S, vm); g.position.copy(_c).applyQuaternion(_t).multiplyScalar(U).applyMatrix4(_vi); g.quaternion.copy(_vq).multiply(_t).multiply(_sq); g.scale.setScalar(U);
    F.setPose(hand, pose); F.wearBody(hand); hand.visible = arm.visible = true; hand.position.copy(_W).applyQuaternion(_t).multiplyScalar(U).applyMatrix4(_vi); hand.quaternion.copy(_vq).multiply(_t).multiply(_hq);
    _E.applyQuaternion(_t).multiplyScalar(U).applyMatrix4(_vi); const s = F.bodyShoulder && F.bodyShoulder(-1); _S.set(s ? s[0] : -0.2, s ? s[1] : -0.27, s ? s[2] : 0.09).multiplyScalar(U).applyMatrix4(_vi); F.poseArm(arm, hand.position, _E, _S, hand.quaternion, U); return true;
  };
})();
