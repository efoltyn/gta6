/* ============================================================
   city/president_office.js — THE PRESIDENT'S OFFICE IS THE GAME.

   OWNER: "Look at the room they spawn in and make the assets and things in
   that room more meaningful." / "I hate a popup that says 'the wall' and
   then a 'read wall' button to press. Stop breaking the fourth wall."

   So the presidency is run from one room, and everything in that room is a
   way the country reaches you. There is no menu, no mission list and no
   strip of numbers on the screen. What replaced them:

   YOU START AT YOUR DESK. When you are sworn in you are seated in the chair
   behind the desk in the President's Office (upper floor of the West Wing),
   facing the door. interior_programs.js built the room; this file only
   reads its landmarks and adds the working objects on top.

   THE DESK IS REAL (owner, iPad 2026-10-09: "all this stuff on the desk,
   but when you press it you can't interact with it"). What is on it is a
   working thing you can put a finger on (the phone, each folder) or
   dressing that looks right and offers nothing (blotter, pen holder,
   nameplate, the family photographs, the brass lamp). See THE DESK SET.

   THE PHONE RINGS. A real desk set at the right hand: a wedge body, the
   handset in its cradle, keypad, line buttons, a red line lamp, the coiled
   cord. When somebody needs a decision it rings (a synthesized two-tone
   trill), the lamp blinks and the handset rattles in its cradle. Tap it
   (or E) to Answer: the handset comes up to your ear, the cord with it,
   and the caller talks. When it is quiet the same tap is Call: you ring
   whoever has business waiting for you; Dial (the wheel) opens the call
   log and the directory. Callers are
   the people who run the state for you: the General, the Bureau Director,
   the Treasury Secretary, the Police Commissioner, a foreign ambassador,
   the party whip, the Chief of Staff. What they say is read off the world
   at the moment they call (the cell, approval, the treasury, the wall, the
   last attack), and the two answers you get are real orders
   (CBZ.presidency.press) or real consequences. If the order cannot run,
   the caller tells you why in his own words and you only get the answer
   that is actually available. Let it ring 25 seconds and the caller does
   what he does without you; the Chief of Staff tells you about it later.

   THE FOLDERS ARE THE AGENDA. Each folder on the desk is ONE pending
   matter (a bill, an executive order, a pardon, a briefing, the pollster's
   read): a leather folder with the seal and a typed label, fanned at the
   left hand so every one shows. Tap one (or E): it opens on the blotter and
   the camera leans over the page, a heading and a line or two of what it
   does. E signs it (the matter's own word: Sign, Pardon, File), hold E is
   its no (Veto, Send back), the wheel puts it down undecided. Decided, it
   is filed and leaves the desk. If the order cannot run, a yellow note on
   the page says why and signing is not offered. Folders left unsigned at
   the end of the day are their own consequence.

   THE TV. A wall-mounted set on the side wall, in view of the chair, is
   one of the game's sets, on the news (city/television.js owns the set,
   city/newsroom.js the stories). This file writes the presidency's moments
   into it (orders, attacks, raids, speeches, protests, lockdowns, decisions);
   other files may still call CBZ.presidentOffice.news(). Only breaking
   items reach the phone's news app, and not more than once a minute.

   PEOPLE WALK IN. The Chief of Staff (a named, persistent person) walks in
   from the doorway, stops in front of the desk and talks to you: the day's
   schedule in words, missed calls, what the folders you ignored cost. When
   an attack is armed at the gate a military aide walks in; after a bad
   news cycle the press secretary does. A secretary stands by her desk in
   the outer office and has a word for you when you pass.

   THE MATTERS ENGINE. Everything above is a delivery channel for one
   object, the matter (see offer() below). The world generates matters
   (the daily agenda, reactions to events), other files may offer their
   own, and every decision is emitted on the presidency bus as "decision"
   {source, topic, choice, order} so the TV and anything else can react.
   Pacing: one ringing call at a time, 40 s of quiet between calls, two or
   three folders a day, aides only when it cannot wait.

   When the player is not the President nothing rings and nothing is
   delivered; the office is still a furnished room with the TV on.

   This file retired president_agenda.js (the Chief of Staff mission list,
   the podium and press corps on the perron, the West Wing general) and
   president_hud.js (the approval/treasury/threat strip). The general's
   threat briefing lives on as the General's phone call and security memo.

   ANYBODY YOU SEND FOR COMES (owner, 2026-12-21: "be able to call anyone
   to meet in my office and they can reject me"). city/president_meet.js says
   who and whether; §7b walks him in: a car at the gate, the arch, the drive,
   the stairs, the outer office, your door; and out again.

   PUBLIC: CBZ.presidentOffice = { offer, news, dayLine, ringing, cellCall,
     deskPoint, walkHouse, leaveHouse, guest, audit }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game || (CBZ.game = {});

  // ---------------------------------------------------------------- tuning
  const RING_SECS = 25;            // unanswered after this: the caller acts alone
  const CALL_GAP = 40;             // quiet seconds between calls
  const RING_PERIOD = 3.4;         // one trill burst every n seconds
  const FOLDERS_MAX = 3;
  // a visitor speaks once he reaches the front of the desk in center frame
  const AIDE_TALK_R = 4.6;
  const DESK_TOP = 0.76;           // interior_programs.js's Resolute desk (the room publishes rec.deskTop)
  const THRONE_BACK = 1.12;        // the chair's centre behind the desk centre, along the frame

  // ---------------------------------------------------------------- seams
  let CLOCK = 0;                   // real seconds of city play, this file's clock
  function P() { return CBZ.presidency || null; }
  function day() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  /* THREE CLOCKS IN ONE OFFICE. day() is the pace day, two and a half minutes: the vote, the treasury, the cell. People do
     not live by it: whoever comes in with a good morning comes once a morning (sunDay), and a pile of folders lies on the
     desk for four of them, ten minutes (round), counted from the hour he was sworn in. */
  function sunDay() { try { return CBZ.dayCount ? CBZ.dayCount() | 0 : day(); } catch (e) { return day(); } }
  const ROUND = 4;
  function round() { return Math.floor((day() - (M.base || 0)) / ROUND); }
  function inWords(n, bare) { return CBZ.paceWords ? CBZ.paceWords(n, bare) : "soon"; }
  function greeting() { const h = hour(); return h < 12 ? "Good morning, Mr. President." : h < 18 ? "Good afternoon, Mr. President." : "Good evening, Mr. President."; }
  function hour() { try { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; } catch (e) { return 12; } }
  function status() {
    const p = P();
    if (!p || typeof p.status !== "function") return null;
    try { return p.status() || null; } catch (e) { return null; }
  }
  function seated() { const s = status(); return !!(s && s.seat); }
  function seatH() {
    const p = P();
    if (!p || typeof p.seat !== "function") return null;
    try { return p.seat() || null; } catch (e) { return null; }
  }
  let _btns = null, _btnsAt = -1;
  function btn(key) {
    if (!key) return { ok: true, why: "" };
    const p = P();
    if (!p || typeof p.buttons !== "function") return { ok: false, why: "" };
    if (!_btns || CLOCK - _btnsAt > 0.4) {
      try { _btns = p.buttons() || []; } catch (e) { _btns = []; }
      _btnsAt = CLOCK;
    }
    for (let i = 0; i < _btns.length; i++) if (_btns[i] && _btns[i].key === key) return _btns[i];
    return { ok: false, why: "" };
  }
  function press(key) {
    const p = P();
    if (!p || typeof p.press !== "function") return { ok: false, why: "" };
    _btns = null;
    try { return p.press(key) || { ok: false, why: "" }; } catch (e) { return { ok: false, why: "" }; }
  }
  function emit(evt, payload) { const p = P(); if (p && p.emit) { try { p.emit(evt, payload); } catch (e) {} } }
  function shock(n) {
    const h = seatH();
    if (!h || !CBZ.approvalShock || !isFinite(n) || !n) return;
    try { CBZ.approvalShock(h.id, n); } catch (e) {}
  }
  function h01(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, salt) : (((a * 12.9898 + b * 78.233 + salt * 0.1) * 43758.5453) % 1 + 1) % 1; }
  function strHash(s) { s = String(s || ""); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffff; return h; }
  function money(n) { return "$" + Math.round(+n || 0).toLocaleString("en-US"); }
  // Signage law: no em dashes, no middle dots, plain words.
  function clean(s) {
    return String(s == null ? "" : s)
      .replace(/\s*[·•—–]\s*/g, ", ")
      .replace(/…/g, "...")
      .replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").trim();
  }
  function player() { return CBZ.player || null; }
  function arenaRoot() { const A = CBZ.city && CBZ.city.arena; return (A && A.root) || null; }
  function inCity() { return g.mode === "city"; }
  function mat(hex, o) {
    if (CBZ.cmat) { try { return CBZ.cmat(hex, o); } catch (e) {} }
    return new THREE.MeshLambertMaterial({ color: hex, emissive: (o && o.emissive) || 0, emissiveIntensity: (o && o.ei) || 1 });
  }
  function geo(w, h, d) { return CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d); }
  function box(parent, x, y, z, w, h, d, hex, o) {
    const m = new THREE.Mesh(geo(w, h, d), mat(hex, o));
    m.position.set(x, y, z);
    m.castShadow = false; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function canvasTex(cv) {
    cv._cbzRead = "board";                        // (a page on his desk is read: core/texfree.js)
    const t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;     // match core/renderer.js
    t.anisotropy = 4;
    return t;
  }
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function planeFlat(w, d, tex, lit) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
      lit ? new THREE.MeshLambertMaterial({ map: tex }) : new THREE.MeshBasicMaterial({ map: tex }));
    m.rotation.x = -Math.PI / 2;           // lying flat; the page's top edge points AWAY from the reader
    return m;
  }
  function disposeMesh(m) {
    if (!m) return;
    m.traverse(function (o) {
      if (!o.isMesh) return;
      // our own geometry: the folders' pages, the photographs, and the merged
      // desk set / phone / handset / cord (named pres-*)
      if (o.geometry && !o.geometry._shared && (o.geometry.type === "PlaneGeometry" || /^pres-/.test(o.name || ""))) o.geometry.dispose();
      const mm = o.material;
      if (mm && !mm._shared && mm.map) mm.dispose();
    });
    if (m.parent) m.parent.remove(m);
  }

  // ============================================================
  //  §1  THE CAST. The lead's presidency.cabinet() names the real ledger
  //  people; without it the names are seeded off the seat so the same man
  //  calls every time.
  // ============================================================
  const FIRST = ["Marcus", "Elena", "Victor", "Ruth", "Daniel", "Irene", "Tomas", "Helen", "Adrian", "Clara", "Simon", "Nadia", "Leon", "Vera", "Oscar", "Miriam"];
  const LAST = ["Hale", "Varga", "Okafor", "Lindqvist", "Moreau", "Castell", "Brandt", "Whitlock", "Serrano", "Adair", "Kovac", "Delacroix", "Ashford", "Reyes", "Maddox", "Novak"];
  const ROLE_TITLE = {
    chief: "Chief of Staff", general: "General", bureau: "Director", police: "Commissioner",
    treasury: "Secretary", whip: "", press: "Press Secretary", aide: "Major", secretary: "",
    bank: "Governor", trade: "Ambassador",          // the President game's central banker and trade envoy (city/president_game.js)
  };
  function seededName(role) {
    const h = seatH();
    const k = strHash((h ? h.id : "republic") + ":" + role);
    const f = FIRST[k % FIRST.length], i = (k >>> 5) % LAST.length; return CBZ.cityNamePair ? CBZ.cityNamePair(f, LAST, i) : f + " " + LAST[i];
  }
  function person(role) {
    // the press secretary is the one at her desk (city/president_staff.js)
    const PS = CBZ.presidentStaff;
    if (role === "press" && PS && PS.person) {
      try { const r = PS.person("press"); if (r && r.name) return { name: String(r.name), sid: r.sid || null, role: role }; } catch (e) {}
    }
    const p = P();
    if (p && typeof p.cabinet === "function") {
      try {
        const c = p.cabinet() || {};
        const r = c[role];
        if (r && r.name) return { name: String(r.name), sid: r.sid || null, role: role };
      } catch (e) {}
    }
    return { name: seededName(role), sid: null, role: role };
  }
  function surname(n) { const a = String(n || "").split(" "); return a[a.length - 1]; }
  // what a person is called when he speaks
  function speaker(who, phone) {
    const t = ROLE_TITLE[who.role];
    let s;
    if (who.role === "chief") s = who.name + ", Chief of Staff";
    else if (who.role === "press") s = who.name + ", Press Secretary";
    else if (who.role === "whip") s = who.name + ", Party Whip";
    else if (who.role === "foreign") s = who.name;
    else if (t) s = t + " " + surname(who.name);
    else s = who.name;
    return phone ? s + " (on the line)" : s;
  }

  // ============================================================
  //  §2  THE ROOM. Read interior_programs' published record for the
  //  office; everything this file draws hangs off its landmarks.
  //
  //  Frame: one Group at the room's entry, rotated so local +Z runs INTO the
  //  room (toward the seal wall) and local +X is the right hand of a man
  //  seated at the desk looking at the door. A point at (depth D, lateral L)
  //  in the approach frame is local (x = -L, z = D).
  // ============================================================
  let _roomRec = null, _roomAt = -1;
  function office() {
    if (_roomAt >= 0 && CLOCK - _roomAt < 1.0) return _roomRec;
    _roomAt = CLOCK;
    _roomRec = null;
    if (!CBZ.presidentInteriorRooms) return null;
    let list = [];
    try { list = CBZ.presidentInteriorRooms() || []; } catch (e) { list = []; }
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r && r.key === "ovaloffice" && r.approach && r.landmarks && r.landmarks.presidentialDesk) { _roomRec = r; break; }
    }
    return _roomRec;
  }
  function toLocal(rec, wx, wz) {
    const A = rec.approach, dx = wx - A.x, dz = wz - A.z;
    return { x: -(dx * A.tx + dz * A.tz), z: dx * A.nx + dz * A.nz };
  }
  function toWorld(rec, lx, lz) {
    const A = rec.approach, L = -lx;
    return { x: A.x + A.nx * lz + A.tx * L, z: A.z + A.nz * lz + A.tz * L };
  }
  function faceDoor(rec) { return Math.atan2(-rec.approach.nx, -rec.approach.nz); }
  function inOffice(rec, py) {
    rec = rec || office();
    const Pp = player();
    if (!rec || !Pp || !Pp.pos) return false;
    if (Math.abs(Pp.pos.y - rec.floorY) > 2.2) return false;
    const l = toLocal(rec, Pp.pos.x, Pp.pos.z);
    return l.z > -0.5 && l.z < rec.approach.depth + 0.5 && Math.abs(l.x) < rec.approach.span / 2 + 0.5;
  }
  function nearOffice(rec, r) {
    const Pp = player();
    if (!rec || !Pp || !Pp.pos || Math.abs(Pp.pos.y - rec.floorY) > 3.0) return false;
    const d = rec.landmarks.presidentialDesk;
    return Math.hypot(Pp.pos.x - d.x, Pp.pos.z - d.z) < r;
  }
  function nearSecDesk() {
    const Pp = player(), rec = ROOM.rec;
    if (!rec || !Pp || !Pp.pos) return false;
    const B = CBZ.pedDrawBand ? CBZ.pedDrawBand() : null, R = B ? Math.max(40, B.post) : 40;
    const d = rec.landmarks.presidentialDesk;
    return Math.hypot(Pp.pos.x - d.x, Pp.pos.z - d.z) < R;
  }

  const ROOM = {
    rec: null, builtFor: null, key: "", root: null, frame: null, desk: null,
    L: null,              // local layout (see layout())
    phone: null, handset: null, lampOn: null, lampOff: null, lamp: null,
    tv: null, tvWorld: null,
    cord: null, liveCord: null,
  };

  // (the phone's coiled cord loops to its left: it lies on the bare wood, off
  // the leather, clear of the briefing book; tools/president-desk-census.mjs)
  // (the phone right of the blotter at the chair's edge: from the chair a man's
  // hand gets about 80 cm out and 40 to the side, and at 0.80, 0.14 the
  // President could not reach his own telephone. The briefing book lies outside it.)
  const DESK_L = { phone: { x: 0.470, z: 0.270 }, pile: { x: -0.78, z: 0.26 }, open: { x: 0.0, z: 0.24 } };
  function layout0() { return { phone: DESK_L.phone, pile: DESK_L.pile, open: DESK_L.open }; }
  function layout(rec) {
    const lm = rec.landmarks, A = rec.approach;
    const dl = toLocal(rec, lm.presidentialDesk.x, lm.presidentialDesk.z);
    const portal = lm.arrivalPortal ? toLocal(rec, lm.arrivalPortal.x, lm.arrivalPortal.z) : { x: 0, z: Math.min(7, Math.max(5.8, A.depth * 0.22)) };
    const dep = A.depth, half = A.span / 2;
    // THE TELEVISION hangs where the room says (its tv / tvBack landmarks: a
    // point on the wall and one behind it); a room that names none gets it
    // on the side wall level with the desk
    let tv = { x: half, z: Math.max(1.0, dl.z - 3.0), y: 1.95, yaw: 0 };
    if (lm.tv && lm.tvBack) {
      const a = toLocal(rec, lm.tv.x, lm.tv.z), b = toLocal(rec, lm.tvBack.x, lm.tvBack.z);
      const ux = a.x - b.x, uz = a.z - b.z, ul = Math.hypot(ux, uz) || 1;
      tv = { x: a.x, z: a.z, y: 1.95, yaw: Math.atan2(uz / ul, -ux / ul) };
    }
    const spawn = lm.staffDoor ? toLocal(rec, lm.staffDoor.x, lm.staffDoor.z) : { x: 0, z: 1.0 };
    return {
      desk: { x: dl.x, z: dl.z },
      portalZ: portal.z,
      dep: dep, half: half,
      tv: tv,
      // desk-frame positions (x = reader's right, z = toward the chair), on
      // the Resolute desk's 1.93 x 1.2 top (its leather inlay is x +-0.6,
      // z -0.21..0.41, 6 mm proud): the phone at the right hand on the bare
      // wood, the day's folders fanned at the left hand, the blotter in
      // front of the chair where an open folder lies
      phone: DESK_L.phone,
      pile: DESK_L.pile,
      open: DESK_L.open,
      // people: they come in at the office's staff door and stop in front of the desk
      aideSpawn: spawn,
      // where a visitor stops to speak: on the open presidential rug in front of
      // the Resolute desk, framed cleanly on both desktop and portrait mobile
      // without sitting directly on the player's opening center crosshair
      aideStand: { x: dl.x + 0.72, z: dl.z - 2.75 },
      // the secretary's post: the room's (outside the office door), in world coords
      secPostW: lm.secretaryPost ? { x: lm.secretaryPost.x, z: lm.secretaryPost.z } : toWorld(rec, -Math.min(4.25, half - 0.6), Math.max(1.4, portal.z - 2.0)),
      secLookW: lm.arrivalPortal ? { x: lm.arrivalPortal.x, z: lm.arrivalPortal.z } : toWorld(rec, 0, portal.z),
    };
  }

  function teardownRoom() {
    releaseAide(true);
    releaseSecretary();
    endReading(true);
    if (ROOM.root) {
      disposeMesh(ROOM.root);
      ROOM.root = null;
    }
    for (let i = 0; i < M.folders.length; i++) M.folders[i].mesh = null;
    ROOM.rec = null; ROOM.builtFor = null; ROOM.key = ""; ROOM.frame = null; ROOM.desk = null;
    ROOM.phone = null; ROOM.handset = null; ROOM.lamp = null; ROOM.tv = null;
    ROOM.L = null; ROOM.tvWorld = null;
    ROOM.handsetHome = null; ROOM.cord = null; ROOM.liveCord = null;
  }

  function buildRoom(rec) {
    const root = arenaRoot();
    if (!root || !rec) return false;
    teardownRoom();
    const L = layout(rec);
    const grp = new THREE.Group();
    grp.name = "president-office";
    grp.userData.transient = true;      // core/batch.js: never merge, this group is ours
    grp.userData.dynamic = true;        // farcull: an authored set is never culled
    grp.position.set(rec.approach.x, rec.floorY, rec.approach.z);
    grp.rotation.y = Math.atan2(rec.approach.nx, rec.approach.nz);
    root.add(grp);
    ROOM.root = grp; ROOM.frame = grp; ROOM.rec = rec; ROOM.L = L;
    ROOM.builtFor = CBZ.govComplexes;
    ROOM.key = roomKey(rec);

    // the desk frame: origin on the worktop centre
    const desk = new THREE.Group();
    desk.position.set(L.desk.x, rec.deskTop || DESK_TOP, L.desk.z);
    grp.add(desk);
    ROOM.desk = desk;

    buildDeskSet(desk, L);
    buildTV(grp, L.tv);
    grp.updateMatrixWorld(true);
    if (ROOM.tv) {
      const tvw = new THREE.Vector3(0, 0, 0);
      ROOM.tv.localToWorld(tvw);
      ROOM.tvWorld = { x: tvw.x, y: tvw.y, z: tvw.z };
    }
    layoutFolders();
    if (CBZ.tv) CBZ.tv.paintNow();
    return true;
  }
  function roomKey(rec) { return Math.round(rec.approach.x * 10) + ":" + Math.round(rec.approach.z * 10) + ":" + Math.round(rec.floorY * 10); }

  // ---- THE DESK SET ---------------------------------------------------------
  /* OWNER (iPad, 2026-10-09): "all this stuff on the desk, but when you press
     it you can't interact with it. It's dumb. And the stuff on the desk looks
     dumb too." The set was a 50 x 30 x 18 cm black slab of a "console" with
     its handset floating on top, a 66 x 46 x 13 cm wooden crate the folders
     sat in and an empty out-tray, and a finger on any of it found nothing
     (the tap anchor floated 0.9 m over the desk: city/interactions.js
     anchorOf).

     The rule now: a thing on the desk is REAL AND USABLE (the phone, each
     folder) or it is DRESSING that looks right and offers nothing (the
     blotter, the pen holder, the nameplate, the family photographs turned to
     the chair, the brass lamp). Sizes are the real things': a desk phone
     20 x 21 cm, letter-size folders, a 13 x 18 cm frame. Every piece stands
     ON the worktop (y 0) or the leather inlay (y 0.006), nothing floats or
     sinks. The dressing is ONE merged vertex-coloured mesh with one shared
     material; the phone's body is another; the handset a third (it moves). */
  const LEATHER_Y = 0.006;                // interior_programs' leather inlay, 6 mm proud
  const BLOTTER_TOP = LEATHER_Y + 0.008;
  const BRASS = 0xb48a3c, WALNUT = 0x3a2416, INK = 0x1b1e23, INK2 = 0x2a2e35;
  const BGU = THREE.BufferGeometryUtils;
  let VC_MAT = null;
  function vcMat() {
    if (!VC_MAT) { VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); VC_MAT._shared = true; }
    return VC_MAT;
  }
  const _xq = new THREE.Quaternion(), _xe = new THREE.Euler(), _xs = new THREE.Vector3(1, 1, 1), _xp = new THREE.Vector3();
  // translate * yaw * tilt (tilt about x first, then the yaw)
  function xf(x, y, z, ry, rx, rz) {
    _xe.set(rx || 0, ry || 0, rz || 0, "YXZ");
    _xq.setFromEuler(_xe); _xp.set(x, y, z);
    return new THREE.Matrix4().compose(_xp, _xq, _xs);
  }
  /* THE DESK'S OWN CENSUS. Every part laid on the desk is written down here
     (its box in the desk frame, under the name of the thing it belongs to)
     while the desk is built, so tools/president-desk-census.mjs can prove
     nothing on the Resolute floats, sinks or runs into its neighbour. The
     owner, on the old President page: "Look at the desk itself, things are
     overlapping." */
  let DESK_PARTS = [], DESK_OBJ = "", DESK_XF = null;
  const _cb = new THREE.Box3(), _cv = new THREE.Vector3();
  function deskNote(geo) {
    if (!DESK_OBJ) return;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    _cb.makeEmpty();
    for (let i = 0; i < 8; i++) {
      _cv.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
      if (DESK_XF) _cv.applyMatrix4(DESK_XF);
      _cb.expandByPoint(_cv);
    }
    DESK_PARTS.push({ obj: DESK_OBJ, min: [_cb.min.x, _cb.min.y, _cb.min.z], max: [_cb.max.x, _cb.max.y, _cb.max.z] });
  }
  // one part of a merged set: geometry placed by `local`, then by `frame`
  function put(parts, geo, hex, frame, local) {
    const g2 = geo.index ? geo.toNonIndexed() : geo;
    if (g2 !== geo) geo.dispose();
    if (local) g2.applyMatrix4(local);
    if (frame) g2.applyMatrix4(frame);
    deskNote(g2);
    if (g2.attributes.uv) g2.deleteAttribute("uv");
    if (g2.attributes.uv2) g2.deleteAttribute("uv2");
    g2.clearGroups();
    const n = g2.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g2.setAttribute("color", new THREE.BufferAttribute(a, 3));
    parts.push(g2);
  }
  function bx(parts, w, h, d, hex, x, y, z, frame, ry, rx, rz) { put(parts, new THREE.BoxGeometry(w, h, d), hex, frame, xf(x, y, z, ry, rx, rz)); }
  function cy(parts, rt, rb, h, seg, hex, x, y, z, frame, rx, rz) { put(parts, new THREE.CylinderGeometry(rt, rb, h, seg), hex, frame, xf(x, y, z, 0, rx, rz)); }
  function bake(parts, name) {
    if (!parts.length) return null;
    let g2 = null;
    if (BGU && BGU.mergeBufferGeometries) { try { g2 = BGU.mergeBufferGeometries(parts); } catch (e) { g2 = null; } }
    if (g2) {
      for (let i = 0; i < parts.length; i++) parts[i].dispose();
      const m = new THREE.Mesh(g2, vcMat());
      m.name = name; m.castShadow = false; m.receiveShadow = true;
      return m;
    }
    const grp = new THREE.Group();            // no merge helper on this page: same look, more draws
    grp.name = name;
    for (let i = 0; i < parts.length; i++) grp.add(new THREE.Mesh(parts[i], vcMat()));
    return grp;
  }

  // ---- the phone ----------------------------------------------------------
  // A real desk set: a wedge body (2.8 cm at the front, 7 cm at the back), the
  // handset lying front-to-back in its cradle on the left, the keypad and the
  // line buttons on the slope at the right, a red line lamp, and the coiled
  // cord from the handset's foot round to the jack in the body's side.
  const PH = { W: 0.20, D: 0.21, FRONT: 0.028, BACK: 0.070, YAW: -0.30 };
  const SLOPE = Math.atan2(PH.BACK - PH.FRONT, PH.D);
  function slopeY(z) { return PH.FRONT + (PH.D / 2 - z) / PH.D * (PH.BACK - PH.FRONT); }
  const HS_X = -0.052, HS_Z = 0.0, HS_Y = slopeY(0) + 0.022;   // the grip's centre: cups resting in the cradle
  function buildPhone(desk, at) {
    const ph = new THREE.Group();
    ph.position.set(at.x, LEATHER_Y, at.z); // on the leather, between the blotter and its edge
    ph.rotation.y = PH.YAW;                 // turned toward the chair
    desk.add(ph);
    const parts = [];
    ph.updateMatrix();
    DESK_OBJ = "phone"; DESK_XF = ph.matrix.clone();
    // the body: the side profile extruded across its width
    const sh = new THREE.Shape();
    sh.moveTo(-PH.D / 2, 0); sh.lineTo(-PH.D / 2, PH.FRONT); sh.lineTo(PH.D / 2, PH.BACK); sh.lineTo(PH.D / 2, 0); sh.lineTo(-PH.D / 2, 0);
    put(parts, new THREE.ExtrudeGeometry(sh, { depth: PH.W - 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }),
      INK, null, xf(-(PH.W - 0.008) / 2, 0.004, 0, Math.PI / 2));
    bx(parts, PH.W - 0.01, 0.003, PH.D - 0.01, 0x0e0f11, 0, 0.0015, 0);                     // rubber foot
    const SF = xf(0, slopeY(0) + 0.004, 0, 0, SLOPE);                                         // the slope's own frame
    for (const s of [-1, 1]) bx(parts, 0.050, 0.008, 0.042, INK2, HS_X, 0.004, s * 0.076, SF);   // the cradle's two seats
    bx(parts, 0.078, 0.002, 0.150, INK2, 0.050, 0.001, 0.008, SF);                            // keypad bezel
    bx(parts, 0.066, 0.002, 0.030, 0x3e4b45, 0.046, 0.0025, -0.050, SF);                     // the little display
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++)
      bx(parts, 0.016, 0.005, 0.012, 0xd8d8d2, 0.026 + c * 0.020, 0.0035, -0.014 + r * 0.019, SF);
    for (let i = 0; i < 4; i++) bx(parts, 0.010, 0.004, 0.012, 0x9097a0, 0.084, 0.003, -0.030 + i * 0.022, SF);   // line buttons
    // the coiled cord: from the handset's foot, down the front onto the desk,
    // a loose loop, into the jack on the body's left side
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(HS_X - 0.004, slopeY(0.1) + 0.006, 0.110),
      new THREE.Vector3(HS_X - 0.02, 0.03, 0.122),
      new THREE.Vector3(-0.104, 0.0088, 0.112),
      new THREE.Vector3(-0.115, 0.0088, 0.04),
      new THREE.Vector3(-0.113, 0.0092, -0.03),
      new THREE.Vector3(-PH.W / 2 - 0.004, 0.016, -0.05),
    ]);
    const N = 260, fr = path.computeFrenetFrames(N, false), pts = [];
    for (let i = 0; i <= N; i++) {
      const p = path.getPointAt(i / N), a = i / N * Math.PI * 2 * 46;
      const nn = fr.normals[i], bb = fr.binormals[i], r = (i < 6 || i > N - 6) ? 0.002 : 0.0055;
      pts.push(new THREE.Vector3(p.x + (nn.x * Math.cos(a) + bb.x * Math.sin(a)) * r,
        p.y + (nn.y * Math.cos(a) + bb.y * Math.sin(a)) * r, p.z + (nn.z * Math.cos(a) + bb.z * Math.sin(a)) * r));
    }
    put(parts, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.0016, 3, false), INK, null, null);
    const body = bake(parts, "pres-phone");
    ph.add(body);
    ROOM.cord = null;
    // the red line lamp: its own mesh, its material swapped while it rings
    ROOM.lampOff = mat(0x4a1512);
    ROOM.lampOn = mat(0xff3322, { emissive: 0xff2210, ei: 1.0 });
    const lamp = new THREE.Mesh(geo(0.008, 0.004, 0.008), ROOM.lampOff);
    lamp.position.set(0.084, 0.004, -0.058);
    lamp.applyMatrix4(SF);
    ph.add(lamp);
    ROOM.lamp = lamp;
    const hsM = new THREE.Matrix4().compose(new THREE.Vector3(HS_X, HS_Y, HS_Z), new THREE.Quaternion().setFromEuler(new THREE.Euler(SLOPE, Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1));
    DESK_XF = ph.matrix.clone().multiply(hsM);
    const hs = buildHandset();
    DESK_OBJ = ""; DESK_XF = null;
    hs.position.set(HS_X, HS_Y, HS_Z);
    hs.rotation.set(SLOPE, Math.PI / 2, 0);  // along the body, ear end at the back, following the slope
    ph.add(hs);
    ROOM.phone = ph; ROOM.handset = hs;
    ROOM.handsetHome = { parent: ph, x: HS_X, y: HS_Y, z: HS_Z, rx: SLOPE, ry: Math.PI / 2 };
  }
  function buildHandset() {
    const hs = new THREE.Group();
    const parts = [];
    bx(parts, 0.150, 0.020, 0.036, INK, 0, 0, 0);                               // the grip
    for (const s of [-1, 1]) {
      cy(parts, 0.025, 0.022, 0.026, 14, INK, s * 0.082, -0.008, 0);           // ear and mouth cups
      cy(parts, 0.017, 0.017, 0.002, 12, 0x2c3036, s * 0.082, -0.0215, 0);     // the grilles under them
    }
    const m = bake(parts, "pres-handset");
    hs.add(m);
    return hs;
  }
  // ON A CALL the handset is at his ear and the cord runs to it from the jack:
  // a short sagging tube, rebuilt a few times a second while he talks
  const _cA = new THREE.Vector3(), _cB = new THREE.Vector3(), _cM = new THREE.Vector3();
  let cordAt = -1;
  function tickCord() {
    const hs = ROOM.handset, ph = ROOM.phone, root = ROOM.root;
    if (!hs || !ph || !root) return;
    const lifted = hs.parent !== ph;
    if (!lifted) {
      if (ROOM.liveCord) { root.remove(ROOM.liveCord); ROOM.liveCord.geometry.dispose(); ROOM.liveCord = null; }
      return;
    }
    if (CLOCK - cordAt < 0.1) return;
    cordAt = CLOCK;
    root.updateMatrixWorld(true);
    _cA.set(-PH.W / 2 - 0.004, 0.016, -0.05); ph.localToWorld(_cA); root.worldToLocal(_cA);
    _cB.set(-0.09, -0.012, 0); hs.localToWorld(_cB); root.worldToLocal(_cB);
    _cM.addVectors(_cA, _cB).multiplyScalar(0.5); _cM.y = Math.min(_cA.y, _cB.y) - 0.18;
    const g2 = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([_cA.clone(), _cM.clone(), _cB.clone()]), 20, 0.003, 4, false);
    if (!ROOM.liveCord) {
      ROOM.liveCord = new THREE.Mesh(g2, mat(INK));
      ROOM.liveCord.name = "pres-phone-cord";
      root.add(ROOM.liveCord);
    } else { ROOM.liveCord.geometry.dispose(); ROOM.liveCord.geometry = g2; }
  }

  // ---- the dressing ---------------------------------------------------------
  let NP_MAT = null, NP_TEX = null, PHOTO_TEX = null, PHOTO_MAT = null;
  function nameplateTex() {
    if (NP_TEX) return NP_TEX;
    const cv = makeCanvas(512, 96), c = cv.getContext("2d");
    const gr = c.createLinearGradient(0, 0, 0, 96);
    gr.addColorStop(0, "#e2c27a"); gr.addColorStop(0.5, "#b8903f"); gr.addColorStop(1, "#8e6a2a");
    c.fillStyle = gr; c.fillRect(0, 0, 512, 96);
    c.strokeStyle = "rgba(60,40,10,.6)"; c.lineWidth = 3; c.strokeRect(8, 8, 496, 80);
    c.fillStyle = "#2e2108"; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = "bold 40px Georgia, 'Times New Roman', serif";
    c.fillText("THE PRESIDENT", 256, 50);
    NP_TEX = canvasTex(cv);
    return NP_TEX;
  }
  // two snapshots on one canvas: the family in a garden, the two of them on a beach
  function photoTex() {
    if (PHOTO_TEX) return PHOTO_TEX;
    const cv = makeCanvas(256, 192), c = cv.getContext("2d");
    function person(x, y, s, shirt, skin, hair) {
      c.fillStyle = shirt; c.beginPath(); c.ellipse(x, y + s * 1.55, s * 1.05, s * 0.9, 0, Math.PI, 0); c.fill();
      c.fillRect(x - s * 1.05, y + s * 1.55, s * 2.1, s * 1.2);
      c.fillStyle = skin; c.fillRect(x - s * 0.22, y + s * 0.55, s * 0.44, s * 0.5);
      c.beginPath(); c.ellipse(x, y, s * 0.5, s * 0.62, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = hair; c.beginPath(); c.ellipse(x, y - s * 0.26, s * 0.52, s * 0.4, 0, Math.PI, 0); c.fill();
    }
    // the garden (left half)
    let gr = c.createLinearGradient(0, 0, 0, 192);
    gr.addColorStop(0, "#9cc0d8"); gr.addColorStop(0.45, "#c7d8de"); gr.addColorStop(0.46, "#5b7a3c"); gr.addColorStop(1, "#3f5a2a");
    c.fillStyle = gr; c.fillRect(0, 0, 128, 192);
    c.fillStyle = "#2f4a26"; c.beginPath(); c.ellipse(24, 80, 30, 26, 0, 0, Math.PI * 2); c.fill();
    person(40, 92, 15, "#2c3e66", "#e0b48f", "#3a2a1c");
    person(72, 96, 14, "#b0413e", "#e8c19c", "#7a5232");
    person(100, 122, 9, "#e6c14a", "#e8c19c", "#7a5232");
    // the beach (right half)
    gr = c.createLinearGradient(0, 0, 0, 192);
    gr.addColorStop(0, "#6fa6d6"); gr.addColorStop(0.42, "#a9cde6"); gr.addColorStop(0.43, "#2f6f9a"); gr.addColorStop(0.58, "#3f86ad"); gr.addColorStop(0.59, "#e4d3a6"); gr.addColorStop(1, "#d2bd8a");
    c.fillStyle = gr; c.fillRect(128, 0, 128, 192);
    person(170, 98, 15, "#f2f2ee", "#d9a982", "#3a2a1c");
    person(206, 100, 14, "#4f86b8", "#e8c19c", "#9a6a3a");
    // a print's border and a little fade
    c.fillStyle = "rgba(255,248,230,.10)"; c.fillRect(0, 0, 256, 192);
    PHOTO_TEX = canvasTex(cv);
    return PHOTO_TEX;
  }
  function photoMesh(w, h, u0) {
    const g2 = new THREE.PlaneGeometry(w, h);
    const uv = g2.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
    if (!PHOTO_MAT) { PHOTO_MAT = new THREE.MeshLambertMaterial({ map: photoTex() }); PHOTO_MAT._shared = true; }
    const m = new THREE.Mesh(g2, PHOTO_MAT);
    m.castShadow = false;
    return m;
  }
  function buildDeskSet(desk, L) {
    const parts = [];
    DESK_PARTS = []; DESK_XF = null;
    // the blotter in front of the chair, leather with darker end-pieces
    DESK_OBJ = "blotter";
    // (wide enough that an open folder or the open briefing book lies on the pad between the end-pieces)
    bx(parts, 0.62, 0.008, 0.34, 0x2e2018, 0, LEATHER_Y + 0.004, L.open.z);
    for (const s of [-1, 1]) bx(parts, 0.045, 0.003, 0.342, 0x4a3122, s * 0.2875, LEATHER_Y + 0.0095, L.open.z);
    // the pen holder: a leather cup with a brass rim, two pens in it
    DESK_OBJ = "pen cup";
    const PX = 0.36, PZ = -0.08;
    cy(parts, 0.034, 0.032, 0.095, 18, 0x2a1c14, PX, LEATHER_Y + 0.0475, PZ);
    cy(parts, 0.0356, 0.0356, 0.006, 18, BRASS, PX, LEATHER_Y + 0.092, PZ);
    for (const p of [[-0.008, -0.004, -0.10, 0.14, 0x15171a], [0.010, 0.006, 0.09, -0.12, 0x1b2a4a]]) {
      const pm = xf(PX + p[0], LEATHER_Y + 0.105, PZ + p[1], 0, p[2], p[3]);
      cy(parts, 0.0045, 0.0042, 0.15, 8, p[4], 0, 0, 0, pm);
      cy(parts, 0.0048, 0.0048, 0.028, 8, BRASS, 0, 0.062, 0, pm);
    }
    // the nameplate, facing the visitor: a walnut foot and a brass face
    DESK_OBJ = "nameplate";
    const NZ = -0.50, NT = 0.25;
    bx(parts, 0.24, 0.012, 0.06, WALNUT, 0, 0.006, NZ);
    const npM = xf(0, 0.012 + 0.024, NZ, 0, NT);
    bx(parts, 0.22, 0.046, 0.012, 0x4a2e1c, 0, 0, 0, npM);
    if (!NP_MAT) { NP_MAT = new THREE.MeshLambertMaterial({ map: nameplateTex() }); NP_MAT._shared = true; }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.034), NP_MAT);
    face.position.set(0, 0.012 + 0.024, NZ);
    face.rotation.set(-NT, Math.PI, 0, "YXZ");
    face.translateZ(0.0062);
    desk.add(face);
    // two photographs turned to the chair, leaning back on their struts
    const TILT = -0.2;
    const frames = [[-0.44, -0.40, 0.13, 0.18, 0x6b4a2a, 0], [-0.27, -0.47, 0.10, 0.13, 0xb9b4a8, 0.5]];
    for (let k = 0; k < frames.length; k++) {
      const F = frames[k], fw = F[2], fh = F[3];
      DESK_OBJ = "photograph " + (k + 1);
      const yaw = Math.atan2(-F[0], 1.12 - F[1]);
      const cyH = fh / 2 * Math.cos(TILT) + 0.007 * Math.abs(Math.sin(TILT));
      const fm = xf(F[0], cyH, F[1], yaw, TILT);
      bx(parts, fw, fh, 0.014, F[4], 0, 0, 0, fm);
      bx(parts, fw * 0.25, fh * 0.7, 0.005, F[4], 0, -fh * 0.12, -0.03, fm, 0, 0.55);   // the strut behind
      const ph = photoMesh(fw - 0.024, fh - 0.024, F[5]);
      ph.position.set(F[0], cyH, F[1]);
      ph.rotation.set(TILT, yaw, 0, "YXZ");
      ph.translateZ(0.0075);
      desk.add(ph);
    }
    // the brass lamp at the far right corner: a stepped foot, a turned
    // column, a cream drum shade
    DESK_OBJ = "lamp";
    const LX = 0.74, LZ = -0.40;
    cy(parts, 0.070, 0.080, 0.022, 22, BRASS, LX, 0.011, LZ);
    cy(parts, 0.032, 0.050, 0.020, 16, BRASS, LX, 0.032, LZ);
    cy(parts, 0.009, 0.009, 0.30, 10, BRASS, LX, 0.042 + 0.15, LZ);
    cy(parts, 0.016, 0.016, 0.030, 12, BRASS, LX, 0.20, LZ);
    cy(parts, 0.018, 0.018, 0.040, 10, BRASS, LX, 0.33, LZ);
    cy(parts, 0.060, 0.125, 0.150, 26, 0xe8dcc0, LX, 0.375, LZ);
    cy(parts, 0.006, 0.010, 0.026, 8, BRASS, LX, 0.463, LZ);
    DESK_OBJ = "";
    const set = bake(parts, "pres-desk-set");
    if (set) desk.add(set);
    buildPhone(desk, L.phone);
  }

  // ---- the television -----------------------------------------------------
  // THE ONE SET (city/television.js): a 2 m wall-hung panel on its
  // bracket. `at` is the wall point; the old set faced the room along its
  // local -x, so the group turns a further -90 degrees to face +z that way.
  function buildTV(grp, at) {
    if (!CBZ.tv) return;
    const tv = CBZ.tv.set({ w: 1.92, mount: "wall", kind: "office", ch: "news" });
    const d = tv.userData.tv.depth;
    const yaw = (at.yaw || 0) - Math.PI / 2;
    tv.position.set(at.x + Math.sin(yaw) * d, at.y, at.z + Math.cos(yaw) * d);
    tv.rotation.y = yaw;
    grp.add(tv);
    ROOM.tv = tv;
  }

  // ============================================================
  //  §3  PAPER. Canvas painters for the folder cover, the routing slip and
  //  the memo. Painted once per change, never per frame.
  // ============================================================
  // a leather document folder, the kind's colour in the hide
  const KIND = {
    security: { cover: 0x4a1616, css: "#4a1616", stamp: "EYES ONLY", tab: "SECURITY" },
    economy:  { cover: 0x16243f, css: "#16243f", stamp: "CONFIDENTIAL", tab: "ECONOMY" },
    people:   { cover: 0x1e3424, css: "#1e3424", stamp: "FOR ACTION", tab: "THE PEOPLE" },
  };
  function kindOf(m) { return KIND[m.kind] ? m.kind : "people"; }
  function wrap(ctx, text, x, y, maxW, lh, maxLines) {
    const words = String(text || "").split(/\s+/);
    let line = "", n = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y); y += lh; n++; line = words[i];
        if (maxLines && n >= maxLines) return y;
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, y); y += lh; }
    return y;
  }
  function stampBox(ctx, text, cx, cy, rot, color, size) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.font = "bold " + size + "px 'Courier New', monospace";
    const w = ctx.measureText(text).width + size * 0.9, h = size * 1.5;
    ctx.globalAlpha = 0.82;
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 2);
    ctx.restore();
  }
  // THE COVER: dark leather, a gold-tooled border, the seal in gold foil and
  // one typed label (what it is), so every folder on the desk is told apart
  function paintCover(f) {
    const m = f.m, K = KIND[kindOf(m)];
    const cv = f.coverCv || (f.coverCv = makeCanvas(256, 340));
    const c = cv.getContext("2d");
    c.fillStyle = K.css; c.fillRect(0, 0, 256, 340);
    c.globalAlpha = 0.07; c.fillStyle = "#000";                  // the hide's grain
    for (let i = 0; i < 260; i++) c.fillRect((i * 97) % 256, (i * 53) % 340, 2, 1);
    c.globalAlpha = 1;
    c.strokeStyle = "#b8954a"; c.lineWidth = 2; c.strokeRect(12, 12, 232, 316);
    c.lineWidth = 1; c.strokeRect(17, 17, 222, 306);
    // the seal: two gold rings, a star
    const sx = 128, sy = 112;
    c.strokeStyle = "#c9a457"; c.lineWidth = 3;
    c.beginPath(); c.arc(sx, sy, 46, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.arc(sx, sy, 38, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#c9a457"; c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 22;
      c[i ? "lineTo" : "moveTo"](sx + Math.cos(a) * r, sy + Math.sin(a) * r);
    }
    c.closePath(); c.fill();
    // the typed label
    c.fillStyle = "#efe9d8"; c.fillRect(40, 196, 176, 70);
    c.fillStyle = "#1c1c1c"; c.textAlign = "center"; c.textBaseline = "alphabetic";
    c.font = "bold 15px 'Courier New', monospace";
    wrap(c, clean(m.memo.subject).toUpperCase(), 128, 220, 160, 17, 3);
    c.font = "bold 13px 'Courier New', monospace"; c.fillStyle = "#c9a457";
    c.fillText(K.stamp, 128, 300);
    c.textAlign = "left";
    if (f.coverTex) f.coverTex.needsUpdate = true; else f.coverTex = canvasTex(cv);
  }
  function paintSlip(f) {
    const m = f.m, K = KIND[kindOf(m)];
    const cv = f.slipCv || (f.slipCv = makeCanvas(256, 340));
    const c = cv.getContext("2d");
    c.fillStyle = "#e9e3d2"; c.fillRect(0, 0, 256, 340);
    c.fillStyle = K.css; c.fillRect(0, 0, 256, 10);
    c.fillStyle = "#222"; c.textAlign = "left";
    c.font = "bold 16px 'Courier New', monospace";
    c.fillText("ROUTING SLIP", 22, 44);
    c.font = "13px 'Courier New', monospace";
    const rows = [["FROM", m.memo.dept || ""], ["TO", "The President"], ["DAY", String(f.day)], ["FILE", K.tab]];
    let y = 78;
    for (let i = 0; i < rows.length; i++) {
      c.fillText(rows[i][0], 22, y);
      c.fillText(clean(rows[i][1]).slice(0, 20), 88, y);
      c.strokeStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.moveTo(86, y + 5); c.lineTo(236, y + 5); c.stroke();
      y += 30;
    }
    c.fillText("ACTION", 22, y + 12);
    const acts = ["Signature", "Comment", "File"];
    for (let i = 0; i < acts.length; i++) {
      const yy = y + 40 + i * 26;
      c.strokeStyle = "#333"; c.lineWidth = 1.5; c.strokeRect(24, yy - 12, 14, 14);
      if (i === 0) { c.beginPath(); c.moveTo(26, yy - 5); c.lineTo(31, yy); c.lineTo(38, yy - 12); c.stroke(); }
      c.fillText(acts[i], 48, yy);
    }
    stampBox(c, K.stamp, 128, 312, -0.05, "#a3261d", 17);
    if (f.slipTex) f.slipTex.needsUpdate = true; else f.slipTex = canvasTex(cv);
  }
  /* THE PAGE: what it is and what it does, nothing else (owner: far less
     text). A heading, one or two short lines, the signature line. The
     office's memo header (FROM / TO / DATE / RECOMMENDATION) is gone: the
     folder is on HIS desk, and the button says what signing does. */
  const MW = 512, MH = 683;
  function paintMemo(f) {
    const m = f.m, K = KIND[kindOf(m)];
    const cv = f.memoCv || (f.memoCv = makeCanvas(MW, MH));
    const c = cv.getContext("2d");
    c.fillStyle = "#f6f3ea"; c.fillRect(0, 0, MW, MH);
    c.fillStyle = "rgba(0,0,0,.035)";                  // faint paper tooth
    for (let y = 0; y < MH; y += 4) c.fillRect(0, y, MW, 1);
    c.textAlign = "center"; c.fillStyle = "#6b5a2e";
    c.font = "bold 17px Georgia, serif";
    c.fillText(clean(m.memo.dept || "").toUpperCase(), MW / 2, 52);
    c.fillStyle = "#a3261d"; c.font = "bold 15px 'Courier New', monospace";
    c.fillText(K.stamp, MW / 2, 78);
    c.fillStyle = "#151515"; c.font = "bold 38px Georgia, serif";
    let y = wrap(c, clean(m.memo.subject), MW / 2, 150, MW - 70, 44, 3) + 18;
    c.strokeStyle = "#1a1a1a"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(70, y - 22); c.lineTo(MW - 70, y - 22); c.stroke();
    c.textAlign = "left"; c.font = "27px Georgia, serif"; c.fillStyle = "#222";
    const body = m.memo.body || [];
    for (let i = 0; i < body.length && i < 3 && y < 470; i++) y = wrap(c, clean(body[i]), 40, y + 16, MW - 80, 33, 3);
    const sy = MH - 70;
    if (!m.info) {
      c.strokeStyle = "#333"; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(40, sy); c.lineTo(300, sy); c.stroke();
      c.font = "16px Georgia, serif"; c.fillStyle = "#333";
      c.fillText("The President", 40, sy + 24);
    }
    if (f.blocked && (f.state === "closed" || f.state === "open")) {
      // a yellow note stuck on the page: why this cannot be signed today
      c.save();
      c.translate(360, 560); c.rotate(0.05);
      c.fillStyle = "#f3e27a"; c.fillRect(-120, -70, 240, 140);
      c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(-120, 62, 240, 8);
      c.fillStyle = "#2b2b6b"; c.font = "italic 19px Georgia, serif"; c.textAlign = "left";
      wrap(c, clean(f.blocked), -108, -40, 216, 22, 5);
      c.restore();
    }
    // (f.ink: his hand is still at it; city/president_signing.js puts it on the page as the pen goes)
    if (f.ink) { /* not yet */ }
    else if (f.state === "signed") {
      signature(c, 56, sy - 12, strHash(m.id));
      if (f.failed || !CBZ.presSign) stampBox(c, f.failed ? "NOT EXECUTED" : "APPROVED", 380, sy - 40, -0.18, "#b0241b", 30);
      if (f.failed) {
        c.save(); c.fillStyle = "#b0241b"; c.font = "italic 16px Georgia, serif";
        wrap(c, clean(f.failed), 300, sy + 6, 190, 18, 3); c.restore();
      }
    } else if (f.state === "returned") {
      stampBox(c, String(m.noVerb === "Veto" ? "Vetoed" : m.noVerb || "Returned").toUpperCase(), 380, sy - 40, -0.18, "#1d3f8a", 30);
    }
    if (f.memoTex) f.memoTex.needsUpdate = true; else f.memoTex = canvasTex(cv);
  }
  // a fast, confident scrawl in blue-black ink, the same hand every time
  function signature(c, x, y, seed) {
    c.save();
    c.strokeStyle = SIGN_INK; c.lineCap = "round"; c.lineJoin = "round";
    for (const k of signStrokes(x, y, seed)) { c.lineWidth = k.w; c.beginPath(); k.p.forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.stroke(); }
    c.restore();
  }
  // the name, then the line under it: as points, for a pen to go along
  const SIGN_INK = "#1c2a6b";
  function signStrokes(x, y, seed) {
    let s = seed || 1;
    function r() { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }
    const A = [[x, y]], B = [];
    let px = x, py = y;
    for (let i = 0; i < 9; i++) {
      const nx = px + 18 + r() * 16, ny = y + (r() - 0.5) * 30, ay = py - 26 * r(), by = ny + 26 * r(), ax = px + 6, bx = nx - 8;
      for (let j = 1; j <= 8; j++) { const t = j / 8, u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; A.push([a * px + b * ax + d * bx + e * nx, a * py + b * ay + d * by + e * ny]); }
      px = nx; py = ny;
    }
    for (let j = 0; j <= 14; j++) { const t = j / 14, u = 1 - t; B.push([u * u * (x - 6) + 2 * u * t * (x + 110) + t * t * (px + 16), u * u * (y + 12) + 2 * u * t * (y + 24) + t * t * (y + 4)]); }
    return [{ w: 3.2, p: A }, { w: 2.2, p: B }];
  }
  /* THE PAGE UNDER THE HAND (city/president_signing.js): where a point of it is in the world, its canvas, and what to
     do when the ink (or the stamp) is on it. null: no page, no hand; it is simply signed. */
  function pageOf(f) {
    if (!CBZ.presSign || f.m.info || !ROOM.L || !ROOM.desk || !f.memoCv) return null;
    const L = ROOM.L, X = L.open.x + FW / 2, Z = L.open.z;
    return { strokes: signStrokes(56, MH - 82, strHash(f.m.id)), color: SIGN_INK, cv: f.memoCv, stamp: [380, MH - 110], reading: function () { return READ.f === f; },
      world: function (px, py, up) { return deskWorld(X + (px / MW - 0.5) * (FW - 0.014), BLOTTER_TOP + 0.0080 + (up || 0), Z + (py / MH - 0.5) * (FD - 0.014)); },
      wet: function () { if (f.memoTex) f.memoTex.needsUpdate = true; }, done: function () { f.ink = false; paintMemo(f); } };
  }

  // ---- folder meshes --------------------------------------------------------
  // letter-size: 23.5 x 31 cm, 1.2 cm thick with its papers
  const FW = 0.235, FD = 0.31, FT = 0.012;
  function closedMesh(f) {
    if (!f.coverTex) paintCover(f);
    const grp = new THREE.Group();
    box(grp, 0, FT / 2, 0, FW, FT, FD, KIND[kindOf(f.m)].cover);
    // the papers inside, a pale edge on the open side
    box(grp, 0.003, FT / 2, 0, FW - 0.004, FT - 0.004, FD - 0.008, 0xeeeae0);
    const lab = planeFlat(FW - 0.006, FD - 0.006, f.coverTex, true);
    lab.position.y = FT + 0.0006;
    grp.add(lab);
    return grp;
  }
  function openMesh(f) {
    if (!f.memoTex) paintMemo(f);
    if (!f.slipTex) paintSlip(f);
    const grp = new THREE.Group();
    box(grp, 0, 0.002, 0, FW * 2, 0.004, FD, KIND[kindOf(f.m)].cover);           // the spread cover
    box(grp, FW / 2, 0.0055, 0, FW - 0.012, 0.003, FD - 0.012, 0xeeeae0);         // the stack of pages
    const slip = planeFlat(FW - 0.02, FD - 0.02, f.slipTex, true);
    slip.position.set(-FW / 2, 0.0045, 0);
    grp.add(slip);
    const page = planeFlat(FW - 0.014, FD - 0.014, f.memoTex, true);
    page.position.set(FW / 2, 0.0075, 0);
    grp.add(page);
    return grp;
  }
  /* THE DAY'S FOLDERS, fanned at the left hand: the most urgent on top
     nearest the chair, each one under it showing its own door-side end, so
     every pending item is a thing you can put a finger on. An open one lies
     on the blotter; a decided one is filed away (gone from the desk). Each
     folder carries its tap target (f.tgt: world point + exact height). */
  const FAN = 0.075;
  function layoutFolders() {
    if (!ROOM.desk || !ROOM.L) return;
    for (let i = 0; i < M.folders.length; i++) {
      const f = M.folders[i];
      if (f.mesh) { disposeMesh(f.mesh); f.mesh = null; }
      f.tgt = null;
    }
    const L = ROOM.L;
    const pile = M.folders.filter(function (f) { return f.state === "closed" && !f.coming; }).sort(function (a, b) { return rank(a) - rank(b); });
    const n = pile.length;
    FOLDER_PARTS = [];
    for (let i = 0; i < n; i++) {
      const f = pile[i];
      const m = closedMesh(f);
      const fp = folderSlot(L, i, n, f.m.id);
      const zc = fp.z, y = fp.y;
      m.position.set(fp.x, fp.y, fp.z);
      m.rotation.y = fp.ry;
      FOLDER_PARTS.push(folderBox("folder pile", fp.x, fp.y, fp.z, FW, FT, FD, fp.ry));
      ROOM.desk.add(m); f.mesh = m;
      // the part of it you can see: all of the top one, the end of the others
      const az = i === n - 1 ? zc : zc - FD / 2 + FAN / 2;
      const w = deskWorld(L.pile.x, y + FT, az);
      if (w) f.tgt = { x: w.x, y: w.y, z: w.z, ay: w.y, ar: i === n - 1 ? 0.12 : 0.05, f: f };
    }
    for (let i = 0; i < M.folders.length; i++) {
      const f = M.folders[i];
      if (f.state !== "open" && !(READ.closing && READ.f === f)) continue;      // (the one he has just signed is still in front of him)
      const m = openMesh(f);
      m.position.set(L.open.x, BLOTTER_TOP, L.open.z);
      FOLDER_PARTS.push(folderBox("open folder", L.open.x, BLOTTER_TOP, L.open.z, FW * 2, 0.0095, FD, 0));
      ROOM.desk.add(m); f.mesh = m;
      const w = deskWorld(L.open.x + FW / 2, BLOTTER_TOP + 0.01, L.open.z);
      if (w) f.tgt = { x: w.x, y: w.y, z: w.z, ay: w.y, ar: 0.16, f: f };
    }
  }
  // where the i-th of n closed folders lies: fanned at the left hand, the top one nearest the chair
  function folderSlot(L, i, n, id) {
    const j = (h01(i, strHash(id), 311) - 0.5);
    return { x: L.pile.x + j * 0.02, y: i * (FT + 0.0008), z: L.pile.z - (n - 1 - i) * FAN, ry: j * 0.06 };
  }
  let FOLDER_PARTS = [];
  function folderBox(obj, x, y, z, w, h, d, ry) {
    const c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
    const hx = w / 2 * c + d / 2 * sn, hz = w / 2 * sn + d / 2 * c;
    return { obj: obj, min: [x - hx, y, z - hz], max: [x + hx, y + h, z + hz] };
  }
  function rank(f) { const k = kindOf(f.m); return k === "security" ? 3 : k === "economy" ? 2 : 1; }
  function deskWorld(lx, ly, lz) {
    if (!ROOM.desk) return null;
    const v = new THREE.Vector3(lx, ly, lz);
    ROOM.desk.updateMatrixWorld(true);
    ROOM.desk.localToWorld(v);
    return v;
  }

  // ============================================================
  //  §4  THE MATTERS ENGINE.
  //
  //  offer(matter) — matter = {
  //    id, who:{name, role}, via:"phone"|"aide"|"folder"|"any", topic,
  //    line,                      what the person says (phone/aide)
  //    memo?: {dept, subject, body:[...], rec}   what the page says (folder)
  //    kind?: "security"|"economy"|"people"        folder colour
  //    yes: {label, order?, run?(result), reply?}, no: {label, run?(), reply?},
  //    also?: [{id, label, run?(), reply?}]        a third answer between the two
  //    expires (seconds), ifIgnored?(), missedLine?, cant?(why)
  //  }
  // ============================================================
  const M = {
    seq: 0, phoneQ: [], ringing: null, ringT: 0, nextBurst: 0, onCall: null, lastCallEnd: -1e9,
    holdUntil: 0, missed: [], folders: [], folderDay: -1, aideQ: [], later: [],
    flags: {}, counts: { attacks: 0, protests: 0 }, morningDay: -1, approvalMorning: null,
    decisions: 0, wired: false,
  };

  function normalize(m) {
    if (!m || !m.who || !(m.line || m.memo)) return null;
    m.id = m.id || ("matter" + (++M.seq));
    m.topic = m.topic || "matter";
    m.via = m.via || "any";
    m.expires = (m.expires > 0) ? m.expires : 150;
    m.born = CLOCK;
    m.yes = m.yes || { label: "Approve" };
    m.no = m.no || { label: "Not now" };
    m.who = { name: String(m.who.name || "An aide"), role: m.who.role || "aide" };
    if (!m.kind) m.kind = /wall|cell|attack|raid|curfew|surge|martial|guard|crackdown|security|emergency/.test(m.topic) ? "security"
      : /tax|treasury|budget|police|economy|aid/.test(m.topic) ? "economy" : "people";
    if (!m.memo) m.memo = { dept: m.who.role, subject: m.topic, body: [m.line], rec: m.yes.label };
    if (!m.line) m.line = (m.memo.body || []).join(" ");
    return m;
  }
  function openIds() {
    const s = {};
    for (let i = 0; i < M.phoneQ.length; i++) s[M.phoneQ[i].id] = 1;
    for (let i = 0; i < M.aideQ.length; i++) s[M.aideQ[i].id] = 1;
    for (let i = 0; i < M.folders.length; i++) if (M.folders[i].state === "closed" || M.folders[i].state === "open") s[M.folders[i].m.id] = 1;
    if (M.ringing) s[M.ringing.id] = 1;
    if (M.onCall) s[M.onCall.id] = 1;
    if (AIDE.m) s[AIDE.m.id] = 1;
    return s;
  }
  function liveFolders() { let n = 0; for (let i = 0; i < M.folders.length; i++) if (M.folders[i].state === "closed" || M.folders[i].state === "open") n++; return n; }
  // WHO SITS IN THE CHAIRS DECIDES WHAT REACHES YOU (city/president_staff.js):
  // an empty chair calls nobody; without a Chief nobody makes up folders, so
  // it all comes down the phone; a loyal Chief screens (two folders at most,
  // nobody sour gets through); a good one lets everything in.
  function staffSays(m) {
    const PS = CBZ.presidentStaff;
    if (!PS || !PS.vacant) return { ok: true };
    const role = m.who.role;
    try {
      if (/^(chief|general|bureau|police|treasury|press)$/.test(role) && PS.vacant(role)) return { ok: false };
      const style = PS.chiefStyle ? PS.chiefStyle() : "normal";
      if (style === "none") return { ok: true, phone: m.via === "folder" || m.via === "any" };
      if (style === "screen" && !m.urgent) {
        if (PS.loyalty && /^(general|bureau|police|treasury)$/.test(role) && PS.loyalty(role) < 40) return { ok: false };
        if (m.via !== "phone" && liveFolders() >= 2) return { ok: false };
      }
    } catch (e) {}
    return { ok: true };
  }
  function offer(matter) {
    if (!seated()) return null;
    const m = normalize(matter);
    if (!m) return null;
    if (openIds()[m.id]) return m.id;
    const gate = staffSays(m);
    if (!gate.ok) return null;
    let via = gate.phone ? "phone" : m.via;
    if (via === "any") via = (m.urgent || m.expires < 60) ? "aide" : (liveFolders() < FOLDERS_MAX ? "folder" : "phone");
    if (via === "folder" && liveFolders() >= FOLDERS_MAX + 1) via = "phone";
    if (m.info && via !== "folder") return null;      // a paper to read is never a phone call: whoever sends it tries again
    m.channel = via;
    if (via === "folder") addFolder(m);
    else if (via === "aide") { if (m.now) M.aideQ.unshift(m); else M.aideQ.push(m); }
    else if (m.now) M.phoneQ.unshift(m);             // (they are fighting in the avenue: it does not wait its turn)
    else M.phoneQ.push(m);
    return m.id;
  }

  // the answers he has, in the order they are read: the first, whatever stands between, the last
  function answersOf(m, ok) { return (ok ? [{ id: "yes", label: clean(m.yes.label) }] : []).concat((m.also || []).map(function (c) { return { id: c.id, label: clean(c.label) }; }), [{ id: "no", label: clean(m.no.label) }]); }
  function alsoOf(m, id) { return (m.also || []).filter(function (c) { return c.id === id; })[0] || null; }
  // one decision, whatever channel carried it
  function decide(m, choice, source) {
    let r = { ok: true, why: "" };
    if (choice === "yes") {
      if (m.yes.order) r = press(m.yes.order);
      if (m.yes.run) { try { m.yes.run(r); } catch (e) {} }
    } else if (choice === "no") {
      if (m.no.run) { try { m.no.run(); } catch (e) {} }
    } else { const c = alsoOf(m, choice); if (c && c.run) { try { c.run(); } catch (e) {} } }
    M.decisions++;
    // the one political model hears the answer you gave the person who asked
    const PM = CBZ.politics;
    if (PM && typeof PM.act === "function") {
      try { PM.act("decision", { target: null, by: "president", ideology: null, institution: null, topic: m.topic, choice: choice, order: choice === "yes" ? (m.yes.order || null) : null, who: m.who.role }); } catch (e) {}
    }
    emit("decision", { source: source, topic: m.topic, choice: choice, order: choice === "yes" ? (m.yes.order || null) : null, ok: !!r.ok, who: m.who.name, id: m.id });
    return r;
  }
  function ignore(m, source) {
    lapse(m, source);
    if (source !== "folder" && m.topic !== "schedule") M.missed.push(m);
    trimMissed();
  }
  // the matter is decided without you: what ignoring it costs, once
  function lapse(m, source) {
    if (m.lapsed) return;
    m.lapsed = true;
    if (m.ifIgnored) { try { m.ifIgnored(); } catch (e) {} }
    emit("decision", { source: source || "phone", topic: m.topic, choice: "ignored", order: null, who: m.who.name, id: m.id });
  }
  function trimMissed() {
    while (M.missed.length > 6) { const o = M.missed.shift(); lapse(o, "phone"); }
  }
  /* A CALL THAT RANG OUT IS NOT DECIDED YET (owner: "the General was trying
     to call me ... I can't call back"). It waits CALLBACK_SECS for you to ring
     him back (city/phone_apps.js's call log, or the secretary putting him
     through); only then does it lapse and cost what ignoring it costs. A
     call missed on the desk is logged on the handset too: one call log. */
  const CALLBACK_SECS = 150;
  function missCall(m, logIt) {
    if (m.topic === "schedule") { ignore(m, "phone"); return; }
    m.lapsed = false; m.lapseAt = CLOCK + CALLBACK_SECS;
    if (M.missed.indexOf(m) < 0) M.missed.push(m);
    trimMissed();
    const Ap = CBZ.phoneApps;
    if (logIt && Ap && Ap.missed) {
      try { Ap.missed({ id: "desk:" + m.id, alt: m.who.role, name: speaker(m.who, false), role: ROLE_TITLE[m.who.role] || "", line: m.line, voicemail: m.voicemail || "" }); } catch (e) {}
    }
  }
  function waitingCalls() {
    const out = [];
    for (let i = 0; i < M.missed.length; i++) {
      const m = M.missed[i];
      if (!m.lapsed && m.lapseAt != null && CLOCK > m.lapseAt) lapse(m, "phone");
      if (!m.lapsed) out.push(m);
    }
    return out;
  }
  // "the caller says why, in his own words"
  const CANT = {
    general: "One problem, sir.", bureau: "Not yet, sir.", treasury: "I have to be straight with you.",
    police: "I'm sorry, sir. We can't do that right now.", chief: "It won't go through today.", whip: "Here's the problem.",
    press: "We can't, not today.", foreign: "I understand it may not be possible.", aide: "Sir, there's a problem.",
  };
  function cantLine(m, why) {
    if (m.cant) { try { return clean(m.cant(why)); } catch (e) {} }
    why = clean(why);
    if (!why) return "I can't do that today.";
    return (CANT[m.who.role] || "We've hit a problem, sir.") + " " + why;
  }

  // talk to a person (phone or face to face) and resolve the matter
  function converse(m, source, onDone) {
    HUSH.cut.delete(m);
    ++SAY_TOKEN;                         // a pending "clear the last reply" must not eat this conversation
    const phone = source === "phone";
    // on the speaker the voice comes out of the telephone on the desk, and he
    // says who he is: drawn at your hand, his words stood on the face of
    // whoever was next to you (page run 2026-12-22)
    // ("This is ...": a line that begins with a man's own name is taken for narration and dropped, systems/speech.js)
    const loud = phone && LINE.speaker && ROOM.phone ? deskVoice(m) : null;
    const who = loud || speaker(m.who, phone);
    const gate = m.yes.order ? btn(m.yes.order) : { ok: true };
    let line = (loud ? "This is " + loud.name + ". " : "") + clean(m.line), choices;
    choices = answersOf(m, gate.ok); if (!gate.ok) line += " " + cantLine(m, gate.why);
    // who is talking, in the world: the voice on the line, or the aide at the desk
    const by = loud || (phone ? "phone" : (AIDE.ped && !AIDE.ped.dead ? AIDE.ped : null));
    // the answers ride on the man who asked, or on the handset in your hand
    // (campaign_ui.js pins them in the verb registry: E, hold E, the wheel)
    const meta = by === "phone" ? { phone: true, at: phoneWorld() } : loud ? { at: phoneWorld() } : { actor: by };
    // A MATTER OF STATE IS A CINEMATIC DECISION (campaign_ui.js): the answers
    // round the d-pad, a bar running out. Silence lets it lapse (ignore()).
    if (m.topic !== "schedule" && (m.kind === "security" || m.urgent || /^(general|bureau|foreign)$/.test(m.who.role))) {
      meta.cinematic = true;
      if (m.wait > 0) meta.timeout = m.wait;                         // (a threat days away is not an eight-second question)
    }
    const UI = CBZ.campaignUI;
    if (!UI || !UI.say || !by) { ignore(m, source); if (onDone) onDone(null); return; }
    const tok0 = SAY_TOKEN;
    if (m.briefOnly) {
      const done = function () {
        if (tok0 !== SAY_TOKEN) return;
        M.later.push({ at: CLOCK + 3.2, fn: function () { if (tok0 === SAY_TOKEN) clearSay(); } });
        if (onDone) onDone("brief");
      };
      if (CBZ.sayThen) CBZ.sayThen(by, line, function (last) {
        if (tok0 !== SAY_TOKEN) return;
        if (loud && CBZ.speech) { try { CBZ.speech.say(loud, last, { secs: 4.4, force: true, important: true }); } catch (e) {} }   // (heard though the desk is behind you)
        else if (CBZ.citySay && by && typeof by === "object") { try { CBZ.citySay(by, last, "#e8e2cf", 4.4); } catch (e) {} }
        else { try { UI.say(who, last, [], meta); } catch (e) {} }
        done();
      });
      else {
        if (CBZ.citySay && by && typeof by === "object") { try { CBZ.citySay(by, line, "#e8e2cf", 4.4); } catch (e) {} }
        else { try { UI.say(who, line, [], meta); } catch (e) {} }
        done();
      }
      return;
    }
    const ask = function (last) {
      if (tok0 !== SAY_TOKEN) return;          // another conversation took over
      // Schedule reminders are invitations. The aide still moves on below
      // if unanswered, but a countdown would suggest an urgent decision.
      if (!meta.cinematic && meta.timeout == null) meta.timeout = m.topic === "schedule" ? false : 16;
      let pr = null, open = true;
      try { pr = UI.say(who, last, choices.map(function (c) { return Object.assign({ dir: c.id === "yes" ? "left" : c.id === "no" ? "right" : "up" }, c); }), meta); } catch (e) { pr = null; }
      if (!pr || !pr.then) { ignore(m, source); if (onDone) onDone(null); return; }
      pr.then(function (c) { open = false; answered(c); });
      M.later.push({ at: CLOCK + (meta.cinematic ? 40 : 24), fn: function () { if (open && tok0 === SAY_TOKEN) clearSay(); } });      // (the keys' own answers have no clock)
    };
    // he says it in breaths; the last one lands on the reply buttons
    if (CBZ.sayThen) CBZ.sayThen(by, line, ask); else ask(line);
    function answered(pick) {
      if (HUSH.cut.delete(m)) return;                  // (cut off by what came through the gate: he asks again when it is over)
      let reply = null;
      if (pick === "yes") {
        const r = decide(m, "yes", source);
        reply = r.ok ? (m.yes.reply || "Understood. It's done.") : cantLine(m, r.why);
      } else if (pick === "no") {
        decide(m, "no", source);
        reply = m.no.reply || "Understood, sir.";
      } else if (alsoOf(m, pick)) {
        decide(m, pick, source);
        reply = alsoOf(m, pick).reply || "Understood, sir.";
      } else {
        ignore(m, source);
      }
      if (reply) {
        try { UI.say(who, clean(reply), meta); } catch (e) {}
        const tok = ++SAY_TOKEN;
        M.later.push({ at: CLOCK + 3.4, fn: function () { if (tok === SAY_TOKEN) clearSay(); } });
      }
      if (onDone) onDone(pick);
    }
  }
  let SAY_TOKEN = 0;
  /* THEY ARE IN THE HOUSE, AND NOBODY TALKS ABOUT ANYTHING ELSE. The Chief of Staff went on about the riot captain and
     the networks while soldiers came through the door (page, r43/coup), and her words lay over the ones that mattered.
     From the moment the gate goes until the last of them is out the day stands still: whoever was speaking stops in the
     middle of the sentence, nothing rings, nobody comes in, and what was not said yet is said afterwards. */
  const HUSH = { on: false, cut: new Set() };
  function besieged() {
    try { if (CBZ.presJunta && CBZ.presJunta.inside && CBZ.presJunta.inside()) return true; } catch (e) {}
    // (and as long as he is on the run there is no day's business: city/presrun.js)
    try { if (CBZ.presRun && CBZ.presRun.on()) return true; } catch (e) {}
    try { return !!(CBZ.presStorm && CBZ.presStorm.active()); } catch (e) { return false; }
  }
  function tickHush(dt) {
    const on = besieged(), SP = CBZ.speech;
    if (on) {
      for (const L of [M.phoneQ, M.aideQ]) for (let i = 0; i < L.length; i++) L[i].born += dt;
      for (let i = 0; i < M.later.length; i++) M.later[i].at += dt;
      for (let i = 0; i < M.missed.length; i++) if (M.missed[i].lapseAt != null) M.missed[i].lapseAt += dt;
    }
    if (on === HUSH.on) return on;
    HUSH.on = on;
    if (!on) { if (AIDE.ped && !AIDE.ped.dead && AIDE.phase === "hush") aideOut(); return on; }
    ++SAY_TOKEN;
    const back = function (m, Q) { if (!m || m.visit || m.briefOnly || Q.indexOf(m) >= 0) return; HUSH.cut.add(m); Q.unshift(m); };
    if (M.ringing) { M.phoneQ.unshift(M.ringing); M.ringing = null; }
    if (M.onCall) { back(M.onCall, M.phoneQ); hangUp(); }
    // she stays where she stands: the corridor is no better
    if (AIDE.ped && AIDE.m && !AIDE.m.visit && AIDE.phase !== "hush") { if (AIDE.phase !== "talk" || AIDE.talking) back(AIDE.m, M.aideQ); AIDE.phase = "hush"; AIDE.talking = false; AIDE.m = null; holdAt(AIDE.ped, faceTo(AIDE.ped, player())); }
    if (SP && SP.stopAll) SP.stopAll();
    clearSay();
    return on;
  }
  // the telephone as somebody who speaks (systems/speech.js takes any thing with a place)
  function deskVoice(m) { return { name: speaker(m.who, false).split(",")[0], pos: phoneWorld(), headY: 0.12 }; }
  function clearSay() { const UI = CBZ.campaignUI; if (UI && UI.clearDialogue) { try { UI.clearDialogue(); } catch (e) {} } }

  // ============================================================
  //  §5  THE PHONE.
  // ============================================================
  function phoneWorld() {
    if (!ROOM.phone) return null;
    const v = new THREE.Vector3();
    ROOM.phone.getWorldPosition(v);
    return v;
  }
  function gap() { return M.phoneQ[0] && M.phoneQ[0].now ? 3 : CALL_GAP; }
  function tickPhone(dt) {
    // queue upkeep: a matter that waited past its life is decided without you
    for (let i = M.phoneQ.length - 1; i >= 0; i--) {
      const m = M.phoneQ[i];
      if (CLOCK - m.born > m.expires) { M.phoneQ.splice(i, 1); ignore(m, "phone"); }
    }
    const rec = ROOM.rec;
    if (M.ringing) {
      M.ringT += dt;
      if (M.ringT > RING_SECS) {
        const m = M.ringing;
        M.ringing = null; M.lastCallEnd = CLOCK;
        missCall(m, true);
      } else if (CLOCK >= M.nextBurst) {
        M.nextBurst = CLOCK + RING_PERIOD;
        ringBurst();
      }
    } else if (!M.onCall && M.phoneQ.length && rec && ROOM.phone && CLOCK - M.lastCallEnd >= gap() &&
               CLOCK >= M.holdUntil && inOffice(rec) && !READ.f && !AIDE.talking) {
      M.ringing = M.phoneQ.shift();
      M.ringT = 0; M.nextBurst = CLOCK + 0.2;
    }
    // the lamp and the rattle
    const on = !!M.ringing && (Math.floor(CLOCK * 2.5) % 2 === 0);
    if (ROOM.lamp) ROOM.lamp.material = (on || M.onCall) ? ROOM.lampOn : ROOM.lampOff;
    const hs = ROOM.handset;
    if (hs && hs.parent === ROOM.phone) {
      const burst = M.ringing && ((CLOCK - (M.nextBurst - RING_PERIOD)) < 1.1);
      if (burst) {
        hs.position.y = HS_Y + Math.abs(Math.sin(CLOCK * 55)) * 0.004;
        hs.rotation.z = Math.sin(CLOCK * 47) * 0.035;
      } else { hs.position.y = HS_Y; hs.rotation.z = 0; }
    }
    if (M.onCall) onTheLine(dt);
  }
  function answer() {
    const m = M.ringing;
    if (!m) return;
    M.ringing = null; M.onCall = m;
    if (CBZ.sfx) { try { CBZ.sfx("switch", { vol: 0.5 }); } catch (e) {} }
    liftHandset();
    converse(m, "phone", function () {
      M.later.push({ at: CLOCK + 3.0, fn: function () { hangUp(); } });
    });
  }
  // THE PHONE IN YOUR POCKET (city/phone.js). Away from the desk, the call
  // that is waiting rings the President's own phone instead: the same matter,
  // the same decide(), the same "he says why". In the office the desk keeps it.
  function cellCall() {
    if (!seated() || M.ringing || M.onCall || !M.phoneQ.length) return null;
    if (CLOCK - M.lastCallEnd < gap()) return null;
    const rec = ROOM.rec || office();
    if (rec && inOffice(rec)) return null;
    return cellFor(M.phoneQ.shift());
  }
  // ring him back from the handset's log: the matter he called about, if it
  // still stands (waiting after a missed call, or still queued to ring)
  function callBack(mid) {
    const w = waitingCalls();
    let m = null;
    for (let i = 0; i < w.length; i++) if (w[i].id === mid) m = w[i];
    if (m) M.missed.splice(M.missed.indexOf(m), 1);
    else for (let i = 0; i < M.phoneQ.length; i++) if (M.phoneQ[i].id === mid) { m = M.phoneQ.splice(i, 1)[0]; break; }
    if (!m) return null;
    return cellFor(m);
  }
  function cellFor(m) {
    const gate = m.yes.order ? btn(m.yes.order) : { ok: true };
    let line = clean(m.line);
    const choices = answersOf(m, gate.ok);
    if (!gate.ok) line += " " + cantLine(m, gate.why);
    let done = false;
    return {
      id: m.id, name: m.who.name, role: m.who.role, roleTitle: ROLE_TITLE[m.who.role] || "", title: speaker(m.who, false), line: line, choices: choices,
      answer: function (pick) {
        if (done) return null;
        done = true; M.lastCallEnd = CLOCK;
        if (pick === "yes") {
          const r = decide(m, "yes", "cell");
          return clean(r.ok ? (m.yes.reply || "Understood. It's done.") : cantLine(m, r.why));
        }
        const c = alsoOf(m, pick); if (c) { decide(m, pick, "cell"); return clean(c.reply || "Understood, sir."); }
        decide(m, "no", "cell");
        return clean(m.no.reply || "Understood, sir.");
      },
      // rang out, declined, or hung up on before an answer: it waits for a callback
      ignore: function () { if (done) return; done = true; M.lastCallEnd = CLOCK; missCall(m, false); },
    };
  }
  function hangUp() {
    M.onCall = null; M.lastCallEnd = CLOCK;
    const D = CBZ.deskHandset;
    if (D && D.phase()) D.back();                                    // (the click is his putting it down: liftHandset onHome)
    else if (LINE.speaker && CBZ.sfx) { try { CBZ.sfx("switch", { vol: 0.4 }); } catch (e) {} }
    LINE.speaker = false;
  }
  /* HE TAKES IT WITH HIS HAND, OR IT IS ON THE SPEAKER. Within reach of the
     phone (city/desk_handset.js asks his arm, from the chair or on his feet)
     his hand lifts the receiver to his ear and puts it back. From across the
     room it stays in its cradle, the red lamp on, and the caller talks out of
     the desk: a receiver used to fly to his ear from six metres off. */
  const LINE = { speaker: false, pull: 0 };
  const CORD = 1.35;                      // how far the cord lets him go from the phone
  function liftHandset() {
    const D = CBZ.deskHandset, hs = ROOM.handset, home = ROOM.handsetHome, root = ROOM.root, y = ROOM.rec ? ROOM.rec.floorY : 0;
    LINE.pull = 0;
    const free = function (x, z) { return clearLine({ x: x, z: z }, { x: x, z: z }, y, 0.3); };
    LINE.speaker = !(D && hs && home && root && D.take(hs, home, root, { free: free, onHome: function () { if (CBZ.sfx) { try { CBZ.sfx("switch", { vol: 0.4 }); } catch (e) {} } } }));
  }
  /* THE CORD HAS A LENGTH. It holds him by the desk; walk against it and he
     puts the receiver down, and whoever it is goes on over the speaker. */
  function onTheLine(dt) {
    const D = CBZ.deskHandset, Pp = player(), w = phoneWorld();
    if (!D || D.phase() !== "ear" || !Pp || !Pp.pos || !w) return;
    const dx = Pp.pos.x - w.x, dz = Pp.pos.z - w.z, d = Math.hypot(dx, dz);
    if (d <= CORD) { LINE.pull = Math.max(0, LINE.pull - dt); return; }
    Pp.pos.x = w.x + dx / d * CORD; Pp.pos.z = w.z + dz / d * CORD;
    if ((LINE.pull += dt) > 0.7) { LINE.pull = 0; LINE.speaker = true; D.back(); }
  }

  // A desk phone's electronic trill, synthesized: two tones alternating at
  // 20 Hz for a second, loud near the desk and gone at the far end of the
  // floor. No bank cue fits; audio.js exposes its context for exactly this.
  function ringBurst() {
    const ctx = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
    if (!ctx || ctx.state !== "running") return;
    const Pp = player(), w = phoneWorld();
    if (!Pp || !Pp.pos || !w) return;
    if (Math.abs(Pp.pos.y - w.y) > 3.5) return;
    const d = Math.hypot(Pp.pos.x - w.x, Pp.pos.z - w.z);
    const vol = 0.085 * Math.max(0, 1 - d / 34);
    if (vol < 0.004) return;
    try {
      const t = ctx.currentTime + 0.02 + d / 343;
      const osc = ctx.createOscillator(), gn = ctx.createGain(), lp = ctx.createBiquadFilter();
      osc.type = "square";
      lp.type = "lowpass"; lp.frequency.value = 3200;
      for (let i = 0; i < 20; i++) osc.frequency.setValueAtTime(i % 2 ? 1320 : 1060, t + i * 0.05);
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(vol, t + 0.02);
      gn.gain.setValueAtTime(vol, t + 0.96);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 1.02);
      osc.connect(lp); lp.connect(gn); gn.connect(CBZ.audioSfxBus(w.x, w.z));
      osc.start(t); osc.stop(t + 1.05);
    } catch (e) {}
  }

  // ============================================================
  //  §6  THE FOLDERS.
  // ============================================================
  function addFolder(m) {
    // An unsigned order can wait on the desk. Veto is a final refusal;
    // preserve authored alternatives on crises, bills and reports.
    if (!m.info && !m.noVerb && m.yes.label === "Sign" && m.no.label === "Send back") m.noVerb = "Veto";
    const f = { m: m, state: "closed", day: day(), mesh: null, blocked: null, failed: null };
    // (what is signed is carried off when the next one needs the place)
    for (let i = 0; i < M.folders.length && M.folders.length > FOLDERS_MAX; i++) { const q = M.folders[i]; if (q.state !== "closed" && q.state !== "open" && READ.f !== q) { dropFolder(q); M.folders.splice(i--, 1); } }
    M.folders.push(f);
    refreshBlocked(f);
    paintCover(f);
    // somebody carries it in (city/president_westwing.js): it is on the desk when he has laid it there
    if (CBZ.presWing && inOffice(ROOM.rec || office())) f.coming = !!CBZ.presWing.bring(f, function () { if (f.coming) { f.coming = false; if (M.folders.indexOf(f) >= 0) { refreshBlocked(f); layoutFolders(); } } });
    layoutFolders();
    return f;
  }
  function refreshBlocked(f) {
    const was = f.blocked;
    if (f.state !== "closed" && f.state !== "open") return;
    const gate = f.m.yes.order ? btn(f.m.yes.order) : { ok: true };
    f.blocked = gate.ok ? null : (cantLine(f.m, gate.why));
    if (was !== f.blocked && f.memoCv) paintMemo(f);
  }
  function topFolder() {
    let best = null;
    for (let i = 0; i < M.folders.length; i++) {
      const f = M.folders[i];
      if (f.state !== "closed" || f.coming) continue;
      if (!best || rank(f) > rank(best)) best = f;
    }
    return best;
  }
  function openFolder(f) {
    if (!f || READ.f || CBZ.presBookOpen) return;     // the briefing book is open on the blotter (city/president_book.js)
    refreshBlocked(f);
    f.state = "open"; f.coming = false;
    paintMemo(f);
    layoutFolders();
    if (CBZ.sfx) { try { CBZ.sfx("pickup", { vol: 0.35 }); } catch (e) {} }
    startReading(f);
    // TOUCH: the page's verbs (Sign / Veto / Put down) are on the desk dock
    // (deskVerbs below, drawn by city/president_game.js) the moment it opens
  }
  function signFolder() {
    const f = READ.f;
    if (!f || f.state !== "open") return;
    _btns = null;
    refreshBlocked(f);
    if (f.blocked) return;
    const r = decide(f.m, "yes", "folder");
    // a read-only folder (the pollster's) is filed, not signed
    f.state = f.m.info ? "filed" : "signed";
    f.failed = r.ok ? null : (r.why ? cantLine(f.m, r.why) : "That didn't go through, sir.");
    const page = pageOf(f), secs = page ? CBZ.presSign.pen(f, page) : 0; f.ink = secs > 0;
    paintMemo(f);
    if (!f.ink && CBZ.sfx) { try { CBZ.sfx("key", { vol: 0.35 }); } catch (e) {} }
    closeLater(f, secs);
  }
  function returnFolder() {
    const f = READ.f;
    if (!f || f.state !== "open" || f.m.info || f.blocked) return;
    decide(f.m, "no", "folder");
    f.state = "returned";
    const page = pageOf(f), secs = page ? CBZ.presSign.stamp(f, page) : 0; f.ink = secs > 0;
    paintMemo(f);
    closeLater(f, secs);
  }
  function shutFolder() {       // close it back onto the pile, undecided
    const f = READ.f;
    if (!f || f.state !== "open") return;
    f.state = "closed";
    endReading(false);
    layoutFolders();
  }
  function closeLater(f, secs) {
    READ.closing = true;
    M.later.push({ at: CLOCK + 1.5 + (secs || 0) * 0.6, fn: function () {
      if (READ.f === f) endReading(false);
      paintCover(f);
      layoutFolders();
      if (CBZ.presWing) CBZ.presWing.signed(f.m, f.state);             // (it lies there until it is fetched)
    } });
  }
  // the day's close: whatever was never signed is its own consequence
  function closeFolderDay() {
    const keep = [];
    for (let i = 0; i < M.folders.length; i++) {
      const f = M.folders[i];
      if (f.state === "closed" || f.state === "open") {
        if (READ.f === f) endReading(true);
        ignore(f.m, "folder");
        M.flags.unsigned = (M.flags.unsigned | 0) + 1;
      }
      dropFolder(f);
    }
    M.folders = keep;
    layoutFolders();
  }
  /* NO LONGER HIS DESK. The pile is taken away and nothing rings for him: it is not "left unsigned" (closeFolderDay), nobody
     asks him any more. Whoever holds the office again finds the day's pile there (issueFolders). */
  function clearDesk() {
    if (READ.f) endReading(true);
    for (let i = 0; i < M.folders.length; i++) dropFolder(M.folders[i]);
    M.folders = []; M.folderDay = null; layoutFolders();
    M.phoneQ.length = 0; M.aideQ.length = 0; M.ringing = null; if (M.missed) M.missed.length = 0;
  }
  function dropFolder(f) {
    if (f.mesh) { disposeMesh(f.mesh); f.mesh = null; }
    for (const k of ["coverTex", "slipTex", "memoTex"]) if (f[k]) { try { f[k].dispose(); } catch (e) {} }
  }

  // ---- reading: the camera leans over the page ------------------------------
  const READ = { f: null, t: 0, fpsWas: false, closing: false };
  function startReading(f) {
    READ.f = f; READ.t = 0; READ.closing = false;
    CBZ.presFolderOpen = true;
    if (!CBZ.touchMode && document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    const L = ROOM.L;
    // over the memo page (the right leaf of the spread), close enough to read
    const page = deskWorld(L.open.x + FW / 2 - 0.01, BLOTTER_TOP, L.open.z);
    const eye = deskWorld(L.open.x + FW / 2 - 0.01, BLOTTER_TOP + 0.40, L.open.z + 0.17);
    if (!page || !eye || !CBZ.cinePlay) return;     // no director: the page is still on the desk to be read
    let busy = false;
    try { busy = CBZ.cineBusy && CBZ.cineBusy(); } catch (e) {}
    if (busy) return;
    READ.fpsWas = !!(CBZ.fpsActive && CBZ.fpsActive());
    READ.cine = CBZ.cinePlay([{ cam: { pos: { x: eye.x, y: eye.y, z: eye.z }, look: { x: page.x, y: page.y, z: page.z } }, dur: 1e9 }],
      {}, function () {
        READ.cine = false;
        if (READ.fpsWas && CBZ.setFPS) { try { CBZ.setFPS(true); } catch (e) {} }
        // the scene ended from outside (death, mode change): put the folder down
        if (READ.f && READ.f.state === "open") { READ.f.state = "closed"; READ.f = null; CBZ.presFolderOpen = false; layoutFolders(); }
      }, { keepBody: true });     // he reads it in his chair (moves_posture.js keeps the seat)
  }
  function endReading(quiet) {
    const f = READ.f;
    READ.f = null; READ.closing = false; CBZ.presFolderOpen = false;
    if (READ.cine && CBZ.cineAbort) { READ.cine = false; try { CBZ.cineAbort(); } catch (e) {} }
    if (f && f.state === "open" && quiet) f.state = "closed";
  }

  // ============================================================
  //  §7  PEOPLE WHO WALK IN, and the secretary at the door.
  // ============================================================
  /* THE DOOR, AND THE WAY THROUGH IT. People come in at the office's staff
     door and go out the same way, through the leaf (systems/bodydoors.js
     opens it in front of them and shuts it behind them) into the outer
     office. Nobody appears or disappears inside the room any more:
       OWNER (2026-10-14): "There's a guy who starts on my left, says 'three
       folders on your desk, sir', and then he disappears ... They need to
       walk out of the room."
     That was two pops. The Chief standing at his spot was taken out of the
     world the instant the Chief's own visit began (president_staff.js), and
     the visitor who walked in was conjured 2.5 m inside the door and
     unposted when he got back there (or after 25 s, or 7 s stuck, wherever
     he stood). Now a visitor is posted in the OUTER office and walks in;
     the Chief, when the visit is his, is the Chief who is already in the
     room (president_staff.js lend()); and everybody leaves through
     CBZ.leave (systems/leave.js): the route below, then removed only when
     nobody can see him. */
  function doorway() {
    const rec = ROOM.rec, L = ROOM.L;
    if (!rec || !L) return null;
    const lm = rec.landmarks;
    const inside = toWorld(rec, L.aideSpawn.x, L.aideSpawn.z);
    const door = lm.arrivalPortal ? { x: lm.arrivalPortal.x, z: lm.arrivalPortal.z } : toWorld(rec, 0, -0.4);
    // out = through the leaf, away from the room
    let ox = door.x - inside.x, oz = door.z - inside.z;
    const l = Math.hypot(ox, oz);
    if (l < 0.3) { ox = -rec.approach.nx; oz = -rec.approach.nz; } else { ox /= l; oz /= l; }
    return {
      inside: inside, door: door, ox: ox, oz: oz,
      out1: { x: door.x + ox * 1.6, z: door.z + oz * 1.6 },
      out2: { x: door.x + ox * 3.6, z: door.z + oz * 3.6 },
    };
  }
  // the lane round the sofas (interior_programs.js publishes it): the aisle
  // points that lie between `from` and `to`, nearest first
  function aisle(from, to) {
    const rec = ROOM.rec || office(), lm = rec && rec.landmarks;
    if (!lm || !lm.staffAisle0 || !lm.staffAisle1 || !from || !to) return [];
    const A = [lm.staffAisle0, lm.staffAisle1];
    const d = function (q, s) { return Math.hypot(q.x - s.x, q.z - s.z); };
    const fwd = d(from, A[0]) <= d(from, A[1]) ? A : A.slice().reverse();
    const out = [];
    for (let i = 0; i < fwd.length; i++) if (d(fwd[i], to) < d(from, to) + 0.5) out.push({ x: fwd[i].x, z: fwd[i].z });
    return out;
  }
  // in: from the outer office, through the door, round the sofas, to `to`
  function entryRoute(to) {
    const D = doorway();
    if (!D) return [{ x: to.x, z: to.z }];
    let A = aisle(D.inside, to);
    const lane = laneCorner(A[A.length - 1], to);
    // a lane that leaves the aisle before its far end: turn off there
    if (lane.length && A.length > 1 && between(lane[0], A[0], A[A.length - 1])) A = [A[0]];
    return [{ x: D.out1.x, z: D.out1.z }, { x: D.door.x, z: D.door.z, door: true }, { x: D.inside.x, z: D.inside.z }]
      .concat(A).concat(lane).concat([{ x: to.x, z: to.z }]);
  }
  // out: from where he stands, round the sofas, through the door, on into the outer office
  function exitRoute(from) {
    const D = doorway();
    if (!D) return null;
    const A = aisle(from, D.inside);
    return laneCorner(A[0], from).reverse().concat(A).concat([{ x: D.inside.x, z: D.inside.z }, { x: D.door.x, z: D.door.z, door: true },
      { x: D.out1.x, z: D.out1.z }, { x: D.out2.x, z: D.out2.z }]);
  }
  /* DOWN THE SIDE OF THE ROOM, NOT ACROSS THE TABLE. The aisle crosses the
     room between the sofas' far ends and the fireside armchairs; from its end
     a straight line to the desk cut across the coffee table between the sofas
     (measured: the Chief of Staff stopped against it 6 m from the desk, never
     close enough to speak, and walked out again). The corner keeps the aisle
     point's place across the room and takes the desk end's depth: he walks
     down the lane outside the sofa, then across to the desk. */
  function laneCorner(a, to) {
    const rec = ROOM.rec || office();
    if (!a || !to || !rec || !rec.approach) return [];
    const la = toLocal(rec, a.x, a.z), lt = toLocal(rec, to.x, to.z);
    if (Math.abs(la.z - lt.z) < 1.0) return [];
    const y = rec.floorY;
    const near = colsNear(Math.min(a.x, to.x) - 6, Math.max(a.x, to.x) + 6, Math.min(a.z, to.z) - 6, Math.max(a.z, to.z) + 6);
    if (clearLine(a, to, y, 0.5, near)) return [];
    // a lane down the room clear of the furniture: along the aisle to it, down
    // it, across to the desk; the lane's first corner may sit a little into
    // the room from the aisle (past an armchair or a planter at its end).
    // Lanes with room for a walking body (0.5 m, peds.js's own radius) first,
    // then a tight squeeze (0.36 m) before giving up.
    const dir = lt.z > la.z ? 1 : -1;
    for (const R of [0.5, 0.36]) {
      for (let k = 0; k <= 14; k++) for (const s of k ? [1, -1] : [1]) for (let j = 0; j <= 6; j++) {
        const lx = lt.x + s * k * 0.25, bz = la.z + dir * j * 0.3;
        if ((lt.z - bz) * dir < 0.6) break;
        const b = toWorld(rec, lx, bz), c = toWorld(rec, lx, lt.z);
        if (clearLine(a, b, y, R, near) && clearLine(b, c, y, R, near) && clearLine(c, to, y, R, near)) {
          return [{ x: b.x, z: b.z }, { x: c.x, z: c.z }];
        }
      }
    }
    return [];
  }
  function between(p, a, b) {
    const ux = b.x - a.x, uz = b.z - a.z, L2 = ux * ux + uz * uz || 1e-9;
    const t = ((p.x - a.x) * ux + (p.z - a.z) * uz) / L2;
    return t > 0.02 && t < 0.98;
  }
  // nothing a body would walk into between p and q (colliders on this floor, R metres either side)
  // (`list`: the boxes of one room, for a search that asks a hundred times:
  // the city has 120,000 of them and every ask walked them all)
  /* THE GRID KNOWS WHAT STANDS THERE (systems/physics.js collidersNearOrdered: the same boxes in the same order as a walk of
     them all). Every plan of a floor walked the whole list, up to four times a leg. (Six thousand boxes stood round the
     Mansion on a phone in the storm, r74: this was not what that cost.) */
  const _box = [];
  function boxesIn(x0, x1, z0, z1) { return CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 0.01, _box) : CBZ.colliders || []; }
  function colsNear(x0, x1, z0, z1) {
    const C = boxesIn(x0, x1, z0, z1), out = [];
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (c && c.maxX > x0 && c.minX < x1 && c.maxZ > z0 && c.minZ < z1) out.push(c); }
    return out;
  }
  function clearLine(p, q, y, R, list) {
    R = R || 0.36;
    const C = list || boxesIn(Math.min(p.x, q.x) - R, Math.max(p.x, q.x) + R, Math.min(p.z, q.z) - R, Math.max(p.z, q.z) + R);
    const ux = q.x - p.x, uz = q.z - p.z, L2 = ux * ux + uz * uz || 1e-9;
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c._bd || c.maxX < Math.min(p.x, q.x) - R || c.minX > Math.max(p.x, q.x) + R || c.maxZ < Math.min(p.z, q.z) - R || c.minZ > Math.max(p.z, q.z) + R) continue;
      const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
      if (y1 < y + 0.2 || y0 > y + 1.7) continue;
      // the box against the swept disc: sample the line
      const n = Math.max(2, Math.ceil(Math.sqrt(L2) / 0.2));
      for (let k = 0; k <= n; k++) {
        const x = p.x + ux * k / n, z = p.z + uz * k / n;
        if (x > c.minX - R && x < c.maxX + R && z > c.minZ - R && z < c.maxZ + R) return false;
      }
    }
    return true;
  }
  // he walks out; he leaves the world when nobody can see him (systems/leave.js)
  function walkOut(ped, tag) {
    if (!ped || ped.dead) return false;
    ped._iOnly = true;
    if (CBZ.leave && CBZ.leave.go) {
      // in this room: out by its door; anywhere else: the leave layer's own way
      const rec = ROOM.rec, A = rec && rec.approach;
      let here = false;
      if (A && ped.pos && Math.abs((ped.pos.y || 0) - rec.floorY) < 2.2) {
        const l = toLocal(rec, ped.pos.x, ped.pos.z);
        here = l.z > -0.5 && l.z < A.depth + 0.5 && Math.abs(l.x) < A.span / 2 + 0.5;
      }
      const route = here ? exitRoute(ped.pos) : null;
      if (CBZ.leave.go(ped, { route: route, tag: tag || "presoffice", remove: unpost, walk: route ? leaveWalk : undefined, hold: route ? leaveHold : undefined })) return true;
    }
    // no leave layer in this build: only out of sight, never in it
    if (!CBZ.leave) unpost(ped);
    return false;
  }

  /* ============================================================
     THE WALK THROUGH THE HOUSE. One body, from where it stands to anywhere
     else on the estate, on its own feet: the storey's real plan (an A* over
     the colliders of that floor, shut doors open to him), the building's own
     stairs between storeys (systems/stairs.js route), the grounds. Nobody is
     carried and nobody appears at the other end. The Vice President's day
     (president_staff.js) and everybody you send for (§7b) walk on this.
       walkHouse(ped, {x,y,z}, {done(ok), tag, speed})  walkBusy  walkCancel
     ============================================================ */
  const CELL = 0.3, PLAN_R = 0.36, PLAN_MAX = 60000;
  function inBox(c, x, z, R) {
    if (x <= c.minX - R || x >= c.maxX + R || z <= c.minZ - R || z >= c.maxZ + R) return false;
    if (c.yaw && c.hw != null) {                                  // a turned box (the oval's own walls)
      const co = Math.cos(c.yaw), si = Math.sin(c.yaw), dx = x - c.cx, dz = z - c.cz;
      return Math.abs(dx * co - dz * si) < c.hw + R && Math.abs(dx * si + dz * co) < c.hd + R;
    }
    return true;
  }
  // the way across one storey, or null; the points where it goes through a door say so
  // (`body` metres of clearance: a man is half a metre to the mover, so the
  // first ask leaves him that; a tight doorway is asked for again closer)
  function planFloor(a, b, y, margin, body, slack) {
    const m = margin || 7, PR = body || PLAN_R;
    const x0 = Math.min(a.x, b.x) - m, x1 = Math.max(a.x, b.x) + m, z0 = Math.min(a.z, b.z) - m, z1 = Math.max(a.z, b.z) + m;
    const cell = (x1 - x0) * (z1 - z0) / (CELL * CELL) > PLAN_MAX ? 0.5 : CELL;
    const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, N = nx * nz;
    if (N > PLAN_MAX * 2) return null;
    const wall = new Uint8Array(N), C = boxesIn(x0, x1, z0, z1), front = frontDoors(x0, x1, z0, z1);
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.maxX < x0 || c.minX > x1 || c.maxZ < z0 || c.minZ > z1) continue;
      const lo = c.y0 != null ? c.y0 : -1e9, hi = c.y1 != null ? c.y1 : 1e9;
      if (hi < y + 0.3 || lo > y + 1.6) continue;
      // (a leaf is a few centimetres thick: it still has to land on a cell)
      // (and one that is swinging has a box of its own, systems/doorleaf.js: read as a wall, a half open door was no door)
      const door = c._bd || c.doorLeaf || front.has(c) ? 2 : 1, R = door === 2 ? cell * 0.56 : PR;
      const ax = Math.max(0, Math.floor((c.minX - R - x0) / cell)), bx = Math.min(nx - 1, Math.ceil((c.maxX + R - x0) / cell));
      const az = Math.max(0, Math.floor((c.minZ - R - z0) / cell)), bz = Math.min(nz - 1, Math.ceil((c.maxZ + R - z0) / cell));
      for (let j = az; j <= bz; j++) for (let k = ax; k <= bx; k++) {
        const q = j * nx + k;
        if (wall[q] === 1) continue;
        if (inBox(c, x0 + k * cell, z0 + j * cell, R)) wall[q] = door;
      }
    }
    // the cars standing on the court, the drive, the street (they are not colliders), as long as they are
    {
      const CC = CBZ.cityCars || [];
      for (let i = 0; i < CC.length; i++) {
        const c = CC[i];
        if (!c || !c.pos || (y >= 1 && Math.abs((c.pos.y || 0) - y) > 1.6) || c.pos.x < x0 - 4 || c.pos.x > x1 + 4 || c.pos.z < z0 - 4 || c.pos.z > z1 + 4) continue;
        const h = c.heading || 0, sn = Math.sin(h), cs = Math.cos(h), D = c._visualDims || c.dims || {}, HW = Math.max(1.05, (D.width || 0) / 2) + PR, HL = Math.max(2.7, (D.length || 0) / 2) + PR, far = Math.hypot(HW, HL);
        const ax = Math.max(0, Math.floor((c.pos.x - far - x0) / cell)), bx = Math.min(nx - 1, Math.ceil((c.pos.x + far - x0) / cell));
        const az = Math.max(0, Math.floor((c.pos.z - far - z0) / cell)), bz = Math.min(nz - 1, Math.ceil((c.pos.z + far - z0) / cell));
        for (let j = az; j <= bz; j++) for (let k = ax; k <= bx; k++) { const dx = x0 + k * cell - c.pos.x, dz = z0 + j * cell - c.pos.z; if (Math.abs(dx * cs - dz * sn) < HW && Math.abs(dx * sn + dz * cs) < HL) wall[j * nx + k] = 1; }
      }
    }
    // (a floor above the ground ends where its slab ends: a storey is not walked off)
    const G = y > 1.2 && CBZ.groundAt ? CBZ.groundAt : null, seen = G ? new Int8Array(N) : null;
    const floorAt = function (q) {
      if (!G) return true;
      if (!seen[q]) { let g0 = -1e9; try { g0 = G(x0 + (q % nx) * cell, z0 + ((q / nx) | 0) * cell, y + 0.4); } catch (e) {} seen[q] = Math.abs(g0 - y) < 0.5 ? 1 : -1; }
      return seen[q] > 0;
    };
    const cellOf = function (p) { return clampI(Math.round((p.z - z0) / cell), nz) * nx + clampI(Math.round((p.x - x0) / cell), nx); };
    const free = function (q) { return wall[q] !== 1 && floorAt(q); };
    const near = function (q) {
      if (free(q)) return q;
      const qx = q % nx, qz = (q / nx) | 0;
      for (let r = 1; r <= 8; r++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        if (Math.max(Math.abs(j), Math.abs(k)) !== r) continue;
        const px = qx + k, pz = qz + j;
        if (px >= 0 && pz >= 0 && px < nx && pz < nz && free(pz * nx + px)) return pz * nx + px;
      }
      return -1;
    };
    const s = near(cellOf(a)), t = near(cellOf(b));
    if (s < 0 || t < 0) return null;
    // the end has to be a place he can stand, not the other side of a wall from one
    if (Math.hypot(x0 + (t % nx) * cell - b.x, z0 + ((t / nx) | 0) * cell - b.z) > (slack || 1.1)) return null;
    // A* on eight neighbours, no cutting a corner
    const g0 = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), heap = [], tx = t % nx, tz = (t / nx) | 0;
    const h = function (q) { const dx = Math.abs(q % nx - tx), dz = Math.abs(((q / nx) | 0) - tz); return dx + dz - 0.586 * Math.min(dx, dz); };
    const push = function (q, f) { let i = heap.length; heap.push([f, q]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; const w = heap[p]; heap[p] = heap[i]; heap[i] = w; i = p; } };
    const pop = function () {
      const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; const w = heap[c]; heap[c] = heap[i]; heap[i] = w; i = c; } }
      return top[1];
    };
    g0[s] = 0; push(s, h(s));
    let found = false;
    while (heap.length) {
      const q = pop();
      if (q === t) { found = true; break; }
      const qx = q % nx, qz = (q / nx) | 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        if (!j && !k) continue;
        const px = qx + k, pz = qz + j;
        if (px < 0 || pz < 0 || px >= nx || pz >= nz) continue;
        const p = pz * nx + px;
        if (!free(p) || (j && k && (!free(qz * nx + px) || !free(pz * nx + qx)))) continue;
        const c = g0[q] + (j && k ? 1.414 : 1);
        if (c < g0[p] - 1e-4) { g0[p] = c; from[p] = q; push(p, c + h(p)); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let q = t; q >= 0; q = from[q]) cells.push(q);
    cells.reverse();
    // straighten it: a leg runs until something solid stands in it; a door is always its own point
    const P2 = function (q) { return { x: x0 + (q % nx) * cell, z: z0 + ((q / nx) | 0) * cell }; };
    const open = function (qa, qb) {
      const A = P2(qa), B = P2(qb), n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / (cell * 0.7)));
      for (let i = 1; i < n; i++) {
        const c = clampI(Math.round((A.z + (B.z - A.z) * i / n - z0) / cell), nz) * nx + clampI(Math.round((A.x + (B.x - A.x) * i / n - x0) / cell), nx);
        if (wall[c] !== 0 || !floorAt(c)) return false;
      }
      return true;
    };
    const out = [];
    let i = 0;
    while (i < cells.length - 1) {
      if (wall[cells[i]] === 2) {                                 // in a doorway: its middle, then on out of it
        let j = i; while (j < cells.length - 1 && wall[cells[j]] === 2) j++;
        out.push(Object.assign(P2(cells[(i + j) >> 1]), { door: true }));
        i = j; out.push(P2(cells[i]));
        continue;
      }
      let j = i + 1;
      for (let k = Math.min(cells.length - 1, i + 200); k > i; k--) if (wall[cells[k]] !== 2 && open(cells[i], cells[k])) { j = k; break; }
      if (wall[cells[j]] !== 2) out.push(P2(cells[j]));
      i = j;
    }
    out.push({ x: b.x, z: b.z });
    return out;
  }
  // the buildings' own front doors (buildings.js): they swing for a body in
  // the doorway, near the player only; for one of ours, wherever he is
  function frontDoors(x0, x1, z0, z1) {
    const s = new Set(), L = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : [];
    for (let i = 0; i < L.length; i++) { const d = L[i]; if (d && d.col && d.wx > x0 && d.wx < x1 && d.wz > z0 && d.wz < z1) s.add(d.col); }
    return s;
  }
  function pushFront(x, z, y, r) {
    const L = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : [];
    // (a door up in a building, the balcony's, knows its own height. HOUSE DOORS TOO: the
    // dressed wing has one, and they were left out here because such a door opens by
    // itself for whoever stands in it. Only near the player, though: further off than
    // forty metres nobody looks at a shut door (buildings.js), so with the President out
    // on the court nobody ever came out of the West Wing: his Vice President stood
    // behind it until the oath was over.)
    for (let i = 0; i < L.length; i++) { const d = L[i]; if (d && !d.demolished && (d.doorY != null ? Math.abs(d.doorY - 1.5 - y) < 1.2 : y < 1.6) && Math.abs(d.wx - x) < r && Math.abs(d.wz - z) < r) { d.open = true; d.hold = Math.max(d.hold || 0, 1.6); } }
  }
  function clampI(v, n) { return v < 0 ? 0 : v > n - 1 ? n - 1 : v; }
  // the whole way: floor, stairs, floor. Every point carries its height.
  function houseRoute(a, b, deep) {
    const ay = a.y || 0, by = b.y || 0;
    const leg = function (p, q, y) {
      const long = function (W) { let d = 0, c = p; for (const w of W) { d += Math.hypot(w.x - c.x, w.z - c.z); c = w; } return d; };
      // (with his elbows out he found no gap between the sofa and the table, and went out into the corridor, round the
      // room and in again by the other door: a long way round is looked at once more with the elbows in)
      let thin = false, L0 = planFloor(p, q, y, 7, 0.46); const l0 = L0 ? long(L0) : 0, straight = Math.hypot(p.x - q.x, p.z - q.z);
      if (L0 && l0 > straight * 1.5 + 3) { const L1 = planFloor(p, q, y, 7, 0.34); if (L1 && long(L1) < l0 * 0.75) { L0 = L1; thin = true; } }
      if (!L0) { L0 = planFloor(p, q, y, 7, 0.34); thin = !!L0; }
      const L = L0 || planFloor(p, q, y, 22, 0.4) || planFloor(p, q, y, 45, 0.34) ||
        (Math.hypot(p.x - q.x, p.z - q.z) < 2.5 ? [{ x: q.x, z: q.z }] : null);
      return L ? L.map(function (w) { return { x: w.x, z: w.z, y: y, door: !!w.door, thin: thin }; }) : null;
    };
    // FROM ONE BUILDING TO ANOTHER (his office to your balcony, the Oval to
    // the Situation Room, the gate to the wing): out by its front door, over
    // the grounds, in by the other's. One plan over the whole estate would be
    // a long search, and every leg of this one is a short one.
    if (!deep) {
      const A = houseOf(a), B = houseOf(b);
      if (A !== B) {
        const o1 = A ? frontStep(A) : null, o2 = B ? frontStep(B) : null;
        if ((A && !o1) || (B && !o2)) return null;
        const r1 = A ? houseRoute(a, o1, true) : [], r3 = B ? houseRoute(o2, b, true) : null;
        if (!r1 || (B && !r3)) return null;
        return r1.concat(outsideRoute(o1 || a, o2 || b), r3 || []);
      }
    }
    if (Math.abs(ay - by) < 0.9) return leg(a, b, by);
    let R = null;
    try { R = CBZ.stairs && CBZ.stairs.route ? CBZ.stairs.route({ x: a.x, y: ay, z: a.z }, { x: b.x, y: by, z: b.z }) : null; } catch (e) { R = null; }
    if (!R || !R.length) return null;
    const out = [];
    let cur = { x: a.x, y: ay, z: a.z };
    for (let i = 0; i < R.length; i++) {
      const w = R[i];
      // a hop along one floor is planned round its walls; a flight is walked as it is
      if (Math.abs(w.y - cur.y) < 0.12 && Math.hypot(w.x - cur.x, w.z - cur.z) > 1.0) { const L = leg(cur, w, w.y); if (!L) return null; for (let k = 0; k < L.length; k++) out.push(L[k]); }
      else out.push({ x: w.x, z: w.z, y: w.y, stair: true });
      cur = w;
    }
    return out;
  }
  /* A PLANNED LEG IS WALKED STRAIGHT. The plan above already went round the
     walls, so the legs are move orders (city/peds.js THE MOVE-ORDER SEAM, the
     Secret Service's own walk): the motor carries its pace through a corner.
     A `path` handed to the street mover instead was steered a second time by
     its wall kernel (measured: the Vice President swayed on one spot between
     his desk and a chair for twenty seconds) and paused at every point. */
  const PACE_IN = 1.65, PACE_OUT = 2.3;
  function stride(p, x, z, leg, speed, hold) {
    let o = p.moveOrder;
    if (!o) o = p.moveOrder = { x: 0, z: 0, speed: 0, stop: 0.25, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed || PACE_IN; o.stop = 0.25; o.face = null; o.strafe = false; o.vffX = 0; o.vffZ = 0; o.leg = !!leg;
    o.t = (CBZ.now || 0) + (hold || 0);
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.controlled = true; p.staffPost = null; p.path = null; p.finalGoal = null; p.pause = 0; p.state = "walk";
  }
  const leaveWalk = function (b, x, z) { stride(b, x, z, true, (b.pos.y || 0) > 2 ? PACE_IN : PACE_OUT, 300); };
  const leaveHold = function (b, face) { holdAt(b, face); };
  const WALKERS = [];                 // { p, pts, i, to, stuck, best, plans, t, o }
  function walkerOf(p) { for (let i = 0; i < WALKERS.length; i++) if (WALKERS[i].p === p) return WALKERS[i]; return null; }
  function walkHouse(p, to, o) {
    if (!p || p.dead || !p.pos) return false;
    walkCancel(p);
    const pts = to.pts ? to.pts.slice() : houseRoute(p.pos, to);
    if (!pts) { if (o && o.done) o.done(false); return false; }
    WALKERS.push({ p: p, pts: pts, i: 0, to: { x: to.x, y: to.y || 0, z: to.z }, stuck: 0, best: Infinity, plans: 0, t: 0, o: o || {} });
    p.controlled = true; p.staffPost = null;
    return true;
  }
  // the next place on his way that is out of the doorway he is stuck in, if nobody sees him go from here to there
  function pastIt(w, p) {
    const L = CBZ.leave; if (!L || !L.unseen || (w.past || 0) >= 3 || !L.unseen(p.pos)) return null;
    let k = Math.min(w.i, w.i0 == null ? w.i : w.i0); for (let i = k; i < k + 3 && i < w.pts.length; i++) if (w.pts[i].door) { k = i + 1; break; }      // (past the door, not back before it)
    for (let i = k; i < w.pts.length; i++) { const q = w.pts[i], d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z); if (d > 9) return null; if (q.door || q.stair || d < 1.2) continue; if (!L.unseen({ x: q.x, y: q.y || 0, z: q.z })) return null; w.i = i; return q; }
    return null;
  }
  // (for whoever wants to know why somebody stands still: the film tools)
  function walkInfo(p) { const w = walkerOf(p); return w ? { i: w.i, n: w.pts.length, at: w.pts[w.i] || null, next: w.pts[w.i + 1] || null, stuck: +w.stuck.toFixed(1), looks: w.plans, past: w.past || 0 } : null; }
  /* ONE WAY IS LOOKED FOR AT A TIME, whoever asks: the walkers here, the guards (protection.js), the people who have broken in
     (president_storm.js). Each kept its own watch, and in the storm the three of them asked in the same frame. */
  let _planAt = 0;
  function mayPlan() { const t = (CBZ.now || 0) / 1000; if (t < _planAt && _planAt - t < 1) return false; _planAt = t + 0.24; return true; }
  function walkCancel(p) { for (let i = WALKERS.length - 1; i >= 0; i--) if (WALKERS[i].p === p) WALKERS.splice(i, 1); }
  function tickWalkers(dt) {
    for (let k = WALKERS.length - 1; k >= 0; k--) {
      const w = WALKERS[k], p = w.p;
      const end = function (ok) { const i = WALKERS.indexOf(w); if (i >= 0) WALKERS.splice(i, 1); if (!p.dead) holdAt(p, null); if (w.o.done) { try { w.o.done(ok); } catch (e) { console.warn("[presoffice] walk", e); } } };
      if (p && p._dormant) whole(p);                                 // (somebody we are walking is not a row of numbers)
      if (!p || p.dead || !inWorld(p) || inCustody(p)) { WALKERS.splice(k, 1); if (w.o.done) { try { w.o.done(false); } catch (e) {} } continue; }
      if (p.ko > 0 || p.state === "flee" || p.state === "fight" || p.state === "surrender" || p._cbzArc) { w.stuck = 0; continue; }
      w.t += dt; w.stuck += dt;
      const q = w.pts[w.i];
      if (!q) { end(true); continue; }
      const last = w.i >= w.pts.length - 1, d = Math.hypot(p.pos.x - q.x, p.pos.z - q.z);
      if (q.thin) { p._cr = 0.3; p._crT = CBZ.now || 0; }                   // (he goes through there as thin as he was planned: peds.js bodyR)
      if (q.door || (w.pts[w.i + 1] && w.pts[w.i + 1].door)) { const e = q.door ? q : w.pts[w.i + 1]; if (Math.hypot(p.pos.x - e.x, p.pos.z - e.z) < 3) { openDoorAt(e.x, e.z, q.y || 0, 1.3); pushFront(e.x, e.z, q.y || 0, 1.6); } }
      if (w.best - d > 0.3) { w.best = d; w.stuck = 0; } else if (w.stuck > 0.8 && CBZ.makeWay) CBZ.makeWay(p, q, dt);     // (whoever stands there steps aside)
      if (d < (q.stair ? 0.45 : last ? 0.55 : 0.6) && (!q.stair || Math.abs(p.pos.y - q.y) < 1.1)) {
        w.i++; w.best = Infinity; w.stuck = 0;
        const n = w.pts[w.i];
        if (!n) { end(true); continue; }
        go(w, p, n);
      } else if (w.stuck > 3.2) {
        // something is in the way that the plan did not know (a man, a moved
        // chair): look again from here; four looks and he gives it up
        // (somebody else is being shown a way this moment: his turn comes in the next quarter of a second)
        if (w.plans < 4 && !(w.plans % 2 === 1 && w.i < w.pts.length - 1) && !mayPlan()) { go(w, p, q); continue; }
        if (!w.plans) w.i0 = w.i;                                       // (where it was he could not get on: every look below tries a point further)
        if (++w.plans > 4) {
          // four looks, and he is stuck: where nobody can see it, neither here nor there, he
          // is past it (a door's leaf, a chair, a man who stands in the way: the Vice
          // President stood behind his own front door until his oath was over). In view he
          // gives up, as before.
          const n2 = pastIt(w, p); if (!n2) { end(false); continue; }
          p.pos.x = n2.x; p.pos.z = n2.z; if (n2.y != null && p.group) p.pos.y = n2.y; w.plans = 0; w.best = Infinity; w.stuck = 0; w.past = (w.past || 0) + 1; go(w, p, w.pts[w.i]); continue;
        }
        const n = w.plans % 2 === 0 && w.i < w.pts.length - 1 ? null : houseRoute(p.pos, w.to);
        w.best = Infinity; w.stuck = 0;
        if (n && !w.o.fixed) { w.pts = n; w.i = 0; } else w.i++;
        const nx = w.pts[w.i]; if (nx) go(w, p, nx);
      } else go(w, p, q);
    }
  }
  // (it is 150 m from the gate to the wing: where nobody can see him he covers
  // the grounds at a run, and walks again before anybody could)
  function go(w, p, q) {
    p._planT = w.stuck < 0.8 ? CBZ.now || 0 : 0;      // (this way went round the cars already: peds.js sends him round none until he is held up)
    const out = !q.stair && (q.y || 0) < 0.12;
    if (out && (w.lookT = (w.lookT || 0) - 1) <= 0) { w.lookT = 8; const P2 = player(); w.unseen = !!P2 && !!P2.pos && Math.hypot(P2.pos.x - p.pos.x, P2.pos.z - p.pos.z) > 16 && unseenAt(p.pos.x, p.pos.y, p.pos.z); }
    stride(p, q.x, q.z, w.i < w.pts.length - 1, w.o.speed || (out ? (w.unseen ? 4.4 : PACE_OUT) : PACE_IN));
  }
  function inCustody(p) { try { return !!(p.restraint || (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p))); } catch (e) { return false; } }
  function estate() { const p = P(); try { return p && p.site ? p.site() : null; } catch (e) { return null; } }
  // which of the estate's houses a spot is in (a balcony is part of its house)
  function houseOf(q) {
    const s = estate(), F = (s && s.security && s.security.footprints) || [], pad = (q.y || 0) > 1.2 ? 4 : 0;
    for (let i = 0; i < F.length; i++) if (q.x > F[i].minX - pad && q.x < F[i].maxX + pad && q.z > F[i].minZ - pad && q.z < F[i].maxZ + pad) return F[i].name;
    return null;
  }
  function frontStep(name) {
    const s = estate(), d = s && s.security && s.security.doors ? s.security.doors[name] : null;
    return d ? { x: d.x - d.nx * 4.6, y: 0.1, z: d.z - d.nz * 4.6 } : null;
  }
  // the West Wing's own front door: the step outside it and the one inside
  function wingDoor() {
    const s = estate(), d = s && s.security && s.security.doors ? s.security.doors.wing : null;
    return d ? { x: d.x, z: d.z, out: { x: d.x - d.nx * 4.6, z: d.z - d.nz * 4.6, y: 0.1 }, inn: { x: d.x + d.nx * 1.2, z: d.z + d.nz * 1.2, y: 0.14 } } : null;
  }
  // the way from here to the street: out of the room, down, over the grounds,
  // through the arch (the way he came in, backwards)
  function streetRoute(p) {
    const G = gateway();
    if (!G) return null;
    const a = houseRoute(p, { x: G.inn.x, y: 0, z: G.inn.z });
    if (!a) return null;
    // the arch, and back round the barriers (or straight) to the road
    const L = guestLane(), k = L ? L.at(L.len) : { x: G.stand.x, z: G.stand.z + 10 };
    return a.concat([{ x: G.arch.x, z: G.arch.z, y: 0 }], approach(k).reverse(), [{ x: k.x + 2.2, z: k.z, y: 0 }]);
  }
  // (SOMETHING STANDS ON THE SPOT: as near to it as there is room. It was a straight
  // line then, and the Vice President stood at the wall of his own wing, fifty metres
  // from his oath, because the limousine was parked where he should have stood.)
  function outsideRoute(a, b) { const L = planFloor(a, b, 0.1, 14, 0.7) || planFloor(a, b, 0.1, 30, 0.45) || planFloor(a, b, 0.1, 30, 0.45, 4.5); return (L || [{ x: b.x, z: b.z }]).map(function (w) { return { x: w.x, z: w.z, y: 0 }; }); }
  // he leaves the estate: on foot, by the doors, and off the world unseen
  function leaveHouse(p, tag, o) {
    if (!p || p.dead) return false;
    walkCancel(p);
    p._iOnly = true;
    if (!CBZ.leave || !CBZ.leave.go) { unpost(p); return false; }
    const pts = streetRoute(p.pos);
    return !!CBZ.leave.go(p, Object.assign({ route: pts || undefined, tag: tag || "presoffice", remove: unpost, walk: leaveWalk, hold: leaveHold }, o || {}));
  }
  // a shut leaf in front of somebody on his way out
  function doorsFor(p) { if (p && !p.dead && p.pos && CBZ.leave && CBZ.leave.busy(p)) { openDoorAt(p.pos.x, p.pos.z, p.pos.y || 0, 1.9); pushFront(p.pos.x, p.pos.z, p.pos.y || 0, 2.4); } }

  const AIDE = { ped: null, m: null, phase: null, t: 0, stuck: 0, lastD: Infinity, talking: false, route: null, wp: 0, standW: null, lent: null, out: null };
  const AIDE_JOB = {
    chief: { job: "chief of staff", archetype: "professional" },
    aide: { job: "military aide", archetype: "military" },
    general: { job: "military general", archetype: "military" },
    press: { job: "press secretary", archetype: "professional" },
  };
  function unpost(ped) {
    if (!ped || ped.dead) return;
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(ped); return; } catch (e) {} }
    try {
      if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
      const a = CBZ.cityPeds; if (a) { const i = a.indexOf(ped); if (i >= 0) a.splice(i, 1); }
    } catch (e) {}
  }
  /* THE OFFICE DOOR OPENS FOR WHOEVER IS COMING THROUGH IT. A body this file
     walks (controlled: an aide, the Chief, a visitor) is not routed by the
     navigator, and the steering's wall kernel read the shut leaf as a wall and
     turned him away from it before systems/bodydoors.js ever saw the door on
     his heading: measured, every visitor stood in the outer office for good
     (bodyDoors opened 0 doors all session). So the door waypoint opens its
     door itself when he is a few metres from it, through the same provider a
     body or the player opens it with. */
  const _dn = [];
  function openDoorAt(x, z, y, r) {
    const BD = CBZ.bodyDoors;
    if (!BD || !BD.near) return 0;
    let n = 0;
    BD.near(x, z, r || 1.4, _dn);
    for (let i = 0; i < _dn.length; i++) {
      const c = _dn[i], e = c._bd;
      if (!e || (c.y0 != null && Math.abs(c.y0 - y) > 1.6)) continue;
      if (Math.hypot((c.minX + c.maxX) / 2 - x, (c.minZ + c.maxZ) / 2 - z) > (r || 1.4)) continue;
      if (BD.isOpen(c)) continue;
      try { e.p.set(e.rec, true); n++; } catch (er) {}
    }
    return n;
  }
  function walkTo(p, x, z) {
    if (!p || p.dead) return;
    p.controlled = true; p.staffPost = null;
    p.path = [{ x: x, z: z }]; p.finalGoal = { x: x, z: z };
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.state = "walk"; p.pause = 0;
  }
  function holdAt(p, face) {
    if (!p || p.dead) return;
    p.moveOrder = null;
    p.path = null; p.finalGoal = null; p.state = "idle"; p.pause = 2; p.speed = 0;
    if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
    if (face != null && p.group) p.group.rotation.y = face;
  }
  function sendAide(m) {
    const rec = ROOM.rec, L = ROOM.L;
    if (!rec || !L || !CBZ.cityPostNpc) return false;
    const st = toWorld(rec, L.aideStand.x, L.aideStand.z);
    const J = AIDE_JOB[m.who.role] || AIDE_JOB.chief;
    // THE CHIEF WHO IS ALREADY HERE brings his own news: he walks over from
    // where he stands (president_staff.js hands his body over), instead of a
    // second Chief walking in while the first one blinks out
    let ped = m.body || null, lent = null;
    const PS = CBZ.presidentStaff;
    // (a visitor you sent for is already standing in the outer office: §7b)
    if (!ped && PS && PS.lend) { try { ped = PS.lend(m.who.role); } catch (e) { ped = null; } }
    if (m.body) lent = m.lent || null;
    else if (ped && !ped.dead) lent = m.who.role;
    else {
      ped = null;
      const D = doorway();
      // a visitor is posted in the outer office, behind the shut door, never in the room
      const sp = D ? D.out2 : toWorld(rec, L.aideSpawn.x, L.aideSpawn.z);
      if (D && CBZ.leave && !CBZ.leave.unseen({ x: sp.x, y: rec.floorY, z: sp.z })) return false;   // somebody is looking there: a little later
      try {
        ped = CBZ.cityPostBeat("presoffice:aide " + m.who.name, sp.x, sp.z, {
          job: J.job, archetype: J.archetype, armed: false, aggr: 0.02, wealth: 0.75,
          floorY: rec.floorY, face: D ? Math.atan2(-D.ox, -D.oz) : 0, src: "presoffice:aide",
        });
      } catch (e) { ped = null; }
      if (!ped) return false;
      ped.name = m.who.name; ped.nameKnown = true; ped.organization = "state";
      if (m.who.sid) ped._sid = m.who.sid;
    }
    ped._iOnly = true;
    if (!m.visit) { ped._presOffice = true; ped._stateStaff = true; }
    // he came to see you: look at him (or tap him) and he says it now,
    // without waiting for him to reach the desk. No Talk verb: it is his line.
    if (CBZ.interactions && CBZ.interactions.registerFor && !ped._pvAideHear) {
      ped._pvAideHear = true;
      CBZ.interactions.registerFor(ped, { id: "pv-aide-hear", speak: true, speakCD: 4, prio: 30, campaignSafe: true, forceYes: true,
        label: "Listen",
        // (somebody you sent for says nothing until he stands in front of the desk)
        canShow: function () { return AIDE.ped === ped && !ped.dead && (AIDE.phase === "wait" || (AIDE.phase === "enter" && !(AIDE.m && AIDE.m.visit))) && !M.onCall && !READ.f; },
        onSelect: function () { aideTalk(); } });
    }
    AIDE.ped = ped; AIDE.m = m; AIDE.phase = "enter"; AIDE.t = 0; AIDE.stuck = 0; AIDE.lastD = Infinity;
    AIDE.standW = st; AIDE.talking = false; AIDE.lent = lent; AIDE.visitM = null; AIDE.goneT = 0;
    AIDE.route = lent && inRoom(ped)
      ? (clearLine(ped.pos, st, rec.floorY, 0.42) ? [{ x: st.x, z: st.z }] : aisle(ped.pos, st).concat([{ x: st.x, z: st.z }]))
      : lent && Math.abs((ped.pos.y || 0) - rec.floorY) < 1 && viaHouse(ped.pos, st, rec.floorY) || entryRoute(st);      // (from his own room down the hall, by the doors: the outer office's way in starts in the outer office, and he walked at the wall for a minute)
    AIDE.wp = 0;
    const w0 = AIDE.route[0];
    walkTo(ped, w0.x, w0.z);
    return true;
  }
  function viaHouse(p, st, y) { let R = null; try { R = houseRoute(p, { x: st.x, y: y, z: st.z }); } catch (e) { R = null; } return R && R.length ? R : null; }
  function inRoom(p) {
    const rec = ROOM.rec, A = rec && rec.approach;
    if (!A || !p || !p.pos || Math.abs((p.pos.y || 0) - rec.floorY) > 2.2) return false;
    const l = toLocal(rec, p.pos.x, p.pos.z);
    return l.z > -0.5 && l.z < A.depth + 0.5 && Math.abs(l.x) < A.span / 2 + 0.5;
  }
  // his part is over: out the door (systems/leave.js removes him when unseen)
  function aideOut() {
    const p = AIDE.ped, visit = AIDE.m && AIDE.m.visit ? AIDE.m : AIDE.visitM;
    AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.talking = false; AIDE.route = null; AIDE.visitM = null;
    if (visit) { AIDE.lent = null; guestOut(p, visit); return; }
    if (!p || p.dead) return;
    AIDE.out = p;
    // (he works down the hall: he walks back to his day, he does not go home)
    if (AIDE.lent === "vp" && CBZ.presidentStaff && CBZ.presidentStaff.takeBack && CBZ.presidentStaff.takeBack("vp", p)) { AIDE.lent = null; return; }
    if (p._presCast && CBZ.presWing && CBZ.presWing.takeBack(p)) { AIDE.lent = null; return; }      // (he has a desk down the hall)
    walkOut(p, AIDE.lent ? "presoffice:" + AIDE.lent : "presoffice:aide"); AIDE.outRole = AIDE.lent;
    if (AIDE.lent && CBZ.presidentStaff && CBZ.presidentStaff.wentOut) { try { CBZ.presidentStaff.wentOut(AIDE.lent); } catch (e) {} }
    AIDE.lent = null;
  }
  // the one who came in goes with him instead of out of the door (the Chief, to the balcony: city/president_show.js), and back
  function handOver(ped) { if (!ped || AIDE.ped !== ped || (AIDE.m && AIDE.m.visit)) return null; const l = AIDE.lent; AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.talking = false; AIDE.route = null; AIDE.visitM = null; AIDE.lent = null; return { lent: l }; }
  function handBack(ped, lent) {
    if (!ped || ped.dead) return;
    if (inRoom(ped)) walkOut(ped, "presoffice:" + (lent || "aide")); else leaveHouse(ped, "presoffice:" + (lent || "aide"));
    if (lent && CBZ.presidentStaff && CBZ.presidentStaff.wentOut) { try { CBZ.presidentStaff.wentOut(lent); } catch (e) {} }
  }
  function releaseAide(now) {
    // the world is going (teardown): nobody is left to see him go
    if (AIDE.ped) unpost(AIDE.ped);
    if (AIDE.out && !AIDE.out.dead) { if (CBZ.leave) CBZ.leave.cancel(AIDE.out); unpost(AIDE.out); }
    if (AIDE.m && AIDE.m.visit) endVisit(AIDE.m.visit, "silent");
    else if (AIDE.m && now) {
      // a person who never got to say it goes back in the queue
      M.aideQ.unshift(AIDE.m);
    }
    AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.talking = false; AIDE.out = null; AIDE.lent = null; AIDE.route = null; AIDE.visitM = null;
  }
  function clearOfDoor(p) {
    const D = doorway(), rec = ROOM.rec;
    return !!(D && rec && p.pos && !inRoom(p) && (p.pos.y < rec.floorY - 1 || (Math.hypot(p.pos.x - D.out2.x, p.pos.z - D.out2.z) > 4.5 && Math.hypot(p.pos.x - D.door.x, p.pos.z - D.door.z) > 5)));
  }
  function tickAide(dt) {
    for (let i = M.aideQ.length - 1; i >= 0; i--) {
      const m = M.aideQ[i];
      if (CLOCK - m.born > m.expires) { M.aideQ.splice(i, 1); ignore(m, "aide"); }
    }
    const rec = ROOM.rec;
    // the last one is still on his way out: the next waits for the doorway
    // (well clear of it is enough: a visitor has a long way still to go)
    if (AIDE.out && (AIDE.out.dead || !((CBZ.leave && CBZ.leave.busy(AIDE.out)) || walkerOf(AIDE.out)) || clearOfDoor(AIDE.out))) AIDE.out = null;
    // (it cannot wait, and the one who has to tell him is only just going out: he turns round)
    if (AIDE.out && AIDE.outRole && !AIDE.ped && !HUSH.on && !M.onCall && !READ.f && rec && inOffice(rec)) {
      const m = M.aideQ.filter(function (q) { return q.now && q.who && q.who.role === AIDE.outRole; })[0], o = AIDE.out, D = m && doorway(), PS = CBZ.presidentStaff;
      if (m && D && o.pos && Math.abs(o.pos.y - rec.floorY) < 1 && Math.hypot(o.pos.x - D.door.x, o.pos.z - D.door.z) < 12 && PS && PS.takeBack && PS.takeBack(AIDE.outRole, o)) {
        if (CBZ.leave) CBZ.leave.cancel(o); walkCancel(o); AIDE.out = null; AIDE.outRole = null;
        M.aideQ.splice(M.aideQ.indexOf(m), 1); if (!sendAide(m)) M.aideQ.unshift(m);
      }
    }
    if (!AIDE.ped) {
      if (!HUSH.on && !AIDE.out && M.aideQ.length && rec && inOffice(rec) && !READ.f && !M.onCall) {
        // urgent first
        M.aideQ.sort(function (a, b) { return (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0); });
        const m = M.aideQ.shift();
        if (!sendAide(m)) M.aideQ.unshift(m);
      }
      return;
    }
    const p = AIDE.ped;
    if (AIDE.m && AIDE.m.visit && visitBroken(p, dt)) return;
    if (p.dead) { const m = AIDE.m; AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.lent = null; if (m) ignore(m, "aide"); return; }
    if (AIDE.phase === "hush") return;
    AIDE.t += dt;
    const Pp = player();
    if (AIDE.phase === "enter") {
      const w = AIDE.route && AIDE.route[AIDE.wp];
      if (!w) { AIDE.phase = "wait"; AIDE.t = 0; holdAt(p, faceTo(p, Pp)); return; }
      const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
      const last = AIDE.wp >= AIDE.route.length - 1;
      if (w.door && d < 3.5 && ROOM.rec) openDoorAt(w.x, w.z, ROOM.rec.floorY);
      AIDE.stuck += dt;
      if (AIDE.lastD - d > 0.5) { AIDE.lastD = d; AIDE.stuck = 0; }
      // a waypoint he cannot reach is skipped; nobody is carried there
      if (d < (last ? 0.7 : 0.8) || AIDE.stuck > 5) {
        AIDE.wp++; AIDE.stuck = 0; AIDE.lastD = Infinity;
        const n = AIDE.route[AIDE.wp];
        if (!n) { AIDE.phase = "wait"; AIDE.t = 0; holdAt(p, faceTo(p, Pp)); return; }
        stride(p, n.x, n.z, AIDE.wp < AIDE.route.length - 1);
      } else stride(p, w.x, w.z, !last);
    } else if (AIDE.phase === "wait") {
      if (Pp && Pp.pos && p.group) p.group.rotation.y = faceTo(p, Pp);
      const near = Pp && Pp.pos && Math.abs(Pp.pos.y - rec.floorY) < 2.2 &&
        Math.hypot(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z) < AIDE_TALK_R;
      if (near && !M.onCall && !READ.f) {
        aideTalk();
      } else if (!near && !M.onCall && !READ.f && inOffice(rec) && comeUp(p, Pp, rec, dt)) {
        return;
      } else if (AIDE.t > Math.max(AIDE.m.visit ? 150 : 40, AIDE.m.expires) || !inOffice(rec)) {
        // he waited; you were not there. What he came to say still happens.
        if (!inOffice(rec) && AIDE.t < 12) return;
        const m = AIDE.m;
        if (m.visit) { endVisit(m.visit, "walkedout", p); aideOut(); return; }
        AIDE.m = null;
        ignore(m, "aide");
        aideOut();
      }
    }
  }
  /* HE COMES TO YOU. His place is in front of the desk, and you are not always
     at it: the detail closes round you, you stand at the window. Seen in the
     page: the Chief stood 105 s at the desk without a word, the President four
     steps away. Once you stand still he walks up to you, wherever you are. */
  function comeUp(p, Pp, rec, dt) {
    const S = AIDE.come || (AIDE.come = { x: 0, z: 0, t: 0 });
    if (Math.hypot(Pp.pos.x - S.x, Pp.pos.z - S.z) > 0.6) { S.x = Pp.pos.x; S.z = Pp.pos.z; S.t = 0; return false; }
    // he has come up once and agents stand between you: he says it from there
    if (AIDE.cameTo === AIDE.m && Math.hypot(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z) < 8) { AIDE.cameTo = null; aideTalk(); return true; }
    if ((S.t += dt) < 1.4) return false;
    S.t = -2;                                                      // (no way to him: look again in a while)
    const near = colsNear(Pp.pos.x - 4, Pp.pos.x + 4, Pp.pos.z - 4, Pp.pos.z + 4), a0 = Math.atan2(p.pos.x - Pp.pos.x, p.pos.z - Pp.pos.z);
    for (let r = 2.2; r < 3.7; r += 0.7) for (let k = 0; k < 9; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.42, q = { x: Pp.pos.x + Math.sin(a) * r, y: rec.floorY, z: Pp.pos.z + Math.cos(a) * r };
      if (!inRoom({ pos: q }) || !clearLine(q, q, rec.floorY, 0.42, near)) continue;
      const pts = houseRoute(p.pos, q);
      if (!pts || !pts.length) continue;
      AIDE.route = pts; AIDE.wp = 0; AIDE.stuck = 0; AIDE.lastD = Infinity; AIDE.phase = "enter"; AIDE.cameTo = AIDE.m;
      return true;
    }
    return false;
  }
  // he says what he came to say; your answer rides on him (campaign_ui.js);
  // then he finishes his line, turns and walks out the door
  function aideTalk() {
    if (!AIDE.ped || !AIDE.m || (AIDE.phase !== "wait" && (AIDE.phase !== "enter" || AIDE.m.visit))) return false;
    AIDE.phase = "talk"; AIDE.talking = true;
    holdAt(AIDE.ped, faceTo(AIDE.ped, player()));
    const ped = AIDE.ped;
    if (AIDE.m.visit) { visitTalk(ped, AIDE.m); return true; }
    const said = function () {
      AIDE.talking = false;
      M.holdUntil = Math.max(M.holdUntil, CLOCK + 6);               // (his last words first, then the telephone)
      M.later.push({ at: CLOCK + 2.6, fn: function () {
        if (AIDE.ped !== ped || AIDE.phase !== "talk") return;
        aideOut();
      } });
    };
    // (who has a talk of his own, not one line with a yes and a no: the Vice President and his telephone, city/president_rings.js)
    if (AIDE.m.speak) AIDE.m.speak(ped, said); else converse(AIDE.m, "aide", said);
    return true;
  }
  /* ============================================================
     §7b  SOMEBODY YOU SENT FOR (city/president_meet.js: who, whether, what
     is said). He really comes. Your own people walk over from wherever in the
     house they are. Anybody else comes by car: it drives up to the gate with
     him in the back, he gets out, stands for the officer at the arch, walks
     the drive to the West Wing, up the stairs and into the outer office. If
     you are free he walks straight in; if not he takes a seat and the
     secretary tells you. Then he is the visitor this file already had: in by
     the office door, across the room, in front of the desk. And out the same
     way, to the car, off the world when nobody is looking.
     One man on his way at a time, one in the room.
     ============================================================ */
  const GUEST = { v: null, who: null, ped: null, phase: null, t: 0, car: null, driver: null, seat: null, posted: false, back: null, lent: null, said: false, tryT: 0, bad: 0 };
  const CARS = [];                     // cars at the kerb whose man has gone: { c, d } (off the world unseen)
  const GONE = [];                     // people on their way out (their doors open in front of them)
  function MT() { return CBZ.presidentMeet || null; }
  function endVisit(v, how, ped, why) {
    const T = MT();
    if (!T || !v || !(!v.over || how === "died" || how === "detained")) return;
    // (who he is was kept when he set out: kill a governor and the next one
    // holds the office the same instant, a Secretary's chair is empty)
    const first = v.over !== how, was = v.state, w = v.face || T.faceOf(v);
    try { T.ended(v, how, { name: ped && ped.name }); } catch (e) { console.warn("[presoffice] visit", e); }
    if (first && (was !== "in" || v._left)) { try { tellWhy(v, w, how, why); } catch (e) { console.warn("[presoffice] why", e); } }
  }
  /* NOBODY YOU SENT FOR JUST STOPS COMING. Whatever ends a visit you are not
     looking at, the outer office says what happened: aloud when you are in
     the room, a message from the same desk when you are not. */
  const WHERE = { car: "on the road here", gate: "at the gate", check: "at the gate", arch: "at the gate", walk: "on the way up to you", wait: "in the outer office" };
  function tellWhy(v, w, how, why) {
    if (!w || !w.name || !seated()) return;
    const f = w.gender === "f", He = f ? "She" : "He", him = f ? "her" : "him", his = f ? "her" : "his";
    const at = v._left ? "on the way out" : WHERE[GUEST.v === v ? GUEST.phase : ""] || "on the way here", n = w.name;
    const line = how === "died" ? n + " was killed " + at + ", sir."
      : how === "detained" ? n + " was taken away " + at + ", sir."
      : how === "kept" ? n + " got tired of waiting and left, sir."
      : how === "turnedback" ? n + " was turned back " + at + ", sir: " + (why === "danger" ? "there are armed men in the house." : why === "fight" ? "there was fighting around " + him + "." : why === "crowd" ? "the protesters scared " + him + " off." : "the house is on lockdown.")
      : why === "held" ? n + " can't make it, sir. " + He + "'s been arrested."
      : why === "crowdgone" ? "The protesters have gone home, sir, and " + n + " left with them."
      : why === "road" ? n + " can't get here, sir. The road to the gate's closed."
      : why === "car" ? n + " didn't make it, sir. " + (f ? "Her" : "His") + " car crashed on the way here."
      : why === "way" ? n + " couldn't get to you, sir. Something's blocking the way to " + (inOffice(ROOM.rec) ? "this office" : "your office") + "."
      : how === "gone" ? n + " never showed up, sir. We've tried calling, but nobody's answering." : null;
    if (!line) return;
    GUEST.told = line;
    const P = player();
    if (SEC.ped && !SEC.ped.dead && inOffice(ROOM.rec) && P && !P.dead && CBZ.citySay) CBZ.citySay(SEC.ped, line, "#e8e2cf", Math.min(6, 2.4 + line.length * 0.04));
    else if (CBZ.cityPhoneNotify) CBZ.cityPhoneNotify({ app: "messages", from: SEC.ped && SEC.ped.name ? SEC.ped.name : person("secretary").name, text: line });
  }
  function unseenAt(x, y, z) { return !CBZ.leave || CBZ.leave.unseen({ x: x, y: y || 0, z: z }); }
  // the checkpoint (govcomplex.js gateCheckpoint): where you wait, the arch, the step inside it, the kerb
  function gateway() {
    const s = estate(), G = s && s.security && s.security.gate;
    if (!G || !G.arch) return null;
    const ax = G.arch.x, az = G.arch.z;
    return { arch: { x: ax, z: az }, stand: { x: ax, z: az + 4.4 }, inn: { x: ax, z: az - 3.2 }, side: ax > (G.x != null ? G.x : ax) ? 1 : -1 };
  }
  // a crowd's barriers are up across the gate (city/perimeter.js): the car
  // stops short of the crowd and he is let in round the end of the racks
  function penUp() {
    const P2 = CBZ.perimeter;
    try { return P2 && P2.penOpen && P2.penOpen("execmansion") && !(P2.penBreached && P2.penBreached("execmansion")) ? P2.pen("execmansion") : null; } catch (e) { return null; }
  }
  // from a spot on the road to where he waits for the officer
  function approach(from) {
    const G = gateway(), PN = penUp(), s = estate(), out = [];
    if (PN && s) {
      const e = G.side, X = e > 0 ? PN.apron.maxX : PN.apron.minX, zf = s.rect.maxZ;
      out.push({ x: X + e * 2.4, z: Math.max(from.z, zf + 9) }, { x: X + e * 2.4, z: zf + 2.6 }, { x: X + e * 1.6, z: zf + 1.0 }, { x: X - e * 1.2, z: zf + 1.0 }, { x: X - e * 2.6, z: zf + 2.6 });
    }
    out.push({ x: G.stand.x, z: G.stand.z });
    return out.map(function (q) { return { x: q.x, z: q.z, y: 0 }; });
  }
  /* the way his car comes: along the access road govcomplex.js laid to the
     gate, on the right-hand side of it, round its corner, up to the kerb short
     of the barrier. at(d) = where it is d metres along, and which way it points. */
  function guestLane() {
    const s = estate(), G = gateway();
    if (!s || !G) return null;
    const R = s.roads || [], a = R[0], b = R[1], stopZ = G.arch.z + (penUp() ? 38 : 13);
    const x0 = (a ? a.x : s.cx) + 2.3;                             // heading in (-z): the right is +x
    let P = [];
    const topZ = a ? a.z + a.len / 2 : G.arch.z + 80;
    if (a && b && !b.vertical && Math.abs(b.z - topZ) < 12) {
      const e = b.x > a.x ? 1 : -1, zb = b.z - e * 2.3, r = 8, far = Math.min(62, Math.max(24, Math.abs(b.x - a.x) + b.len / 2 - 12));
      P.push({ x: x0 + e * far, z: zb }, { x: x0 + e * r, z: zb });
      for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; P.push({ x: x0 + e * r * u * u, z: zb - r * t * t }); }
    } else P.push({ x: x0, z: topZ - 3 });
    P = P.filter(function (q) { return q.z > stopZ; }).concat([{ x: x0, z: stopZ }]);
    const L = [0];
    for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    return { len: L[L.length - 1], at: function (d) {
      let i = 1; while (i < P.length - 1 && L[i] < d) i++;
      const A = P[i - 1], B = P[i], t = Math.max(0, Math.min(1, (d - L[i - 1]) / (L[i] - L[i - 1] || 1)));
      return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, h: Math.atan2(B.x - A.x, B.z - A.z) };
    } };
  }
  /* THE GROUNDS ARE SHUT while the house is stormed, while the detail has him
     under evacuation, or while the crowd holds the gate. Nobody drives into
     that and nobody is walked through it. (Asked twice a second at most.) */
  const SHUT = { at: -1, why: null };
  function shut() {
    if (CLOCK - SHUT.at < 0.5 && CLOCK >= SHUT.at) return SHUT.why;
    SHUT.at = CLOCK; SHUT.why = null;
    if (troubled()) SHUT.why = "shut";
    else { try { const D = CBZ.protection && CBZ.protection.gateDefenseCount ? CBZ.protection.gateDefenseCount() : null; if (D && D.overrun) SHUT.why = "shut"; } catch (e) {} }
    return SHUT.why;
  }
  /* INSIDE THE HOUSE IT IS ANOTHER MATTER: he is past the gate, there is a
     guard at the door, and what happens on the lawn is not a reason to send
     him home. A man with a gun, or one of the mob, on his floor and near him is. */
  function indoors(p) { return GUEST.phase === "wait" || (GUEST.phase === "walk" && !!houseOf(p.pos)); }
  // past the arch and still on the lawn: the house is the safe way to go, not the gate
  function onLawn(p) { return GUEST.phase === "walk" && !houseOf(p.pos); }
  function danger(p) {
    const L = CBZ.cityPeds || [], Pp = player();
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      if (!q || q === p || q.dead || q.ko > 0 || !q.pos || Math.abs(q.pos.x - p.pos.x) > 13 || Math.abs(q.pos.z - p.pos.z) > 13 || Math.abs((q.pos.y || 0) - (p.pos.y || 0)) > 2) continue;
      const after = q._stormer || q.rampage || q.huntPlayer || q.rage === p || (Pp && q.rage && (q.rage === Pp || q.rage === (CBZ.city && CBZ.city.playerActor)));
      if (after && (q.armed || q._stormer) && houseOf(q.pos) === houseOf(p.pos)) return q;
    }
    return null;
  }
  function safePosture() { try { return CBZ.protection.posture("president") || "normal"; } catch (e) { return "normal"; } }
  function troubled() {
    if (HUSH.on) return true;
    try { if (CBZ.presStorm && CBZ.presStorm.active()) return true; } catch (e) {}
    try { return !!(CBZ.protection && CBZ.protection.posture && CBZ.protection.posture("president") === "evac"); } catch (e) { return false; }
  }
  // where he waits: the sofa's side of the outer office, off the way through it
  function waitSpot() {
    const D = doorway(), rec = ROOM.rec;
    if (!D || !rec) return null;
    const L = CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : [];
    let o = null; for (let i = 0; i < L.length; i++) if (L[i] && L[i].key === "outeroffice") o = L[i];
    if (!o) return { x: D.out2.x, z: D.out2.z };
    const near = colsNear(o.x - o.w / 2 - 1, o.x + o.w / 2 + 1, o.z - o.d / 2 - 1, o.z + o.d / 2 + 1);
    let best = null, bd = 1e9;
    for (let x = o.x - o.w / 2 + 0.7; x <= o.x + o.w / 2 - 0.7; x += 0.5) for (let z = o.z - o.d / 2 + 0.7; z <= o.z + o.d / 2 - 0.7; z += 0.5) {
      const off = Math.hypot(x - D.out2.x, z - D.out2.z);
      const d = Math.abs(off - 2.6);
      if (off < 1.7 || d >= bd || Math.hypot(x - ROOM.L.secPostW.x, z - ROOM.L.secPostW.z) < 1.6) continue;
      if (clearLine({ x: x, z: z }, { x: x, z: z }, rec.floorY, 0.5, near)) { bd = d; best = { x: x, z: z }; }
    }
    return best || { x: D.out2.x, z: D.out2.z };
  }
  const GUEST_JOB = { sen: "senator", gov: "governor", rival: "politician", gang: "gang boss", biz: "chief executive", press: "reporter", envoy: "ambassador", met: null, vp: "vice president", staff: "official" };
  function guestBody(who, at, face) {
    let p = null;
    const J = who.role && AIDE_JOB[who.role] ? AIDE_JOB[who.role] : { job: GUEST_JOB[who.kind], archetype: who.kind === "met" ? undefined : "professional" };
    try {
      p = CBZ.cityPostBeat("presoffice:guest " + who.name, at.x, at.z, { job: who.stand ? String(who.title || "aide").toLowerCase() : J.job || undefined, archetype: J.archetype, gender: who.gender || undefined, armed: false, aggr: 0.05,
        wealth: who.kind === "met" ? 0.35 : 0.85, floorY: at.y > 0.3 ? at.y : undefined, face: face, src: "presoffice:guest" });
    } catch (e) { p = null; }
    if (!p) return null;
    p.name = who.name; p.nameKnown = true;
    if (who.sid) p._sid = who.sid;                                 // he is the same person the country's books hold
    if (who.kind === "sen" && !who.stand) p._congress = who.sid;
    if (who.kind === "envoy") p.nation = who.org;
    if (who.role) { p._presStaff = who.role; p._stateStaff = true; p.organization = "state"; }
    if (who.title && CBZ.brain && CBZ.brain.employ && who.kind !== "met" && who.kind !== "biz" && who.kind !== "gang") {
      try { CBZ.brain.employ(p, { by: who.role ? "president" : "self", title: who.kind === "envoy" ? "Ambassador" : who.title, side: who.role ? "state" : null }); } catch (e) {}
    }
    return p;
  }
  /* HE STAYS A WHOLE PERSON FROM THE ROAD TO THE ROAD. Past the drawn band
     city/peds.js turns a person who stands quiet into a row of numbers: off
     the roster, his body out of the scene. A visitor on his way is spared
     already (`controlled`, tested in the page 2026-12-22: without this hold he
     stood through the gate check at 164 m and stayed awake). THIS IS NOT WHAT
     LOST VISITORS. An evacuation sent one home without a word (tickGuests);
     one more was killed or taken away at the check and nobody knows by whom
     (tellWhy says it now when it happens). The hold is a belt for the moments
     a walk hands him over: a seat, a talk, the way out. */
  function whole(p, on) { if (p && CBZ.cityPersonWake) { try { CBZ.cityPersonWake(p, on); } catch (e) {} } return p; }
  function inWorld(p) { return !!(p && p.group && (p.group.parent || p._dormant)); }
  // the badge the gate reads, and no gun through it (his own comes back when he leaves)
  function badge(p, on) {
    if (on || !/^presstaff/.test(String(p._occupySrc || ""))) whole(p, !!on);      // (your own staff are held whole by president_staff.js)
    if (on) { if (!p._guestWas) p._guestWas = { armed: p.armed, weapon: p.weapon, pass: p._govPass, iOnly: p._iOnly, nav: p._navOk, wanted: p.npcWanted, heat: p.npcHeat }; p._presGuest = true; p.npcWanted = 0; p.npcHeat = 0; p._govPass = true; p.armed = false; p._iOnly = true; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} } }
    else { const w = p._guestWas; p._presGuest = false; if (w) { p.armed = w.armed; p.weapon = w.weapon; p._govPass = w.pass; p._iOnly = w.iOnly; p._navOk = w.nav; p.npcWanted = Math.max(p.npcWanted | 0, w.wanted | 0); p.npcHeat = Math.max(p.npcHeat || 0, w.heat || 0); p._guestWas = null; } }
  }
  function startGuest(v) {
    const T = MT(), who = T.faceOf(v);
    if (!who) { endVisit(v, "gone"); return; }
    const house = who.from === "house" && !v.sub, gate = who.from === "gate";
    let p = v.sub || gate ? null : whole(T.bodyOf(who)), lent = null, posted = false, car = null;
    if (gate) {
      // THE ONE WHO SPEAKS FOR THE CROWD steps out of it, in the body he stands
      // there in (president_public.js). Nobody can step out this moment: again
      // in two seconds; the crowd went home before he did: he is not coming.
      const PP = CBZ.presidentPublic;
      try { p = PP && PP.crowdLeaderBody ? PP.crowdLeaderBody() : null; } catch (e) { p = null; }
      if (!p) { GUEST.tryT = 2; if ((v.bodyT = (v.bodyT || 0) + 2) > 24) endVisit(v, "gone", null, "crowdgone"); return; }
      whole(p); posted = true;
    }
    const R = (estate() || {}).rect;
    const here = p && p.pos && R && p.pos.x > R.minX && p.pos.x < R.maxX && p.pos.z > R.minZ && p.pos.z < R.maxZ;
    if (p && inCustody(p)) { endVisit(v, "gone", p, "held"); return; }
    if (p && (p.inCar || p.ko > 0)) { GUEST.tryT = 4; return; }
    /* RUNG BACK ON HIS WAY OUT. systems/leave.js has him until he is off the
       world; left to it, it took his body away while he was coming back to
       you. Out of your room first, then he is ours again and turns round. */
    let was = null;
    if (p && AIDE.ped === p) { GUEST.tryT = 1; return; }
    if (p && CBZ.leave && CBZ.leave.busy(p)) {
      if (inRoom(p)) { GUEST.tryT = 1; return; }
      try { CBZ.leave.cancel(p); } catch (e) {}
      if (AIDE.out === p) AIDE.out = null;
      for (let i = GONE.length - 1; i >= 0; i--) if (GONE[i].p === p) GONE.splice(i, 1);
      was = p._guestFrom || null;
    }
    if (gate) { /* on foot, from where he stands */ }
    else if (house) {
      const S = CBZ.presidentStaff;
      if (p && here && /^(vp|chief|press)$/.test(who.role)) { p = S && S.lend ? S.lend(who.role) : null; if (!p) { GUEST.tryT = 3; return; } lent = who.role; }
      else if (p && here) lent = who.role;                         // an officer from the Situation Room table: he goes back to it
      else {
        // he works in this building: he comes in at its front door
        const W = wingDoor(), at = W && [W.inn, W.out].filter(function (q) { return unseenAt(q.x, q.y, q.z); })[0];
        if (!at) { GUEST.tryT = 2; return; }
        p = guestBody(who, at, 0); posted = true;
      }
    } else {
      const G = guestLane();
      if (!G) { endVisit(v, "gone", p, "road"); return; }
      const F0 = G.at(0);
      if (p && p.pos && !here && !unseenAt(p.pos.x, p.pos.y, p.pos.z)) { GUEST.tryT = 3; return; }   // you are looking at him somewhere else
      const K = CBZ.motorcade && CBZ.motorcade.kit;
      if (!(p && here)) {
        // the far end of the road, when nobody is looking down it
        if (!unseenAt(F0.x, 0, F0.z)) { GUEST.tryT = 2; if ((GUEST.bad += 2) < 40) return; }
        GUEST.bad = 0;
        const back = p ? { x: p.pos.x, y: p.pos.y, z: p.pos.z, controlled: !!p.controlled, staffPost: p.staffPost || null, state: p.state } : null;
        // (he, his driver and the car: one after the other, and on the road when all three are there)
        const drv = { job: "chauffeur", archetype: "professional", armed: false, aggr: 0.05, src: "presoffice:driver" };
        if (K && K.modelOf && !(CBZ.cityCarAhead(K.modelOf("guest")) & CBZ.cityPostBeat.ahead("presoffice:driver", F0.x, F0.z, drv)) && (GUEST.madeT = (GUEST.madeT || 0) + 0.3) < 12) { GUEST.tryT = 0.3; return; }
        if (!p) { p = guestBody(who, { x: F0.x + 2, z: F0.z, y: 0 }, F0.h); posted = true; }
        else { p.pos.set(F0.x + 2, 0, F0.z); if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, 0); }
        if (!p) { GUEST.tryT = CBZ.cityPostBeat.making("presoffice:guest " + who.name) ? 0.3 : 4; return; }
        GUEST.back = back; GUEST.lane = G; GUEST.s = 0; GUEST.madeT = 0;
        if (K && K.spawnCar) {
          try { car = K.spawnCar("guest", F0.x, F0.z, F0.h); } catch (e) { car = null; }
          if (car) {
            car.parked = false;
            GUEST.driver = CBZ.cityPostBeat.now("presoffice:driver", F0.x + 2, F0.z + 2, drv);
            const okD = GUEST.driver && K.seatIn(GUEST.driver, car, "driver"), okG = K.seatIn(p, car, "rearR");
            if (!okD && GUEST.driver) { unpost(GUEST.driver); GUEST.driver = null; }
            if (!okG) { K.removeCar(car); car = null; }              // no seat in it for him: he walks up the road
          }
        }
      }
    }
    if (!p) { GUEST.tryT = CBZ.cityPostBeat.making("presoffice:guest " + who.name) ? 0.3 : 4; return; }
    if (was) { GUEST.back = was.back; posted = was.posted; }
    badge(p, true);
    v.face = who;
    GUEST.v = v; GUEST.who = who; GUEST.ped = p; GUEST.t = 0; GUEST.car = car; GUEST.posted = posted; GUEST.lent = lent; GUEST.said = false; GUEST.seat = null;
    T.place(v, "coming");
    if (car) GUEST.phase = "car";
    else if (house || (p.pos && R && p.pos.z < R.maxZ - 4)) toOffice();
    else toArch();
  }
  /* A GUEST OF THE STATE is in the court already, out of his own car, and has shaken your hand (city/statevisit.js). From
     here he is a visitor like any other: up to the outer office, in when you are free, in front of the desk. */
  function receive(v, ped) {
    const T = MT(), who = T && v ? T.faceOf(v) : null; if (!who || !ped || ped.dead || GUEST.v || !ROOM.rec) return false;
    whole(ped); badge(ped, true); v.face = who;
    GUEST.v = v; GUEST.who = who; GUEST.ped = ped; GUEST.t = 0; GUEST.car = null; GUEST.posted = true; GUEST.lent = null; GUEST.said = false; GUEST.seat = null; GUEST.back = null; T.place(v, "coming"); toOffice(); return true;
  }
  function toArch() {
    const G = gateway();
    GUEST.phase = "gate"; GUEST.t = 0;
    walkHouse(GUEST.ped, { x: G.stand.x, y: 0, z: G.stand.z, pts: approach(GUEST.ped.pos) }, { fixed: true, tag: "guest:gate", done: function () { if (GUEST.phase === "gate" && !GUEST.ped.dead && !inCustody(GUEST.ped)) { GUEST.phase = "check"; GUEST.t = 0; gateLine(GUEST.ped); } } });
  }
  // the officer nearest the arch says it; the arch's own lamp is protection.js's
  function gateLine(p) {
    const L = CBZ.cityPeds || [];
    let b = null, bd = 9;
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || q.dead || q._protRole !== "gate" || !q.pos) continue; const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (d < bd) { bd = d; b = q; } }
    if (b && CBZ.citySay) { try { CBZ.citySay(b, surname(p.name) + "? You're on the list. Please step through the metal detector.", "#ffe0a8", 2.8); } catch (e) {} }
    holdAt(p, b ? Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z) : Math.PI);
  }
  function toOffice() {
    const p = GUEST.ped, s = waitSpot(), rec = ROOM.rec;
    GUEST.phase = "walk"; GUEST.t = 0;
    if (!s || !rec) { turnBack("gone", null, "way"); return; }
    if (inRoom(p)) { GUEST.phase = "wait"; return; }              // the Chief at his place by the wall: he is in the room already
    const to = { x: s.x, y: rec.floorY, z: s.z };
    walkHouse(p, to, { tag: "guest", done: function (ok) {
      if (GUEST.ped !== p || GUEST.phase !== "walk" || p.dead || inCustody(p)) return;     // killed or taken: tickGuests has it
      if (!ok && !(Math.abs((p.pos.y || 0) - rec.floorY) < 1 && Math.hypot(p.pos.x - to.x, p.pos.z - to.z) < 4)) { turnBack("gone", null, "way"); return; }
      GUEST.phase = "wait"; GUEST.t = 0;
      MT().place(GUEST.v, "waiting");
    } });
  }
  function clearGuest() { GUEST.v = null; GUEST.who = null; GUEST.ped = null; GUEST.phase = null; GUEST.car = null; GUEST.driver = null; GUEST.seat = null; GUEST.back = null; GUEST.lent = null; GUEST.posted = false; GUEST.t = 0; GUEST.near = null; GUEST.fleeT = 0; GUEST.ran = false; }
  function guestMatter() {
    return { id: "visit:" + GUEST.v.id, topic: "visit", visit: GUEST.v, who: { name: GUEST.ped.name, role: GUEST.who.role || "guest" }, expires: 60, born: CLOCK, yes: { label: "" }, no: { label: "" }, line: "",
      body: GUEST.ped, lent: GUEST.lent, posted: GUEST.posted, back: GUEST.back, car: GUEST.car, driver: GUEST.driver };
  }
  // how the last one who never reached you ended, for the audit
  function noteEnd(how, p) { GUEST.last = GUEST.v.id + " " + how + " at " + GUEST.phase + " after " + GUEST.t.toFixed(0) + " s" + (p && p.state ? ", " + p.state : "") + (p && p.pos ? ", at " + p.pos.x.toFixed(0) + "," + p.pos.z.toFixed(0) : ""); }
  // he never got in (shots at the gate, no way through, you were away too long)
  function turnBack(how, line, why) {
    const p = GUEST.ped, m = GUEST.v ? guestMatter() : null;
    if (!m) { clearGuest(); return; }
    if (GUEST.seat && CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} }
    walkCancel(p);
    if (line && p && !p.dead && CBZ.citySay) { try { CBZ.citySay(p, line, "#e8e2cf", 3); } catch (e) {} }
    noteEnd(how, p);
    endVisit(GUEST.v, how, p, why);
    clearGuest();
    guestOut(p, m);
  }
  /* AND OUT. Your own people go back to what they were doing; a visitor walks
     to his car. A man who was somebody in the city before you rang him goes
     back to being him there, the moment nobody can see either end of it. */
  function guestOut(p, m) {
    if (m.car) CARS.push({ c: m.car, d: m.driver || null, p: p, t: 0 });
    if (!p || p.dead || inCustody(p)) { if (p && !p.dead) badge(p, false); return; }
    const S = CBZ.presidentStaff;
    if (m.lent) {
      badge(p, false);
      if (S && S.takeBack && S.takeBack(m.lent, p)) return;
      const o = officerSpot(m.lent);
      if (o) { walkHouse(p, { x: o.x, y: o.y, z: o.z }, { tag: "officer", done: function () { settleOfficer(p, o); } }); return; }
      AIDE.out = p;
      walkOut(p, "presoffice:" + m.lent);
      if (S && S.wentOut) { try { S.wentOut(m.lent); } catch (e) {} }
      return;
    }
    if (backToCrowd(p, m)) return;
    if (m.visit && m.visit.state9 && CBZ.stateVisit && CBZ.stateVisit.takeBack(p, m.visit)) return;      // (his own cars wait in the court)
    p._iOnly = true;
    m.visit._left = true;                                            // (he is going: what happens to him now happens on his way out)
    AIDE.out = p; GONE.push({ p: p, v: m.visit });
    const back = m.back;
    p._guestFrom = { back: back, posted: m.posted };
    leaveHouse(p, "presoffice:guest", { remove: function (q) {
      q._guestFrom = null;
      badge(q, false);
      if (!back) { unpost(q); return; }
      q.moveOrder = null;
      q.pos.set(back.x, back.y || 0, back.z);
      if (CBZ.cityFloorPed) CBZ.cityFloorPed(q, back.y > 0.3 ? back.y : 0);
      q.controlled = back.controlled; q.staffPost = back.staffPost; q.path = null; q.finalGoal = null; q.state = back.state === "walk" ? "walk" : "idle";
      if (q.target && q.target.set) q.target.set(back.x, 0, back.z);
    } });
  }
  /* BACK TO THE CROWD: through the house, out of the arch, and on the road side
     of it the crowd's own file takes the same body back into its front row.
     Nobody to go back to, or no way out for him: he leaves like any visitor. */
  function backToCrowd(p, m) {
    const G = gateway(), PP = CBZ.presidentPublic;
    if (m.visit.id !== "crowd" || !G || !PP || !PP.crowdLeaderBack || m.triedBack) return false;
    const inn = houseRoute(p.pos, { x: G.inn.x, y: 0, z: G.inn.z });
    if (!inn) return false;
    m.triedBack = true;
    p._iOnly = true; m.visit._left = true;
    AIDE.out = p; GONE.push({ p: p, v: m.visit });
    const pts = p.pos.z > G.arch.z ? [{ x: G.stand.x, z: G.stand.z, y: 0 }] : inn.concat([{ x: G.arch.x, z: G.arch.z, y: 0 }, { x: G.stand.x, z: G.stand.z, y: 0 }]);
    return walkHouse(p, { x: G.stand.x, y: 0, z: G.stand.z, pts: pts }, { tag: "guest:crowd", done: function (ok) {
      if (p.dead || inCustody(p)) return;                          // tickGuests has seen it
      for (let i = GONE.length - 1; i >= 0; i--) if (GONE[i].p === p) GONE.splice(i, 1);
      if (ok) {
        badge(p, false); p._iOnly = false; p.controlled = false; p.moveOrder = null; p.path = null;
        let back = false; try { back = PP.crowdLeaderBack(p) === true; } catch (e) { back = false; }
        if (back) return;
        badge(p, true);
      }
      guestOut(p, m);
    } });
  }
  function officerSpot(role) {
    const p = P(); let R = null;
    try { R = p && p.sitRoom ? p.sitRoom() : null; } catch (e) { R = null; }
    const q = R && R.stations ? R.stations.filter(function (s) { return s.role === role; })[0] : null;
    return q ? { x: q.x, y: R.floorY, z: q.z, face: q.face } : null;
  }
  function settleOfficer(p, o) {
    if (!p || p.dead) return;
    p.controlled = false; p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.moveOrder = null;
    p.staffPost = { x: p.pos.x, z: p.pos.z, face: o.face };
    if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
  }
  // YOU HAD HIM HUNTED while he was your guest (city/hunted.js runs him now):
  // the visit is over, and his legs are not ours. If he lives he goes home.
  function huntedGuest(p) { return !!(p && !p.dead && CBZ.hunted && CBZ.hunted.drives && CBZ.hunted.drives(p)); }
  function letHimRun(p, v, m) {
    if (v.stop) v.stop();
    if (p._propSeat && CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} }
    endVisit(v, "hunted", p);
    p._presGuest = false; p._guestLoose = !(m && m.back);
    if (m && m.car) CARS.push({ c: m.car, d: m.driver || null, p: p, t: 0 });
  }
  // in the room, something ended it that was not the talk
  function visitBroken(p, dt) {
    const m = AIDE.m, v = m.visit;
    if (huntedGuest(p)) {
      letHimRun(p, v, m);
      AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.talking = false; AIDE.route = null; AIDE.lent = null; AIDE.visitM = null;
      return true;
    }
    const drop = function (how) {
      if (v.stop) v.stop();
      endVisit(v, how, p);
      AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.talking = false; AIDE.route = null; AIDE.lent = null; AIDE.visitM = null;
      if (m.car) CARS.push({ c: m.car, d: m.driver || null, p: p, t: 0 });
      if (!p.dead && how !== "detained") guestOut(p, Object.assign({}, m, { car: null }));
    };
    if (p.dead) { drop("died"); return true; }
    if (inCustody(p)) { drop("detained"); return true; }
    if (!inWorld(p)) { drop("stormed"); return true; }
    /* SHOTS OUTSIDE DO NOT END IT. He ducks, asks what that was, and is still
       in front of you; the talk goes on. A man with a gun in the building and
       near him is another matter: he runs, and says so. */
    if ((AIDE.lookT = (AIDE.lookT || 0) - dt) <= 0) {
      AIDE.lookT = 0.4;
      if (danger(p)) { say2(p, "I'm getting out of here!"); drop("stormed"); return true; }
    }
    if (p.state === "flee" || p.state === "fight") {
      p.rage = null; p.fear = 0; p.path = null; p.alarmed = 0;
      if (AIDE.phase === "enter") p.state = "walk"; else { holdAt(p, faceTo(p, player())); p.poseCower = Math.max(p.poseCower || 0, 1.6); }
      if (!(CLOCK < (AIDE.shotT || -1))) { AIDE.shotT = CLOCK + 25; say2(p, shotWords(v)); }
    }
    if (AIDE.phase === "talk") {
      const Pp = player();
      const gone = !Pp || Pp.dead || !inOffice(ROOM.rec) || Math.hypot(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z) > 11;
      AIDE.goneT = gone ? (AIDE.goneT || 0) + dt : 0;
      if (AIDE.goneT > 5) {                                        // you walked out on him
        AIDE.goneT = 0;
        if (CBZ.citySay) { try { CBZ.citySay(p, Pp && Pp.dead ? "Oh God." : "Okay. I'll see myself out.", "#e8e2cf", 3); } catch (e) {} }
        drop("walkedout");
        return true;
      }
      if (Pp && Pp.pos && p.group && !(p.ko > 0)) p.group.rotation.y = faceTo(p, Pp);
    }
    return false;
  }
  function say2(p, line) { if (CBZ.citySay) { try { CBZ.citySay(p, line, "#e8e2cf", 2.6); } catch (e) {} } }
  function shotWords(v) { return ["Was that a gun?", "What was that?", "Is that outside?"][strHash(String(v.id)) % 3]; }
  function visitTalk(ped, m) {
    const T = MT(), v = m.visit;
    AIDE.visitM = m;
    ++SAY_TOKEN;                                                   // the last caller's "clear the line" is not for this one
    T.talk(v, ped, function (how) {
      AIDE.talking = false;
      if (how === "detained") {                                    // the agents have him: visitBroken sees it; if nobody came, he goes
        M.later.push({ at: CLOCK + 5, fn: function () { if (AIDE.ped === ped) { endVisit(v, "stormed", ped); aideOut(); } } });
        return;
      }
      endVisit(v, how, ped);
      M.later.push({ at: CLOCK + (how === "stormed" ? 1.2 : 2.4), fn: function () { if (AIDE.ped === ped && AIDE.phase === "talk") aideOut(); } });
    });
  }
  function tickGuests(dt) {
    const T = MT();
    for (let i = GONE.length - 1; i >= 0; i--) {
      const q = GONE[i], bad = q.p.dead ? "died" : inCustody(q.p) ? "detained" : null;
      if (bad) { endVisit(q.v, bad, q.p); GONE.splice(i, 1); }        // killed or taken on his way out counts the same
      else if (CBZ.leave && CBZ.leave.busy(q.p)) doorsFor(q.p);
      else if (!walkerOf(q.p)) GONE.splice(i, 1);
    }
    // a car whose man has gone pulls away, or is gone when nobody looks at it
    for (let i = CARS.length - 1; i >= 0; i--) {
      const q = CARS[i], K = CBZ.motorcade && CBZ.motorcade.kit;
      q.t += dt;
      if (q.p && !q.p.dead && CBZ.leave && CBZ.leave.busy(q.p) && q.t < 240) continue;
      if (!q.c || q.c.dead || !K || !K.carLive(q.c)) { if (q.d && !q.d.dead) unpost(q.d); CARS.splice(i, 1); continue; }
      if (!unseenAt(q.c.pos.x, 0, q.c.pos.z)) continue;
      if (q.d && !q.d.dead) { K.unseat(q.d, q.c.pos.x + 2, q.c.pos.z); unpost(q.d); }
      K.removeCar(q.c); CARS.splice(i, 1);
    }
    if (!T) return;
    if (!seated()) { if (GUEST.v) turnBack("gone"); return; }
    if (!GUEST.v) {
      if ((GUEST.tryT -= dt) > 0) return;
      GUEST.tryT = 0.5;
      const v = ROOM.rec ? T.due() : null;
      GUEST.hold = null;
      if (!v) return;
      const w = T.faceOf(v), house = w && w.from === "house" && !v.sub, gate = w && w.from === "gate";
      if (!house && !gate && shut()) {
        // he sits in his car down the road for a while; then he is sent home and you are told
        GUEST.hold = v.id + " cannot get in: the grounds are shut";
        if ((v.shutT = (v.shutT || 0) + 0.5) > 25) { GUEST.last = v.id + " turnedback before the gate, the grounds are shut"; endVisit(v, "turnedback", null, "shut"); }
        return;
      }
      startGuest(v);
      if (!GUEST.v && !v.over) GUEST.hold = v.id + " is due, no way to bring him in unseen yet";
      return;
    }
    const p = GUEST.ped;
    GUEST.t += dt;
    // SAFE CONDUCT. A guard's post brain opens fire on anybody the street has
    // booked (city/security.js citySecurityIntruder: npcWanted 1 is enough). A
    // man you asked here is nobody's wanted man between the road and your desk.
    if (p.npcWanted || p.npcHeat) { p.npcWanted = 0; p.npcHeat = 0; }
    if (p.dead) { walkCancel(p); const m = guestMatter(); noteEnd("died", p); endVisit(GUEST.v, "died", p); clearGuest(); guestOut(p, m); return; }
    if (huntedGuest(p)) { const m = guestMatter(); noteEnd("hunted", p); letHimRun(p, GUEST.v, m); clearGuest(); return; }
    if (inCustody(p)) { walkCancel(p); const m = guestMatter(); noteEnd("detained", p); endVisit(GUEST.v, "detained", p); clearGuest(); guestOut(p, m); return; }
    if (!inWorld(p)) {
      // somebody took his body out of the world: he starts again at the gate, once
      const m = guestMatter(), v = GUEST.v;
      noteEnd("body gone", p);
      if ((v.lost = (v.lost || 0) + 1) > 1) endVisit(v, "gone", p, "lost"); else v.state = "due";
      clearGuest(); if (m.car) CARS.push({ c: m.car, d: m.driver, p: null, t: 0 }); return; }
    /* A CROWD AT THE GATE IS NOISE, NOT DANGER. He was asked here and he has
       an officer beside him: a flinch at shouting passes and he walks on. With
       the detail itself on alert, or a fright that does not pass, he goes. */
    GUEST.fleeT = p.state === "flee" ? (GUEST.fleeT || 0) + dt : 0;
    const calm = !CBZ.protection || !CBZ.protection.posture || safePosture() === "normal";
    if (onLawn(p)) { const w = walkerOf(p), hot = !!shut() || !calm; if (w) w.o.speed = hot ? 3.9 : undefined; if (hot && !GUEST.ran) { GUEST.ran = true; say2(p, "Get me inside!"); } }
    if (GUEST.phase === "walk" || indoors(p)) {
      if ((GUEST.lookT = (GUEST.lookT || 0) - dt) <= 0) { GUEST.lookT = 0.4; GUEST.near = danger(p); }
      if (GUEST.near && !GUEST.lent) { GUEST.near = null; turnBack("turnedback", "I'm not staying in here!", "danger"); return; }
      if (p.state === "fight") { p.state = "idle"; p.rage = null; }
    } else if (GUEST.phase !== "car" && !GUEST.lent && ((shut() && GUEST.who.from !== "gate") || p.state === "fight" || (GUEST.fleeT > 0 && !calm) || GUEST.fleeT > 5)) { turnBack("turnedback", p.state === "flee" ? null : "I'm not walking into this.", shut() ? "shut" : p.state === "fight" ? "fight" : "crowd"); return; }
    if (GUEST.fleeT > 0.6) { p.state = GUEST.phase === "wait" ? "idle" : "walk"; p.fear = 0; p.path = null; }
    if (GUEST.phase === "car") {
      const c = GUEST.car, G = GUEST.lane, K = CBZ.motorcade.kit;
      if (!K.carLive(c) || !G) { turnBack("gone", null, "car"); return; }
      const d = G.len - GUEST.s;
      if (d > 0.05 && p.inCar === c) {
        const sp = Math.min(9, Math.max(1.2, Math.sqrt(2 * 1.8 * d)));     // a driver braking for a gate
        GUEST.s += Math.min(d, sp * dt);
        K.poseCar(c, G.at(GUEST.s), sp);
        return;
      }
      if (GUEST.out == null) {
        GUEST.out = 0; c.v = 0; c.parked = true;
        const done = function () { p.inCar = null; p._mcCar = null; p._mcSlot = null; GUEST.out = null; if (GUEST.ped === p) toArch(); };
        let ok = false;
        if (p.inCar === c && CBZ.boardingAlight) { try { ok = CBZ.boardingAlight(p, c, "rearR", { onDone: done, onAbort: done }); } catch (e) { ok = false; } }
        if (!ok) { if (p.inCar === c) K.unseat(p, c.pos.x + 2.0, c.pos.z + 0.6); done(); }
      } else if ((GUEST.out += dt) > 9) { K.unseat(p, c.pos.x + 2.0, c.pos.z + 0.6); GUEST.out = null; toArch(); }
      return;
    }
    if (GUEST.phase === "check") {
      if (GUEST.t < 3.2) return;
      const G = gateway();
      GUEST.phase = "arch"; GUEST.t = 0;
      walkHouse(p, { x: G.inn.x, y: 0, z: G.inn.z, pts: [{ x: G.arch.x, z: G.arch.z, y: 0 }, { x: G.inn.x, z: G.inn.z, y: 0 }] }, { fixed: true, tag: "guest:arch", done: function () { if (GUEST.phase === "arch" && !GUEST.ped.dead && !inCustody(GUEST.ped)) toOffice(); } });
      return;
    }
    if (GUEST.phase === "wait") {
      const rec = ROOM.rec, home = inOffice(rec);
      const free = home && !AIDE.ped && !AIDE.out && !READ.f && !M.onCall && !CBZ.presBookOpen;
      // you are in there with somebody, on the phone or reading: he can see
      // that, and it is not what he minds. His patience runs while nothing keeps you.
      if (home && !free) GUEST.t -= dt;
      if (free) {
        const v = GUEST.v;
        if (GUEST.seat) { if (CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} } GUEST.seat = null; GUEST.t = 0; GUEST.up = 1.2; return; }
        if (GUEST.up > 0) { GUEST.up -= dt; return; }
        const m = guestMatter();
        if (!sendAide(m)) return;
        T.place(v, "in");
        clearGuest();
        return;
      }
      if (!GUEST.said) {
        GUEST.said = true;
        const line = (GUEST.who.title && GUEST.who.kind !== "met" && GUEST.who.kind !== "biz" && GUEST.who.kind !== "gang" ? GUEST.who.title + " " : "") + p.name + " is here to see you.";
        if (SEC.ped && !SEC.ped.dead && home && CBZ.citySay) { try { CBZ.citySay(SEC.ped, line, "#e8e2cf", 3); } catch (e) {} }
        else if (CBZ.cityPhoneNotify) { try { CBZ.cityPhoneNotify({ app: "messages", from: SEC.ped && SEC.ped.name ? SEC.ped.name : person("secretary").name, text: line }); } catch (e) {} }
        if (!inRoom(p) && CBZ.propNearestSeat && CBZ.propSit) {
          let s = null; try { s = CBZ.propNearestSeat(p.pos.x, p.pos.z, 7, rec.floorY); } catch (e) { s = null; }
          if (s) { try { p.controlled = true; if (CBZ.propSit(p, s)) GUEST.seat = s; } catch (e) { GUEST.seat = null; } }
        }
      }
      if (GUEST.t > (home ? 300 : 180)) {
        GUEST.v.kept = true;
        turnBack("kept", "I've waited long enough. I'm leaving.");
      }
    }
  }

  function faceTo(p, Pp) {
    if (!Pp || !Pp.pos || !p || !p.pos) return p && p.group ? p.group.rotation.y : 0;
    return Math.atan2(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z);
  }

  // ---- the secretary -------------------------------------------------------
  const SEC = { ped: null, dead: false, lastLine: -1e9, tries: 0 };
  function postSecretary() {
    if (SEC.ped || SEC.dead || !ROOM.rec || !ROOM.L || !CBZ.cityPostNpc) return;
    if (SEC.tries > 40) return;
    if (!CBZ.cityPostBeat.making("presoffice:secretary")) SEC.tries++;
    const rec = ROOM.rec, L = ROOM.L;
    const w = L.secPostW, look = L.secLookW;
    let ped = null;
    try {
      ped = CBZ.cityPostBeat("presoffice:secretary", w.x, w.z, {
        job: "secretary", archetype: "professional", gender: "f", armed: false, aggr: 0.02, wealth: 0.55,
        pin: true, floorY: rec.floorY, face: Math.atan2(look.x - w.x, look.z - w.z), src: "presoffice:secretary",
      });
    } catch (e) { ped = null; }
    if (!ped) return;
    ped.name = person("secretary").name; ped.nameKnown = true; ped.organization = "state"; ped._stateStaff = true;
    ped._iOnly = true;
    SEC.ped = ped;
    if (CBZ.interactions && CBZ.interactions.registerFor) {
      // what is waiting for you, in one line, as you come up to her desk
      CBZ.interactions.registerFor(ped, { id: "pv-sec-talk", speak: true, prio: 30, campaignSafe: true, forceYes: true,
        label: "Listen", canShow: function () { return !ped.dead && seated(); },
        onSelect: function () { SEC.lastLine = CLOCK; if (CBZ.citySay) { try { CBZ.citySay(ped, secLine(), "#e8e2cf", 3.0); } catch (e) {} } } });
      // a call you missed: she puts the caller back on your line
      CBZ.interactions.registerFor(ped, { id: "pv-sec-call-back", hold: true, prio: 28, campaignSafe: true, forceYes: true,
        label: "Call back", canShow: function () { return !ped.dead && seated() && waitingCalls().length > 0 && !M.ringing && !M.onCall; },
        onSelect: function () {
          const w = waitingCalls(), m = w[w.length - 1];
          if (!m) return;
          M.missed.splice(M.missed.indexOf(m), 1);
          m.born = CLOCK; m.expires = Math.max(90, m.expires || 0);
          M.phoneQ.unshift(m);
          M.lastCallEnd = -1e9; M.holdUntil = 0;
          if (CBZ.citySay) { try { CBZ.citySay(ped, "Putting " + surname(m.who.name) + " through, sir.", "#e8e2cf", 2.6); } catch (e) {} }
        } });
    }
  }
  function secLine() {
    const live = liveFolders();
    if (!seated()) return "Can I help you?";
    if (M.ringing) return "Your phone's ringing, sir.";
    if (M.missed.length) return speaker(M.missed[M.missed.length - 1].who, false) + " called for you, sir.";
    if (live) return live === 1 ? "You've got a folder on your desk to sign." : "There are " + live + " folders to sign on your desk, sir.";
    const hr = hour();
    return hr < 18 ? greeting() : "Working late, sir?";
  }
  function releaseSecretary() { if (SEC.ped) unpost(SEC.ped); SEC.ped = null; SEC.tries = 0; }
  function tickSecretary() {
    const p = SEC.ped;
    if (!p) return;
    if (p.dead) { SEC.dead = true; SEC.ped = null; return; }
    const Pp = player();
    if (!Pp || !Pp.pos || CLOCK - SEC.lastLine < 50) return;
    if (Math.abs(Pp.pos.y - p.pos.y) > 2 || Math.hypot(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z) > 3.4) return;
    SEC.lastLine = CLOCK;
    if (CBZ.citySay) { try { CBZ.citySay(p, secLine(), "#e8e2cf", 3.0); } catch (e) {} }
  }

  // ============================================================
  //  §8  THE NEWS. The office TV is a set like every other in the game
  //  (city/television.js); the stories are city/newsroom.js's. This file only
  //  writes the presidency's own headlines into them.
  // ============================================================
  function news(headline, opts) {
    opts = opts || {};
    const N = CBZ.news;
    if (!N || !N.push) return false;
    return N.push(clean(headline), {
      sub: opts.sub || "", cat: opts.cat || "", kind: opts.kind,
      look: opts.poll ? "poll" : null, phone: !opts.quiet,
    });
  }

  const ORDER_NEWS = {
    address: ["The President addresses the nation", "POLITICS"],
    emergency: ["State of emergency declared", "SECURITY"],
    crackdown: ["Troops break up a private army", "SECURITY"],
    wall: ["Work begins on the Saltlands wall", "BORDER"],
    bureau: ["Bureau agents move on a terror cell", "SECURITY"],
    pardon: ["The President signs a pardon", "JUSTICE"],
    fascism: ["The President declares a single state", "POLITICS"],
    communism: ["The state takes control of the market", "ECONOMY"],
    crown: ["The President takes the crown", "POLITICS"],
    curfew: ["Night curfew ordered in the capital", "SECURITY"],
    surge: ["Police surge ordered", "SECURITY"],
    martial: ["Soldiers deployed on city streets", "SECURITY"],
    guard: ["The President's protection is doubled", "SECURITY"],
    police: ["New money for the police", "ECONOMY"],
    taxup: ["Taxes go up", "ECONOMY"],
    taxdown: ["Taxes cut", "ECONOMY"],
    amnesty: ["General amnesty declared", "JUSTICE"],
  };

  // ============================================================
  //  §9  THE WORLD WRITES MATTERS. Every line reads the state as it is.
  // ============================================================
  function whoOf(role) { return person(role); }
  function foreignCaller() {
    const h = seatH();
    const mine = h ? h.id : "republic";
    const NAMES = { republic: "the Republic", veridia: "Veridia", kesh: "Kesh", solara: "Solara", mbeya: "the Mbeya Federation" };
    const ids = ["veridia", "kesh", "solara", "mbeya", "republic"].filter(function (x) { return x !== mine; });
    let best = ids[0], bv = 0;
    if (CBZ.relations && CBZ.relations.get) {
      for (let i = 0; i < ids.length; i++) {
        let v = 0; try { v = CBZ.relations.get(mine, ids[i]); } catch (e) {}
        if (Math.abs(v) >= Math.abs(bv)) { bv = v; best = ids[i]; }
      }
    } else best = ids[strHash(mine + day()) % ids.length];
    let nm = NAMES[best] || best;
    if (CBZ.polity && CBZ.polity.get) { try { const r = CBZ.polity.get(best); if (r && r.name) nm = r.name; } catch (e) {} }
    return { id: best, mine: mine, name: nm, rel: bv };
  }
  function rel(kind, mag, who) {
    if (!CBZ.relations || !CBZ.relations.event || !who) return;
    try { CBZ.relations.event(who.mine, who.id, kind, mag); } catch (e) {}
  }
  function S() { return status() || {}; }
  function th() { return (status() || {}).threat || { members: 0, supply: 0, intel: false, armed: false }; }
  function attacksLine() {
    const n = M.counts.attacks;
    return n ? (n === 1 ? "There has been one attack this term." : "There have been " + n + " attacks this term.") : "There haven't been any attacks yet.";
  }

  // ---- the daily folders --------------------------------------------------
  function secFolder(d) {
    const T = th(), s = S();
    const out = [];
    if (s.wall && !s.wall.ordered && btn("wall").ok) out.push({
      id: "f:wall:" + d, topic: "wall", kind: "security", who: whoOf("general"),
      memo: { dept: "Border Protection", subject: "A wall on the Saltlands line",
        body: ["The terror cell gets its weapons across the Saltlands border. Right now nothing's stopping them.",
          "Their supply stands at " + (T.supply | 0) + " of 9. " + attacksLine(),
          "The wall would be paid for from the treasury, one section at a time."],
        rec: "Order construction of the wall." },
      yes: { label: "Sign", order: "wall" }, no: { label: "Send back" },
      ifIgnored: function () { news("Border officials say anyone can walk across", { cat: "BORDER" }); },
    });
    if ((M.counts.attacks > 0 || M.counts.protests > 0) && btn("curfew").ok) out.push({
      id: "f:curfew:" + d, topic: "curfew", kind: "security", who: whoOf("police"),
      memo: { dept: "Metropolitan Police", subject: "A night curfew",
        body: [attacksLine() + (M.counts.protests === 1 ? " There has been one street protest." : M.counts.protests ? " There have been " + M.counts.protests + " street protests." : ""),
          "A curfew would keep people off the streets after dark.",
          "People will complain, but it should save lives."],
        rec: "Impose a night curfew in the capital." },
      yes: { label: "Sign", order: "curfew" }, no: { label: "Send back" },
    });
    if (T.armed || T.members > 0) {
      if (btn("surge").ok) out.push({
        id: "f:surge:" + d, topic: "surge", kind: "security", who: whoOf("police"),
        memo: { dept: "Metropolitan Police", subject: "Police to the White House gate",
          body: ["We've identified " + (T.members === 1 ? "one member" : T.members + " members") + " of the terror cell" + (T.intel ? ", and we know where their safehouse is." : ", but we don't know where they're hiding."),
            T.armed ? "They're on the move. Their target is " + (T.target || "not known") + "." : "They haven't made a move yet, but we think they're planning one.",
            "This would put extra officers where the threat is."],
          rec: "Surge the police." },
        yes: { label: "Sign", order: "surge" }, no: { label: "Send back" },
      });
    }
    if (btn("guard").ok) out.push({
      id: "f:guard:" + d, topic: "guard", kind: "security", who: whoOf("aide"),
      memo: { dept: "Protective Detail", subject: "The size of your detail",
        body: ["Your security detail is too small for the threats we're seeing. " + attacksLine(),
          T.members > 0 ? "The cell counts " + T.members + " members and the gate is on their list." : "We don't have any active threats right now.",
          "Extra agents would add to the daily budget."],
        rec: "Enlarge the President's detail." },
      yes: { label: "Sign", order: "guard" }, no: { label: "Send back" },
    });
    if (M.counts.attacks >= 2 && (s.emergency || 0) < 50 && btn("emergency").ok) out.push({
      id: "f:emergency:" + d, topic: "emergency", kind: "security", who: whoOf("general"),
      memo: { dept: "General Staff", subject: "Emergency powers",
        body: [attacksLine(), "Your emergency powers are at " + Math.round(s.emergency || 0) + "%.",
          "Declaring an emergency lets us act without Congress. It'll be controversial."],
        rec: "Declare a state of emergency." },
      yes: { label: "Sign", order: "emergency" }, no: { label: "Send back" },
    });
    return pickOf(out, d, 1);
  }
  function ecoFolder(d) {
    const s = S(), out = [];
    const tr = s.treasury || 0, ap = Math.round(s.approval || 0);
    if (tr < 8000 && btn("taxup").ok) out.push({
      id: "f:taxup:" + d, topic: "taxup", kind: "economy", who: whoOf("treasury"),
      memo: { dept: "The Treasury", subject: "Raising taxes",
        body: ["The treasury holds " + money(tr) + ". For comparison, one Bureau raid costs $6,000.",
          "Every program we're running costs money each day.",
          "Approval is " + ap + "%. A tax increase will hurt that."],
        rec: "Raise taxes." },
      yes: { label: "Sign", order: "taxup" }, no: { label: "Send back" },
      ifIgnored: function () { news("Treasury warns the government is running out of money", { cat: "ECONOMY" }); },
    });
    if (ap < 45 && tr > 20000 && btn("taxdown").ok) out.push({
      id: "f:taxdown:" + d, topic: "taxdown", kind: "economy", who: whoOf("treasury"),
      memo: { dept: "The Treasury", subject: "A tax cut",
        body: ["Approval is " + ap + "%. The treasury holds " + money(tr) + ".",
          "We can afford to give some of that back.", "A tax cut will be popular, but it'll cost us later."],
        rec: "Cut taxes." },
      yes: { label: "Sign", order: "taxdown" }, no: { label: "Send back" },
    });
    if (btn("police").ok) out.push({
      id: "f:police:" + d, topic: "police", kind: "economy", who: whoOf("police"),
      memo: { dept: "Metropolitan Police", subject: "Funding the force",
        body: ["The police are short-staffed. " + attacksLine(),
          "The treasury holds " + money(tr) + ".",
          "This would pay for more officers on the street, permanently."],
        rec: "Fund the police." },
      yes: { label: "Sign", order: "police" }, no: { label: "Send back" },
    });
    if (!out.length && btn("taxup").ok) out.push({
      id: "f:taxup2:" + d, topic: "taxup", kind: "economy", who: whoOf("treasury"),
      memo: { dept: "The Treasury", subject: "The tax rate",
        body: ["The treasury holds " + money(tr) + ".", "Approval is " + ap + "%.", "A small tax increase would cover what we're spending."],
        rec: "Raise taxes." },
      yes: { label: "Sign", order: "taxup" }, no: { label: "Send back" },
    });
    return pickOf(out, d, 2);
  }
  function peopleFolder(d) {
    const s = S(), out = [];
    const ap = Math.round(s.approval || 0);
    if (btn("address").ok && (ap < 55 || (s.scandal || 0) > 20)) out.push({
      id: "f:address:" + d, topic: "address", kind: "people", who: whoOf("press"),
      memo: { dept: "Press Office", subject: "An address to the nation",
        body: ["Approval is " + ap + "%." + ((s.scandal || 0) > 20 ? " The press has a story and they won't drop it." : ""),
          attacksLine(), "It costs $2,000 for airtime. It helps most when people are worried."],
        rec: "Address the nation tonight." },
      yes: { label: "Sign", order: "address" }, no: { label: "Send back" },
    });
    if (btn("amnesty").ok) out.push({
      id: "f:amnesty:" + d, topic: "amnesty", kind: "people", who: whoOf("chief"),
      memo: { dept: "Office of the Attorney General", subject: "A general amnesty",
        body: ["The courts are backed up with minor cases.", "An amnesty would clear minor warrants across the country.",
          "Approval is " + ap + "%. Some people will like it, and some will say we're soft on crime."],
        rec: "Declare a general amnesty." },
      yes: { label: "Sign", order: "amnesty" }, no: { label: "Send back" },
    });
    if (btn("pardon").ok) out.push({
      id: "f:pardon:" + d, topic: "pardon", kind: "people", who: whoOf("chief"),
      memo: { dept: "Office of the Pardon Attorney", subject: "Your outstanding warrants",
        body: ["You have open warrants for your arrest.", "A pardon would clear them, but the press will find out.",
          "Your approval is " + ap + "%."],
        rec: "Sign the pardon." },
      yes: { label: "Sign", order: "pardon" }, no: { label: "Send back" },
    });
    return pickOf(out, d, 3);
  }
  /* THE PILE HE LEFT IS THE PILE HE COMES BACK TO. A folder is a thing with two answers in it and cannot be written down; which
     ones lay there unsigned can, and whoever made them makes the same again (the day's own here, the politics' in politics.js).
     Without it a Continue dealt him a new pile, and a bill that had been on the desk was gone and held up Congress for good. */
  const openIdsNow = function () { return M.folders.filter(function (f) { return f.state === "closed" || f.state === "open"; }).map(function (f) { return String(f.m.id); }); };
  let BACK = null;
  const kept = CBZ.cityKeep ? CBZ.cityKeep("desk", function () {
    return BACK || { v: 1, round: M.folderDay, open: openIdsNow(), counts: M.counts, base: M.base, flags: M.flags, morning: [M.morningDay, M.chiefDay, M.approvalMorning], decisions: M.decisions };
  }) : function () {};
  function deskIn() {
    const v = kept(); if (v === undefined) return;
    for (const f of M.folders) dropFolder(f);
    M.folders = []; M.folderDay = -1; M.counts = { attacks: 0, protests: 0 }; M.missed.length = 0; M.decisions = 0;
    BACK = v && v.v === 1 ? v : null; if (!BACK) return;
    M.later.length = 0;                               // (nobody is sworn in again, or welcomed)
    M.counts = v.counts; M.flags = v.flags || {}; M.base = v.base; M.morningDay = v.morning[0]; M.chiefDay = v.morning[1]; M.approvalMorning = v.morning[2]; M.decisions = v.decisions | 0;
  }
  function pileIn() {
    const v = BACK, d = day();
    if (v.round === round()) M.folderDay = v.round;
    if (v.round === round()) for (const gen of [crisisFolder, secFolder, ecoFolder, peopleFolder]) { let m = null; try { m = gen(+((v.open.find(function (q) { return /^f:\w+:\d+$/.test(q); }) || "").split(":")[2] || d)); } catch (e) {} if (m && v.open.indexOf(String(m.id)) >= 0) { m.via = "folder"; m.expires = 1e9; offer(m); } }
    BACK = null;
    if (CBZ.politics && CBZ.politics.again) CBZ.politics.again(v.open);
  }
  function pickOf(list, d, salt) {
    if (BACK) return list.find(function (m) { return BACK.open.indexOf(String(m.id)) >= 0; }) || null;
    if (!list.length) return null;
    return list[Math.floor(h01(d * 7.13, salt, 5501) * list.length) % list.length];
  }
  function crisisFolder(d) {
    const PP = CBZ.presidentPublic;
    const C = PP && typeof PP.crisis === "function" ? (function () { try { return PP.crisis(); } catch (e) { return null; } })() : null;
    if (!C || !C.folder || M.flags.crisisSigned === C.id) return null;
    const F = C.folder;
    const apply = function (side) {
      M.flags.crisisSigned = C.id;
      const isYes = side === "yes";
      const PM = CBZ.politics;
      if (PM && typeof PM.act === "function") {
        try { PM.act("policy", { by: "self", verbWord: C.id, vec: isYes ? F.yesVec : F.noVec, news: false }); } catch (e) {}
      }
      const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null, pol = w && w.politics;
      if (pol) pol.scandal = Math.max(0, Math.min(100, (+pol.scandal || 0) + (isYes ? (F.yesScandal || 0) : (F.noScandal || 0))));
      shock(isYes ? (F.yesShock || 0) : (F.noShock || 0));
      news(isYes ? F.yesNews : F.noNews, { kind: "breaking", cat: "POLITICS", sub: isYes ? (F.yesSub || "") : (F.noSub || "") });
      if (PP && typeof PP.onCrisisAct === "function") {
        try { PP.onCrisisAct(C.id, side, isYes ? (F.yesAnger || 0) : (F.noAnger || 0)); } catch (e) {}
      }
    };
    return {
      id: "f:crisis:" + C.id + ":" + d, topic: "crisis:" + C.id, kind: "security", who: whoOf(F.role || "chief"),
      memo: { dept: F.dept, subject: F.subject, body: F.body.slice(), rec: F.rec },
      yes: { label: F.yesLabel, run: function () { apply("yes"); } },
      no: { label: F.noLabel, run: function () { apply("no"); } },
      noVerb: F.noLabel,
      ifIgnored: function () { news(F.ignoredNews || ("White House stalls on " + C.title), { cat: "POLITICS" }); },
    };
  }
  function issueFolders() {
    if (BACK && seated()) pileIn();
    const rd = round(), d = day();
    if (M.folderDay === rd) return;
    closeFolderDay();
    M.folderDay = rd;
    if (!seated()) return;
    const n = h01(d * 3.3, 11, 7717) < 0.45 ? 3 : 2;
    const gens = [crisisFolder, secFolder, ecoFolder, peopleFolder];
    const got = [];
    for (let i = 0; i < gens.length; i++) { let m = null; try { m = gens[i](d); } catch (e) { m = null; } if (m) got.push(m); }
    // 2 or 3: drop the least urgent when the day is a two-folder day
    while (got.length > n) got.pop();
    for (let i = 0; i < got.length; i++) { got[i].via = "folder"; got[i].expires = 1e9; offer(got[i]); }
  }

  // ---- reactions: calls and visits ------------------------------------------
  function generalCall(e) {
    const who = whoOf("general");
    const T = th();
    const at = (e && (e.at || (e.where && e.where.name))) || "the market";
    const martialOk = btn("martial").ok;
    const key = martialOk ? "martial" : "surge";
    return offer({
      id: "p:attack:" + day() + ":" + M.counts.attacks, via: "phone", topic: key, who: who, expires: 120,
      line: "Mr. President, the attack at " + at + " is over. " + (T.members > 0 ? "We think there are " + T.members + " more of them still out there. " : "") +
        (martialOk ? "I'd like to put soldiers on the streets tonight. Do I have your okay?" : "I'd like to send extra police there tonight. Do I have your okay?"),
      yes: { label: martialOk ? "Deploy" : "Surge", order: key, reply: "Yes, sir. They'll be out there within the hour." },
      no: { label: "Wait", reply: "Yes, sir. We'll hold off for now." },
      ifIgnored: function () { news("Army says it never got orders after the attack", { cat: "SECURITY" }); shock(-1); },
      missedLine: "The General called you after the attack. You didn't answer, so the army hasn't done anything.",
    });
  }
  function bureauCall() {
    const T = th();
    return offer({
      id: "p:raid:" + day(), via: "phone", topic: "bureau", who: whoOf("bureau"), expires: 150,
      line: "Sir, we found the cell's safehouse. We think there are " + T.members + (T.members === 1 ? " member" : " members") +
        " in there. My agents can raid it tonight. It'll cost about six thousand dollars. Do you want us to go in?",
      yes: { label: "Raid", order: "bureau", reply: "Okay, we're going in. I'll call you when it's done." },
      no: { label: "Watch", reply: "Okay, we'll keep watching. We might lose them if they move, though." },
      ifIgnored: function () { news("Bureau was ready to raid a terror cell but never got approval, sources say", { cat: "SECURITY" }); },
      missedLine: "The Bureau Director called about raiding a safehouse. You didn't answer, so they never went in.",
    });
  }
  function commissionerCall(e) {
    const size = e && e.size ? e.size : 0;
    return offer({
      id: "p:protest:" + day(), via: "phone", topic: "curfew", who: whoOf("police"), expires: 120,
      line: "Mr. President, " + (size ? "there are about " + size + " people" : "there's a crowd") + " protesting downtown and it's getting dark. " +
        "I think we should call a curfew before somebody gets hurt. What do you think?",
      yes: { label: "Curfew", order: "curfew", reply: "Okay, I'll put the order out now." },
      no: { label: "Allow", reply: "Okay. We'll keep our distance and make sure it stays peaceful." },
      ifIgnored: function () { news("Protests continue late into the night", { cat: "THE PEOPLE" }); },
      missedLine: "The Police Commissioner called about a curfew for the protest. You didn't answer.",
    });
  }
  function treasuryCall() {
    const s = S();
    return offer({
      id: "p:tax:" + day(), via: "phone", topic: "taxup", who: whoOf("treasury"), expires: 150,
      line: "Sir, the treasury is down to " + money(s.treasury) + ". We're going to run out of money if we don't do something. I think we need to raise taxes.",
      yes: { label: "Raise taxes", order: "taxup", reply: "Thank you, sir. People aren't going to like it, but we need it." },
      no: { label: "Refuse", reply: "Okay, sir. But I don't know where else we're going to find the money." },
      ifIgnored: function () { news("Treasury warns the government is running out of money", { cat: "ECONOMY" }); },
      missedLine: "The Treasury Secretary called about raising taxes. You didn't answer, and we're still short on money.",
    });
  }
  function whipCall() {
    const s = S();
    return offer({
      id: "p:whip:" + day(), via: "phone", topic: "address", who: whoOf("whip"), expires: 150,
      line: "Mr. President, you're at " + Math.round(s.approval || 0) + "%, and the party's getting nervous. I think you should go on TV and talk to people.",
      yes: { label: "Address", order: "address", reply: "Great. Keep it short and be honest with them." },
      no: { label: "Not now", reply: "Okay, but the party's not going to stay quiet about this." },
      ifIgnored: function () { news("Party leaders ask why the President isn't speaking out", { cat: "POLITICS" }); shock(-1); },
      missedLine: "The party whip called about your poll numbers. You didn't answer, and now they're talking to reporters.",
    });
  }
  function campaignCall() {
    const s = S(), E = s.election || {};
    const pol = E.polling != null ? Math.round(E.polling) + "%" : Math.round(s.approval || 0) + "%";
    return offer({
      id: "p:election:" + E.voteDay, via: "phone", topic: "address", who: whoOf("whip"), expires: 150,
      line: "Sir, the election's " + inWords(E.voteDay - day()) + ". We're polling at " + pol + ". One more speech on TV could really help us.",
      yes: { label: "Address", order: "address", reply: "Great, I'll let the networks know." },
      no: { label: "Reject", reply: "Okay. I hope you're right, sir." },
    });
  }
  // (the President game's foreign callers are the real leaders, city/president_game.js)
  function foreignOff() { return !!(CBZ.presGame && CBZ.presGame.on); }
  function ambassadorWall() {
    if (foreignOff()) return null;
    const f = foreignCaller();
    return offer({
      id: "p:foreign:wall", via: "phone", topic: "foreign", who: { name: "The ambassador of " + f.name, role: "foreign" }, expires: 150,
      line: "Mr. President, we're worried about the wall you're building at the Saltlands. A lot of our trade goes through there. Could you keep the crossings open?",
      yes: { label: "Refuse", run: function () { rel("border", 8, f); shock(1); }, reply: "I'm sorry to hear that. I'll let my government know." },
      no: { label: "Concede", run: function () { rel("trade", 6, f); }, reply: "Thank you, Mr. President. We really appreciate that." },
      ifIgnored: function () { rel("insult", 4, f); news(f.name + " says the President ignored its calls", { cat: "WORLD" }); },
      missedLine: "The ambassador of " + f.name + " called about the wall. You didn't answer, and they're pretty upset.",
    });
  }
  function ambassadorAid() {
    if (foreignOff()) return null;
    const f = foreignCaller();
    return offer({
      id: "p:foreign:aid:" + day(), via: "phone", topic: "aid", who: { name: "The ambassador of " + f.name, role: "foreign" }, expires: 120,
      line: "Mr. President, we saw the news about the attack and we're so sorry. We'd like to send five thousand dollars for the victims and the police. Would that help?",
      yes: { label: "Accept", run: function () { const h = seatH(); if (h && h.rec) h.rec.treasury = (h.rec.treasury || 0) + 5000; rel("aid", 6, f); news(f.name + " sends aid after the attack", { cat: "WORLD" }); }, reply: "Of course. We'll send it over right away." },
      no: { label: "Reject", run: function () { rel("insult", 3, f); }, reply: "I understand. The offer stands if you change your mind." },
    });
  }
  function armedAide(e) {
    const T = th();
    return offer({
      id: "a:armed:" + day(), via: "aide", urgent: true, topic: "surge", who: whoOf("aide"), expires: 45,
      line: "Sir, please stay away from the windows. We just got word the terror cell is on the move" + (T.target ? ", and they may be headed for " + T.target : "") + ". Can I send more police to the gate?",
      yes: { label: "Send police", order: "surge", reply: "Right away. Please stay inside, sir." },
      no: { label: "Stay", reply: "Okay, sir. Then my agents are staying right outside your door." },
    });
  }
  /* INTELLIGENCE COMES FIRST (city/presidency.js THE PLOT): the CIA Director
     says it, or whoever of the others still has the job, days before it comes. */
  function plotVoice() {
    const PS = CBZ.presidentStaff, free = function (r) { return !(PS && PS.vacant && PS.vacant(r)); };
    return ["cia", "bureau", "ss", "general", "chief"].filter(free)[0] || null;
  }
  // he said he would call when they had them
  function plotOver(e) {
    const role = plotVoice();
    if (!role) return null;
    return offer({
      id: "p:plotover:" + day(), via: "phone", topic: "security", who: whoOf(role), expires: 200, briefOnly: true,
      line: e.phase === "over" ? "It's over, sir. We got all of them."
        : e.gate ? "We got them, sir. We stopped three men with rifles on their way to the house." : "We got them, sir. We stopped a truck full of armed men outside " + (CBZ.presidency && CBZ.presidency.cellPlace ? CBZ.presidency.cellPlace().town : "Dry Gulch") + ".",
    });
  }
  function plotCall(e) {
    const role = plotVoice();
    if (!role) return null;
    const why = e.cause === "war" ? "It's because of the war, and " + (e.who || "somebody overseas") + " is paying for it."
      : e.cause === "killing" ? "They want revenge for " + (e.who || "the man you had killed") + "."
      : e.cause === "anger" ? "Some of the " + (e.who || "protesters") + " have been buying guns."
      : "It's the cell in the Saltlands, and they're heavily armed.";
    return offer({
      id: "p:plot:" + day(), via: "phone", urgent: true, topic: "security", who: whoOf(role), expires: 150, wait: 25,
      line: e.again ? "Sir, we never heard back from you about the attack " + (e.gate ? "on the house" : "at the market") + ". It's going to happen within the hour. Can we stop them?" : "Sir, we think somebody's planning an attack " + (e.gate ? "on the house" : "at the Dry Gulch market") + ". " + why + " It could be just a few hours away. Do you want us to go after them?",
      yes: { label: "Stop them", reply: "Yes, sir. I'll call you as soon as we have them.", run: function () { const p = P(); if (p && p.guardPlot) p.guardPlot(); } },
      no: { label: "Wait", reply: "Okay, sir. Please stay inside and keep away from the windows.", run: function () { const p = P(); if (p && p.letPlot) p.letPlot(); } },
      missedLine: "Intelligence called to warn you about a possible attack. You didn't answer.",
    });
  }
  function pressAide(drop) {
    const s = S();
    return offer({
      id: "a:press:" + day(), via: "aide", urgent: true, topic: "address", who: whoOf("press"), expires: 120,
      line: "Sir, it's been a rough day. Your approval dropped " + drop + " points, it's at " + Math.round(s.approval || 0) + "% now. The networks will give you ten minutes tonight if you want to say something.",
      yes: { label: "Address", order: "address", reply: "Great, I'll write you something short." },
      no: { label: "Reject", reply: "Okay, sir. It's your call." },
    });
  }
  function scheduleWords() {
    const PP = CBZ.presidentPublic;
    let list = null;
    if (PP && typeof PP.schedule === "function") { try { list = PP.schedule(); } catch (e) { list = null; } }
    else { const p = P(); if (p && typeof p.schedule === "function") { try { list = p.schedule(); } catch (e) { list = null; } } }
    if (!Array.isArray(list) || !list.length) return "";
    const nowT = CBZ.dayTime ? CBZ.dayTime() : 0;
    const parts = [];
    for (let i = 0; i < list.length && parts.length < 2; i++) {
      const a = list[i];
      if (!a || a.t1 != null && a.t1 < nowT) continue;
      const hr = a.hour0 != null ? a.hour0 : ((((a.t0 % 1) + 1) % 1) * 24 + 6) % 24;   // phase 0 of the day clock is 06:00
      const place = a.place && a.place.name ? a.place.name : "the city";
      const verb = a.kind === "speech" ? "you speak at " : a.kind === "motorcade" ? "the motorcade to " : "a visit to ";
      parts.push(hourWords(hr) + ", " + verb + place + ".");
    }
    return parts.join(" ");
  }
  function hourWords(h) {
    const hh = Math.round(h) % 24;
    if (hh === 12) return "Noon";
    if (hh === 0) return "Midnight";
    const W = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven"];
    return W[hh % 12] + (hh < 12 ? " in the morning" : hh < 18 ? " this afternoon" : " tonight");
  }
  function chiefVisit(first) {
    if (!first && M.chiefDay === sunDay()) return null;
    // (nobody comes in with the day while a crowd is in the house: she comes when it is over)
    if (CBZ.presStorm && CBZ.presStorm.crowdOn && CBZ.presStorm.crowdOn()) { M.later.push({ at: CLOCK + 20, fn: function () { chiefVisit(first); } }); return null; }
    // no Chief of Staff, nobody walks in with the day
    if (CBZ.presidentStaff && CBZ.presidentStaff.vacant && CBZ.presidentStaff.vacant("chief")) return null;
    M.chiefDay = sunDay();
    const s = S();
    const PP = CBZ.presidentPublic;
    const told = first && PP && PP.firstBrief ? (function () { try { return PP.firstBrief(); } catch (e) { return ""; } })() : "";
    const bits = [];
    if (told) {
      bits.push(told);
    } else {
      if (first) bits.push("Welcome, Mr. President. The press room's packed downstairs.");
      else bits.push(greeting());
      const sch = scheduleWords();
      if (sch) bits.push(sch);
      const wait = waitingCalls();
      if (wait.length) bits.push(speaker(wait[wait.length - 1].who, false) + " is waiting for you to call back.");
      else if (M.missed.length) {
        const m = M.missed[M.missed.length - 1];
        bits.push(m.missedLine || (speaker(m.who, false) + " tried to call you, but you didn't answer."));
      }
      M.missed = wait;
      if (M.flags.unsigned) { bits.push(M.flags.unsigned === 1 ? "You left a folder unsigned yesterday, so I sent it back." : M.flags.unsigned + " folders went back unsigned yesterday."); M.flags.unsigned = 0; }
      const live = liveFolders();
      if (!first && live) bits.push(live + (live === 1 ? " folder" : " folders") + " on your desk.");
      if (s.election && s.election.voteDay != null && s.election.voteDay - s.day <= 2 && s.election.voteDay >= s.day) bits.push("The election's " + inWords(s.election.voteDay - s.day) + ".");
    }
    return offer({
      id: "a:chief:" + sunDay() + (first ? ":first" : ""), via: "aide", urgent: true, topic: "schedule", who: whoOf("chief"), expires: 200,
      briefOnly: true,
      line: bits.join(" "),
      yes: { label: "Understood" },
      no: { label: "Dismiss" },
    });
  }

  // the bus
  function wire() {
    const p = P();
    if (M.wired || !p || typeof p.on !== "function") return;
    M.wired = true;
    const on = function (evt, fn) { try { p.on(evt, fn); } catch (e) {} };
    on("sworn", function (e) {
      const stay = !!(e && e.stay); if (!stay) { SPAWN.pending = true; SPAWN.until = CLOCK + 30; SPAWN.relocs = 0; SPAWN.settle = 0; SPAWN.sat = false; }
      M.phoneQ.length = 0; M.aideQ.length = 0; M.missed.length = 0; M.flags = {};
      M.morningDay = M.chiefDay = stay ? -1 : sunDay();          // the welcome below IS today's visit
      M.base = day(); M.folderDay = -1;
      M.approvalMorning = null;
      // the headline itself arrives through presidency.js's big() -> news()
      M.later.push({ at: CLOCK + 1.0, fn: issueFolders });
      if (!stay) M.later.push({ at: CLOCK + 2.2, fn: function () { chiefVisit(true); } });
      M.lastCallEnd = CLOCK;       // first call no sooner than CALL_GAP after taking office
    });
    on("order", function (e) {
      if (!e || !e.ok) return;
      const n = ORDER_NEWS[e.key];
      if (n) news(n[0], { cat: n[1], poll: e.key === "address" });
      _btns = null;
    });
    on("plot", function (e) { if (!e || !seated()) return; if (e.phase === "warned") plotCall(e); else if (e.phase === "stopped" || e.phase === "over") plotOver(e); });
    on("attack-armed", function (e) {
      if (e && e.eta != null && seated()) armedAide(e);
    });
    on("attack", function (e) {
      e = e || {};
      M.counts.attacks++;
      news("Attack at " + (e.at || "the market"), { kind: "breaking", cat: "SECURITY", sub: e.real ? "Gunmen opened fire" : "Casualties reported" });
      if (!seated()) return;
      M.later.push({ at: CLOCK + 12, fn: function () { generalCall(e); } });
      if (h01(day(), M.counts.attacks, 881) < 0.5) M.later.push({ at: CLOCK + 70, fn: ambassadorAid });
    });
    on("raid", function (e) {
      if (!e || e.phase) return;
      news(e.won ? "Bureau raid breaks a terror cell" : "Bureau raid goes wrong", { kind: e.won ? "story" : "breaking", cat: "SECURITY" });
    });
    on("impeach", function (e) {
      news(e?.headline || "Lawmakers introduce articles of impeachment against president", { kind:"breaking", cat:"POLITICS", sub:e?.sub || "" });
    });
    on("campaign", function (e) { news("The race is on" + (e && e.challenger ? ": " + e.challenger + " challenges the President" : ""), { cat: "ELECTION", poll: true }); });
    on("reelected", function () { news("The President wins a second term", { kind: "breaking", cat: "ELECTION", poll: true }); });
    on("defeated", function () { news("The President loses the election", { kind: "breaking", cat: "ELECTION" }); });
    on("arrest", function (e) {
      news("Marshals begin search for former president", { kind:"breaking", cat:"CRIME",
        sub:e?.why ? "The warrant lists " + e.why.charAt(0).toLowerCase() + e.why.slice(1) : "" });
    });
    on("speech", function (e) {
      e = e || {};
      const n = e.crowd | 0;
      news(n ? "A crowd of " + n + " hears the President" : "The President speaks", {
        cat: "POLITICS", poll: true,
        sub: (e.protesters | 0) ? (e.protesters | 0) + " protesters in the crowd" : "",
      });
    });
    on("protest", function (e) {
      e = e || {};
      if (e.phase && e.phase !== "start") return;
      M.counts.protests++;
      if (!e.duel && seated() && CLOCK > 18) commissionerCall(e);
    });
    on("security", function (e) {
      if (e && e.level === "evac") news("Security alert at the White House", { kind: "breaking", cat: "SECURITY" });
    });
    on("assassinated", function (e) {
      e = e || {};
      if (e.reported) return;
      const v = e.victim?.name && e.victim.name !== "Someone" ? e.victim.name : "The President";
      news(v + (e.reason && e.reason !== "assassination" ? " killed in " + e.reason : " assassinated"), { kind: "breaking", cat: "NATION", sub: e.successor && e.successor.name ? e.successor.name + " takes the oath" : "" });
    });
    on("lockdown", function (e) { if (e && e.active) news("The capital is in lockdown", { kind: "breaking", cat: "SECURITY", sub: e.reason ? clean(e.reason) : "" }); });
    // whoever is on his way to you, or sits there: he gets up and goes
    on("ousted", function () { if (GUEST.v) turnBack("ousted", null, "the President was thrown out of office"); clearDesk(); });
    on("succession", function (e) {
      const n = e && e.successor && e.successor.name ? e.successor.name : null;
      news(n ? n + " takes the oath of office" : "A new head of state takes the oath", { kind: "breaking", cat: "NATION" });
    });
    on("cabinet-death", function (e) {
      e = e || {};
      const n = e.name || (e.person && e.person.name);
      if (n) news(n + " killed", { kind: "breaking", cat: "NATION", sub: e.role ? clean(e.role) : "" });
    });
    on("appearance", function (e) {
      if (!e || e.phase !== "start") return;
      const pl = e.place && e.place.name ? e.place.name : "the city";
      news("The President appears at " + pl, { cat: "POLITICS" });
    });
    on("decision", function (e) {
      // what the office decided out loud; ignored matters report themselves
      if (!e || e.choice !== "no" || e.source === "phone") return;
      if (e.topic === "wall") news("The President shelves the border wall", { cat: "BORDER" });
    });
  }

  // periodic world checks (every 2 s)
  let checkAcc = 0;
  function worldChecks() {
    if (!seated()) return;
    const s = S(), T = s.threat || {}, d = day(), rd = round(), sd = sunDay();
    if (M.approvalMorning == null) M.approvalMorning = Math.round(s.approval || 0);
    if (T.intel && T.members > 0 && btn("bureau").ok && M.flags.raidDay !== rd) { M.flags.raidDay = rd; bureauCall(); }
    if ((s.approval || 0) < 35 && M.flags.whipDay !== rd && btn("address").ok) { M.flags.whipDay = rd; whipCall(); }
    const E = s.election || {};
    if (E.voteDay != null && E.voteDay - d >= 1 && E.voteDay - d <= 2 && M.flags.electionCall !== E.voteDay && btn("address").ok) {
      M.flags.electionCall = E.voteDay; campaignCall();
    }
    if ((s.treasury || 0) < 6000 && M.flags.taxDay !== rd && btn("taxup").ok) { M.flags.taxDay = rd; treasuryCall(); }
    if (s.wall && s.wall.ordered && !M.flags.wallCall) { M.flags.wallCall = true; M.later.push({ at: CLOCK + 50, fn: ambassadorWall }); }
    const drop = (M.approvalMorning | 0) - Math.round(s.approval || 0);
    if (drop >= 5 && M.flags.pressDay !== rd && btn("address").ok) { M.flags.pressDay = rd; pressAide(drop); }
    // the Chief of Staff's morning walk-in: the first time you are in the office each day
    if (M.morningDay !== sd && hour() < 20 && ROOM.rec && inOffice(ROOM.rec)) { M.morningDay = sd; chiefVisit(false); }
    for (let i = 0; i < M.folders.length; i++) if (M.folders[i].state === "closed") refreshBlocked(M.folders[i]);
  }

  // ============================================================
  //  §10  YOU START AT YOUR DESK.
  // ============================================================
  const SPAWN = { pending: false, sat: false, until: 0, relocs: 0, settle: 0, sessionChecked: false, lastReloc: -1e9 };
  function deskPoint() {
    const rec = office();
    if (!rec) return null;
    const d = rec.landmarks.presidentialDesk, A = rec.approach;
    return { x: d.x + A.nx * THRONE_BACK, y: rec.floorY, z: d.z + A.nz * THRONE_BACK, heading: faceDoor(rec) };
  }
  function spawnPoint(rec) {
    const dp = deskPoint();
    if (!dp || !rec) return dp;
    const presGame = !!(CBZ.presGame && CBZ.presGame.on);
    if (presGame) return dp;
    const d = rec.landmarks.presidentialDesk, A = rec.approach;
    return { x: d.x - A.nx * 1.10, y: rec.floorY, z: d.z - A.nz * 1.10, heading: dp.heading };
  }
  function relocateToDesk(rec) {
    const Pp = player(), dp = deskPoint(), sp = spawnPoint(rec);
    if (!Pp || !Pp.pos || !dp || !sp || Pp.dead || Pp.driving) return false;
    if (CBZ.propStand && (Pp._propSeat || Pp._propBed)) { try { CBZ.propStand(Pp, { instant: true }); } catch (e) {} }
    const presGame = !!(CBZ.presGame && CBZ.presGame.on);
    // Gang City starts the President ON HIS FEET right in front of the Resolute
    // desk (clear of desk and chair, free to walk straight out to the gate or
    // turn to the desk, zero "STAND UP" clutter). Standalone games/president.html
    // keeps the seated FPS briefing start.
    const A = rec.approach;
    const standX = presGame ? dp.x - A.nx * 0.25 : sp.x, standZ = presGame ? dp.z - A.nz * 0.25 : sp.z;
    Pp.pos.set(standX, rec.floorY + 0.02, standZ);
    Pp.vy = 0; Pp.grounded = true;
    if (Pp._phys) { Pp._phys.air = false; Pp._phys.vx = Pp._phys.vz = Pp._phys.vy = 0; }
    if (CBZ.roomHere) { try { CBZ.roomHere(Pp.pos); } catch (e) {} }                 // (his office stands before he sees it)
    const ch = CBZ.playerChar;
    if (ch && ch.group) { ch.group.position.copy(Pp.pos); ch.group.rotation.y = sp.heading; }
    if (CBZ.cam) { CBZ.cam.yaw = sp.heading + Math.PI; CBZ.cam.pitch = presGame ? 0.16 : 0.08; }
    if (presGame && CBZ.propNearestSeat && CBZ.propSit) {
      try {
        const seat = CBZ.propNearestSeat(dp.x, dp.z, 0.9, rec.floorY);
        if (seat) CBZ.propSit(Pp, seat, { instant: true });
      } catch (e) {}
    }
    SPAWN.lastReloc = CLOCK;
    return true;
  }
  function tickSpawn(dt) {
    const Pp = player();
    const rec = office();
    // (among people who have seen him he is not lifted out of their hands to his desk, however late the office came)
    if (Pp && !Pp.dead && CBZ.mob && CBZ.mob.knowsHim && CBZ.mob.knowsHim()) { SPAWN.pending = false; SPAWN.sessionChecked = true; return; }
    // Opening without a saved position, once the office exists.
    if (!SPAWN.sessionChecked && rec && seated() && Pp && Pp.pos) {
      SPAWN.sessionChecked = true;
      const site = (P() && P().site) ? (function () { try { return P().site(); } catch (e) { return null; } })() : null;
      const R = site && site.rect;
      if (R && Pp.pos.x > R.minX - 20 && Pp.pos.x < R.maxX + 20 && Pp.pos.z > R.minZ - 20 && Pp.pos.z < R.maxZ + 20) {
        SPAWN.pending = true; SPAWN.until = CLOCK + 20; SPAWN.relocs = 0; SPAWN.settle = 0; SPAWN.sat = false;
        if (M.morningDay !== sunDay()) { M.morningDay = sunDay(); M.later.push({ at: CLOCK + 5, fn: function () { chiefVisit(false); } }); }
      }
    }
    if (!SPAWN.pending) return;
    if (CLOCK > SPAWN.until) { SPAWN.pending = false; return; }
    if (!rec || !Pp || !Pp.pos || Pp.dead || Pp.driving) return;
    SPAWN.sessionChecked = true;
    const dp = spawnPoint(rec);
    const at = Math.abs(Pp.pos.y - rec.floorY) < 1.2 && Math.hypot(Pp.pos.x - dp.x, Pp.pos.z - dp.z) < 1.6;
    // HE GOT UP. Once he has sat in the chair, standing out of it or walking
    // is the player's own choice and the spawn is over. (This used to yank a
    // President who stood up and walked out of the office inside the 20-30 s
    // window back into the chair, up to five times: leave the floor, or go
    // 30 m, and you were at the desk again. Owner: "I literally can't get
    // out of the fucking Oval Office.")
    const presGame = !!(CBZ.presGame && CBZ.presGame.on);
    if (at && (presGame ? Pp._propSeat : SPAWN.relocs > 0)) SPAWN.sat = true;
    if (SPAWN.sat && ((presGame && !Pp._propSeat) || (Pp.speed || 0) > 0.1)) { SPAWN.pending = false; return; }
    if (at) {
      SPAWN.settle += dt;
      if (SPAWN.settle > 3.0) SPAWN.pending = false;       // he is at his desk and staying there
      return;
    }
    SPAWN.settle = 0;
    // someone else (the origin, the swear-in) put the body elsewhere after us:
    // put it back, a few times, then trust whoever moved it.
    if (SPAWN.relocs >= 5) { SPAWN.pending = false; return; }
    if (CLOCK - SPAWN.lastReloc < 0.4) return;
    if (SPAWN.relocs > 0 && CLOCK - SPAWN.lastReloc > 4) {
      // four seconds after we seated him he walked off on his own: his choice
      const far = Math.hypot(Pp.pos.x - dp.x, Pp.pos.z - dp.z);
      if (far < 30 && Math.abs(Pp.pos.y - rec.floorY) < 1.2) { SPAWN.pending = false; return; }
    }
    SPAWN.relocs++;
    relocateToDesk(rec);
  }

  // ============================================================
  //  §11  INTERACTIONS — verbs on the objects.
  // ============================================================
  let zonesWired = false;
  function yGate(y) { const Pp = player(); return !(Pp && Pp.pos && isFinite(y) && Math.abs(Pp.pos.y - y) > 2.2); }
  // THE PHONE: E is Answer while it rings. Otherwise E is Call: you ring the
  // office with something waiting for you (the first call in the queue), or
  // the one whose business is most pressing today. Whoever it is, it is the
  // same conversation a ringing call would have been.
  function placeCall() {
    if (M.ringing) { answer(); return; }
    if (M.onCall || READ.f || AIDE.talking) return;
    let m = M.phoneQ.length ? M.phoneQ.shift() : null;
    if (!m) {
      const T = th(), st0 = S();
      const gen = (T.members > 0 && T.intel) ? bureauCall : ((st0.treasury | 0) < 4000 ? treasuryCall : whipCall);
      let id = null;
      try { id = gen(); } catch (e) { id = null; }
      for (let i = 0; i < M.phoneQ.length; i++) if (M.phoneQ[i].id === id) { m = M.phoneQ.splice(i, 1)[0]; break; }
    }
    if (!m) return;
    M.onCall = m;
    if (CBZ.sfx) { try { CBZ.sfx("switch", { vol: 0.5 }); } catch (e) {} }
    liftHandset();
    converse(m, "phone", function () { M.later.push({ at: CLOCK + 3.0, fn: function () { hangUp(); } }); });
  }
  /* GOVERN (hold E on the desk) is gone: sitting is the chair's own verb,
     the day's folders arrive on their own once you hold the seat, and the
     Chief of Staff walks in each morning. It was a button for a menu. */
  // the word on a folder's button: "Sign it" -> "Sign", "Send it back" -> "Send back"
  function verbWord(label, dflt) {
    const s = clean(label || "").replace(/[.!]+$/, "").trim();
    if (!s) return dflt;
    const w = s.replace(/^send it back$/i, "Send back").replace(/^(\w+) it$/i, "$1");
    // a decision prints as authored ("Raise taxes", not "Raise")
    const VW = CBZ.cityVerbWord;
    return VW && VW.keep ? VW.keep(w) : w;
  }
  const FOLDER_TGTS = [];
  function wireZones() {
    if (zonesWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    zonesWired = true;
    // THE PHONE. Tap it (or E): Answer while it rings, Call when it is quiet
    // (whoever has business waiting), and Dial on the wheel (the call log and
    // the directory, city/phone_apps.js). Its target says exactly where the
    // phone is (ay), so a finger on it finds it.
    CBZ.interactions.registerZone({
      id: "presoffice-phone", kind: "presphone", radius: 2.3, prio: 15,
      find: function (px, pz) {
        if (!ROOM.phone || !ROOM.rec || M.onCall || READ.f || !seated()) return null;
        const w = phoneWorld();
        if (!w || !yGate(ROOM.rec.floorY)) return null;
        const dx = w.x - px, dz = w.z - pz;
        return dx * dx + dz * dz < 2.3 * 2.3 ? { x: w.x, y: w.y, z: w.z, ay: w.y + 0.05, ar: 0.11, kind: "presphone" } : null;
      },
      options: [{
        id: "presoffice-answer", slot: "e", prio: 22, campaignSafe: true,
        label: "Answer",
        canShow: function () { return !!M.ringing; },
        onSelect: function () { answer(); },
      }, {
        id: "presoffice-call", slot: "e", prio: 20, campaignSafe: true,
        label: "Call",
        canShow: function () { return !M.ringing && seated() && !READ.f && !AIDE.talking; },
        onSelect: function () { placeCall(); },
      }, {
        // the wheel: dial anyone yourself, through the one directory
        // (city/phone_apps.js Calls: the log, the cabinet, the press
        // secretary, foreign leaders; "I need your resignation" lives there)
        id: "presoffice-dial", prio: 12, campaignSafe: true,
        label: "Dial",
        canShow: function () { return !M.ringing && !M.onCall && seated() && !READ.f && !!CBZ.phoneOpen; },
        onSelect: function () { try { CBZ.phoneOpen("calls"); } catch (e) {} },
      }],
    });
    // THE FOLDERS. Each one on the desk is one pending matter (a bill, an
    // executive order, a pardon, a briefing, the pollster's read). Tap it (or
    // look at it, E): he opens it on the blotter and reads it. Then E signs
    // (the matter's own word: Sign, Pardon, File), hold E is its no (Veto,
    // Send back), the wheel can put it down undecided. Decided, it is filed.
    if (!CBZ.interactions.registerFixtures) return;
    CBZ.interactions.registerFixtures({
      id: "presoffice-folders", kind: "presfolder", prio: 16,
      reach: function () { return 2.4; },
      dot: function (t) { return t.f === READ.f ? -1 : 0.3; },
      list: function () {
        if (!ROOM.desk || !ROOM.rec || READ.closing || !yGate(ROOM.rec.floorY) || !seated()) return null;
        FOLDER_TGTS.length = 0;
        for (let i = 0; i < M.folders.length; i++) {
          const f = M.folders[i];
          if (!f.tgt) continue;
          if (READ.f ? f === READ.f && f.state === "open" : f.state === "closed") FOLDER_TGTS.push(f.tgt);
        }
        return FOLDER_TGTS;
      },
      name: function () { return ""; },
      verbs: [{
        id: "presfolder-open", slot: "e", prio: 22,
        label: "Open",
        canShow: function (t) { return !READ.f && !CBZ.presBookOpen && t.f.state === "closed"; },
        onSelect: function (t) { if (!READ.f && t.f.state === "closed") openFolder(t.f); },
      }, {
        id: "presfolder-sign", slot: "e", prio: 22,
        label: function (t) { return t.f.blocked ? "Put down" : verbWord(t.f.m.yes.label, t.f.m.info ? "File" : "Sign"); },
        canShow: function (t) { return READ.f === t.f && t.f.state === "open" && !READ.closing; },
        onSelect: function (t) { if (READ.f !== t.f) return; if (t.f.blocked) shutFolder(); else signFolder(); },
      }, {
        id: "presfolder-no", hold: true, prio: 20,
        label: function (t) { return t.f.m.noVerb || verbWord(t.f.m.no.label, "Send back"); },
        canShow: function (t) { return READ.f === t.f && t.f.state === "open" && !READ.closing && !t.f.m.info && !t.f.blocked; },
        onSelect: function (t) { if (READ.f === t.f) returnFolder(); },
      }, {
        id: "presfolder-down", prio: 10,
        label: "Put down",
        canShow: function (t) { return READ.f === t.f && t.f.state === "open" && !READ.closing && !t.f.blocked; },
        onSelect: function (t) { if (READ.f === t.f) shutFolder(); },
      }],
    });
    if (CBZ.interactions.describe) {
      try { CBZ.interactions.describe("presphone", function () { return { label: "", note: "" }; }); } catch (e) {}
    }
  }

  // ============================================================
  //  §12  THE TICK.
  // ============================================================
  function tickLater() {
    for (let i = M.later.length - 1; i >= 0; i--) {
      const L = M.later[i];
      if (CLOCK >= L.at) { M.later.splice(i, 1); try { L.fn(); } catch (e) {} }
    }
  }
  if (CBZ.onNewDay) {
    CBZ.onNewDay(function (d) {
      try {
        if (M.folderDay === round()) return;
        if (!seated()) { closeFolderDay(); M.folderDay = round(); return; }
        M.approvalMorning = null;
        issueFolders();
      } catch (e) {}
    });
  }
  let wasCity = false, _poIdleAcc = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(38.785, function (dt) {
    if (!inCity()) {
      if (wasCity) {
        // the world is gone: our peds and meshes with it
        wasCity = false;
        AIDE.ped = null; AIDE.m = null; AIDE.phase = null; AIDE.out = null; AIDE.lent = null; AIDE.visitM = null; SEC.ped = null; SEC.dead = false;
        WALKERS.length = 0; GONE.length = 0; CARS.length = 0; clearGuest();
        M.ringing = null; M.onCall = null; READ.f = null;
        ROOM.root = null; ROOM.rec = null; ROOM.builtFor = null;
      }
      return;
    }
    wasCity = true;
    if (g.state !== "playing") return;
    deskIn();
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !seated() && !WALKERS.length && !CARS.length && !ROOM.root) return;
    dt = Math.min(0.1, dt || 0);
    CLOCK += dt;
    const _poActive = seated() || WALKERS.length || GONE.length || CARS.length ||
      GUEST.ped || GUEST.v || AIDE.ped || AIDE.out || M.ringing || M.onCall ||
      M.later.length || READ.f || SPAWN.pending || !SPAWN.sessionChecked;
    if (!_poActive) {
      _poIdleAcc += dt;
      if (_poIdleAcc < 1.0) return;
      dt = Math.min(1.0, _poIdleAcc);
      _poIdleAcc = 0;
    } else if (_poIdleAcc) {
      _poIdleAcc = 0;
    }
    wire();
    wireZones();

    // the room: build once the office exists; rebuild when the world does
    const rec = office();
    const root = arenaRoot();
    if (rec && root) {
      if (!ROOM.root || ROOM.root.parent !== root || ROOM.builtFor !== CBZ.govComplexes || ROOM.key !== roomKey(rec)) buildRoom(rec);
      else ROOM.rec = rec;
    } else if (ROOM.root && (!rec || !root)) teardownRoom();
    // (whoever is shown a way is walked, and not only where there is an Oval Office: city/rescue.js runs to you through any house)
    if (!ROOM.root) { if (WALKERS.length) tickWalkers(dt); return; }

    tickSpawn(dt);
    const hush = tickHush(dt);
    tickLater();
    if (!hush) tickPhone(dt);
    tickCord();
    tickWalkers(dt);
    tickGuests(dt);
    tickAide(dt);
    // she is at her desk from past the drawn band (city/peds.js
    // CBZ.pedDrawBand), on any floor; her lines are for the room (40 m)
    if (nearSecDesk()) postSecretary();
    if (nearOffice(ROOM.rec, 40)) { postSecretary(); if (!hush) tickSecretary(); }
    if (READ.f) {
      READ.t += dt;
      // a folder left open for a minute goes back on the pile
      if (READ.t > 75 && !READ.closing) shutFolder();
    }
    checkAcc += dt;
    if (checkAcc >= 2) {
      checkAcc = 0;
      if (seated()) issueFolders();
      if (!hush) worldChecks();
      if (!seated()) {
        // no President in this chair: nothing rings, nobody walks in
        if (M.phoneQ.length || M.aideQ.length || M.ringing) { M.phoneQ.length = 0; M.aideQ.length = 0; M.ringing = null; }
      }
    }
  });

  // THE BUS IS HEARD FROM THE START. The swearing-in fires "sworn" inside
  // the very first run's mode reset, BEFORE any frame has ticked, and this
  // used to subscribe lazily from its own tick: the first President of a
  // page session missed his own oath (no desk, no folders, no Chief of
  // Staff walking in). presidency.js parses before this file.
  wire();

  // ============================================================
  //  §13  PUBLIC.
  // ============================================================
  function audit() {
    return {
      built: !!ROOM.root, office: !!office(), inOffice: !!(ROOM.rec && inOffice(ROOM.rec)),
      ringing: !!M.ringing, onCall: !!M.onCall, phoneQueue: M.phoneQ.length, aideQueue: M.aideQ.length,
      guest: GUEST.v ? GUEST.v.id + ":" + GUEST.phase : null, turnedBack: GUEST.last || null, told: GUEST.told || null, hold: GUEST.hold || null, shut: shut(),
      line: M.onCall ? (LINE.speaker ? "speaker" : (CBZ.deskHandset && CBZ.deskHandset.phase()) || "none") : null,
      aide: AIDE.phase, aideRole: AIDE.m && AIDE.m.who ? AIDE.m.who.role : null, folders: M.folders.map(function (f) { return { id: f.m.id, topic: f.m.topic, state: f.state, blocked: !!f.blocked }; }),
      reading: !!READ.f, stories: CBZ.news ? CBZ.news.stories().length : 0, headline: CBZ.news ? CBZ.news.current().h : null,
      secretary: !!SEC.ped, decisions: M.decisions, missed: M.missed.length, spawnPending: SPAWN.pending,
      desk: deskPoint(),
    };
  }
  // the day in one short sentence, for whoever on the staff you ask
  // (president_staff.js: Talk on the Chief of Staff; a good Chief leads with
  // who on the staff is unhappy)
  function dayLine() {
    if (M.ringing) return "Your phone's ringing, sir.";
    const wait = waitingCalls();
    if (wait.length) return clean(speaker(wait[wait.length - 1].who, false) + " called for you, sir.");
    if (M.missed.length) { const m = M.missed[M.missed.length - 1]; return clean(m.missedLine || (speaker(m.who, false) + " called for you.")); }
    const live = liveFolders();
    if (live) return live === 1 ? "There's a folder on your desk, sir." : live + " folders to sign on your desk, sir.";
    const sch = scheduleWords();
    if (sch) return sch;
    return "Nothing that can't wait, sir.";
  }
  /* THE DESK UNDER THE THUMB (city/president_game.js's touch dock reads this).
     On a phone held upright the eye in the chair sees about 40 degrees across:
     the phone (0.8 m to his right) and the folder pile (0.8 m to his left) are
     off the screen, so "tap the thing" had nothing to tap. These are the same
     verbs the phone and the folders carry (the same functions E fires), listed
     whether or not the thing is on screen. A dock is not on the thing, so its
     words carry the noun. */
  function deskVerbs() {
    const out = [];
    const rec = ROOM.rec, Pp = player();
    if (!rec || !ROOM.desk || !Pp || !Pp.pos || Pp.dead || !inOffice(rec) || !seated()) return out;
    const f = READ.f;
    if (f) {
      if (f.state !== "open" || READ.closing) return out;
      refreshBlocked(f);
      const same = fn => () => { if (READ.f === f && !READ.closing && seated()) fn(); };
      if (f.blocked) { out.push({ id: "fold-down", label: "Put down", run: same(shutFolder) }); return out; }
      out.push({ id: "fold-yes", label: verbWord(f.m.yes.label, f.m.info ? "File" : "Sign"), lead: true, run: same(signFolder) });
      if (!f.m.info) out.push({ id: "fold-no", label: f.m.noVerb || verbWord(f.m.no.label, "Send back"), bad: true, run: same(returnFolder) });
      out.push({ id: "fold-down", label: "Put down", run: same(shutFolder) });
      return out;
    }
    if (M.onCall || AIDE.talking) return out;
    if (M.ringing) out.push({ id: "phone-answer", label: "Answer phone", lead: true, ring: true, run: answer });
    const dp = deskPoint();
    const near = dp && Math.hypot(Pp.pos.x - dp.x, Pp.pos.z - dp.z) < 2.6;
    if (!near) return out;
    const presGame = !!(CBZ.presGame && CBZ.presGame.on);
    const top = topFolder();
    /* ON HIS FEET TOO. He begins standing in front of this desk, and what he can do at it was offered to whoever sat down
       first, which nobody ever asked him to. Not in the first minute: somebody is speaking to him (city/president_rings.js) */
    const open = presGame || Pp._propSeat || !(CBZ.presidentRings && !CBZ.presidentRings.been()) && !AIDE.ped;
    if (top && open) out.push({ id: "fold-open", label: liveFolders() > 1 ? "Folders " + liveFolders() : "Folder", run: function () { openFolder(topFolder()); } });
    if (!M.ringing && seated() && waitingCalls().length > 0) out.push({ id: "phone-call", label: "Call back", run: placeCall });
    // from his chair: the list of everybody he can have brought in here
    if (!M.ringing && seated() && CBZ.phoneOpen && MT() && open) out.push({ id: "send-for", label: "Invite", run: function () { try { CBZ.phoneOpen("calls", { invite: true }); } catch (e) {} } });
    return out;
  }
  CBZ.presidentOffice = {
    // The office can stream in long after Continue restored a position on
    // the grounds. Only a fresh start or a new swearing-in gets desk placement.
    beginRun: function (resumed) {
      SPAWN.sessionChecked = resumed;
      if (resumed) SPAWN.pending = false;
    },
    offer: offer, receive: receive,
    deskVerbs: deskVerbs,
    news: news,
    dayLine: dayLine,
    ringing: function () { return !!M.ringing; },
    here: function () { return inOffice(ROOM.rec); },
    talking: function () { return !!(AIDE.talking || M.onCall || READ.f); },       // somebody has his ear: what can wait, waits
    /* TO THE GATE AND BACK, on foot, for somebody of the house (the Vice President, the two who go ahead of him): the house's
       own ways to the arch, through it, and along the fence to q, a spot between it and the racks. */
    toGate: function (p, q, o) {
      const G = gateway(); if (!G || !p || p.dead) return false; const inn = houseRoute(p.pos, { x: G.inn.x, y: 0, z: G.inn.z }); if (!inn) return false;
      return walkHouse(p, { x: q.x, y: 0, z: q.z, pts: inn.concat([{ x: G.arch.x, z: G.arch.z, y: 0 }, { x: G.arch.x, z: G.arch.z + 2, y: 0 }], outsideRoute({ x: G.arch.x, y: 0, z: G.arch.z + 2 }, { x: q.x, y: 0, z: q.z })) }, o);
    },
    fromGate: function (p, o) {
      const G = gateway(); if (!G || !p || p.dead) return false;
      return walkHouse(p, { x: G.inn.x, y: 0, z: G.inn.z, pts: outsideRoute(p.pos, { x: G.arch.x, y: 0, z: G.arch.z + 2 }).concat([{ x: G.arch.x, z: G.arch.z, y: 0 }, { x: G.inn.x, z: G.inn.z, y: 0 }]) }, o);
    },
    cellCall: cellCall, whip: function () { return whoOf("whip").name; },
    callBack: callBack,
    deskPoint: deskPoint,
    // the office's door and the walk through it (president_staff.js sends
    // its people in and out by these; systems/leave.js removes them unseen)
    doorway: doorway, entryRoute: entryRoute, exitRoute: exitRoute, aisle: aisle, walkOut: walkOut, openDoorAt: openDoorAt, pushFront: pushFront,
    // a spot a body can stand on this floor of the office (nothing within R, 0.45 m)
    standable: function (x, z, R) { const r = ROOM.rec || office(); return r ? clearLine({ x: x, z: z }, { x: x, z: z }, r.floorY, R || 0.45) : true; },
    // nobody gets through the gate just now (president_meet.js: they say so on the phone)
    shut: shut,
    // (anywhere, on any floor; `list` = colsNear() of the room being searched)
    colsNear: colsNear,
    standableAt: function (x, z, y, R, list) { return clearLine({ x: x, z: z }, { x: x, z: z }, y, R || 0.45, list); },
    // anybody of the house walking anywhere in it (§ THE WALK THROUGH THE HOUSE)
    _outside: outsideRoute,
    // harness: send whoever is on his way home again (the gate's own test)
    _dismiss: function () { if (GUEST.v) turnBack("turnedback", null, "shut"); return !GUEST.v; },
    walkHouse: walkHouse, walkCancel: walkCancel, walkInfo: walkInfo, walkBusy: function (p) { return !!walkerOf(p); }, leaveHouse: leaveHouse, houseRoute: houseRoute, mayPlan: mayPlan, leaveWalk: leaveWalk, leaveHold: leaveHold, handOver: handOver, handBack: handBack, frontStep: frontStep, houseOf: houseOf, bodyFor: guestBody,
    // who you sent for: where he is right now (§7b)
    guest: function () { return GUEST.v ? { id: GUEST.v.id, phase: GUEST.phase, ped: GUEST.ped, car: GUEST.car } : AIDE.m && AIDE.m.visit ? { id: AIDE.m.visit.id, phase: "in:" + AIDE.phase, ped: AIDE.ped, car: null } : null; },
    // still carrying him to the chair (the run's first seconds, before he has
    // reached it): protection.js holds the detail's opening muster for this,
    // so the agents are posted where he actually starts
    placing: function () { return !!(SPAWN.pending && !SPAWN.sat && !(SPAWN.settle > 0)); },
    // he is on his grounds and still to be at his desk, or his guards are still to be at their posts round it: the start
    // card stays up until they all are (systems/state.js). He was seen on the lawn and then lifted off it; and with a
    // whole town still coming in he sat there for seconds with nobody near him
    starting: function () {
      if (SPAWN.pending && !SPAWN.sat && !(SPAWN.settle > 0)) return true;
      if (seated() && CBZ.protection && CBZ.protection.mustering && CBZ.protection.mustering()) return true;
      if (SPAWN.pending) return false;
      if (SPAWN.sessionChecked || !seated()) return false; const Pp = player(), site = Pp && Pp.pos && !Pp.dead && !Pp.driving && P() && P().site ? P().site() : null, R = site && site.rect;
      return !!R && Pp.pos.x > R.minX - 20 && Pp.pos.x < R.maxX + 20 && Pp.pos.z > R.minZ - 20 && Pp.pos.z < R.maxZ + 20;
    },
    // the desk's own frame (origin on the worktop centre, x the reader's right,
    // z toward the chair): city/president_book.js lays the briefing book on it
    deskFrame: function () { return ROOM.desk || null; },
    // somebody has the President's attention: a folder open, a call, an aide talking
    busy: function () { return !!(READ.f || M.onCall || AIDE.talking); },
    // what lies on the desk, in the desk frame (tools/president-desk-census.mjs)
    deskParts: function () { return DESK_PARTS.concat(FOLDER_PARTS); },
    // the census builds the desk alone, into a bare group, with n closed
    // folders on the pile and (open) one on the blotter
    _deskSetInto: function (group, n, open) {
      const L = layout0();
      ROOM.desk = group; ROOM.L = L;
      buildDeskSet(group, L);
      FOLDER_PARTS = [];
      for (let i = 0; i < (n | 0); i++) { const fp = folderSlot(L, i, n, "census" + i); FOLDER_PARTS.push(folderBox("folder pile", fp.x, fp.y, fp.z, FW, FT, FD, fp.ry)); }
      if (open) FOLDER_PARTS.push(folderBox("open folder", L.open.x, BLOTTER_TOP, L.open.z, FW * 2, 0.0095, FD, 0));
      return DESK_PARTS.concat(FOLDER_PARTS);
    },
    audit: audit,
    // harness hooks only
    isSecretary: function (ped) { return !!ped && SEC.ped === ped; },
    _aide: AIDE, _M: M, _room: ROOM, _gateway: gateway, _answer: answer, _call: placeCall, _open: function () { openFolder(topFolder()); }, _sign: signFolder,
    _return: returnFolder, _issue: function () { M.folderDay = -1; issueFolders(); },
    _relocate: function () { const r = office(); return r ? relocateToDesk(r) : false; }, _chief: chiefVisit,
    // ---- capture hooks (rAF frozen, stepSim ticks, no input) ----
    _placeAtDesk: function () {
      const r = office();
      if (!r) return null;
      if (!ROOM.root && arenaRoot()) buildRoom(r);
      relocateToDesk(r);
      SPAWN.pending = false;
      return deskPoint();
    },
    _ringNow: function (role) {
      const GEN = {
        general: function () { return generalCall({ at: "the market" }); }, bureau: bureauCall, treasury: treasuryCall,
        police: function () { return commissionerCall({}); }, whip: whipCall, foreign: ambassadorWall, aid: ambassadorAid,
      };
      const gen = GEN[role || "general"] || GEN.general;
      let id = null;
      try { id = gen(); } catch (e) { id = null; }
      let k = -1;
      for (let i = 0; i < M.phoneQ.length; i++) if (M.phoneQ[i].id === id) k = i;
      if (k < 0) return (M.ringing && M.ringing.id === id) ? id : false;
      const m = M.phoneQ.splice(k, 1)[0];
      if (M.ringing) M.phoneQ.unshift(M.ringing);
      M.ringing = m; M.ringT = 0; M.nextBurst = CLOCK + 0.2;
      if (ROOM.lamp) ROOM.lamp.material = ROOM.lampOn;
      return m.id;
    },
    _openFolder: function (i) {
      if (!liveFolders()) { M.folderDay = -1; issueFolders(); }
      const list = M.folders.filter(function (f) { return f.state === "closed"; }).sort(function (a, b) { return rank(b) - rank(a); });
      const f = list[(i | 0)] || list[0];
      if (!f) return null;
      if (READ.f) shutFolder();
      openFolder(f);
      return f.m.id;
    },
    _tv: function () {
      const r = ROOM.rec, w = ROOM.tvWorld;
      if (!r || !w) return null;
      if (CBZ.tv) CBZ.tv.paintNow();
      // the glass faces into the room: the set's own +z, wherever the room hung it
      const dir = new THREE.Vector3(0, 0, 1);
      if (ROOM.tv) { ROOM.tv.updateMatrixWorld(true); dir.transformDirection(ROOM.tv.matrixWorld); }
      return { x: w.x, y: w.y, z: w.z, nx: dir.x, nz: dir.z, w: 1.92, h: 1.08 };
    },
  };
})();
