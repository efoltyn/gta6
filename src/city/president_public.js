/* ============================================================
   city/president_public.js — THE PRESIDENT'S PUBLIC LIFE, IN THE WORLD.

   The President used to have approval as a number and nothing else. This
   file makes power something you can SEE in bodies:

   1. A REAL DIARY. schedule(day) is the President's public programme for
      that calendar day: one or two appearances, deterministic off the world
      seed (CBZ.hash01), so Hitman mode can plan a hit off it and the
      appearance really happens at the time it says. Three kinds:
        speech    - the Mansion balcony most days, sometimes a rally in a
                    real park or on the Capitol plaza
        motorcade - a drive out to a real place and straight back
        visit     - a drive to the Capitol, City Hall, Defence HQ ... a short
                    stay, and back
      A lockdown cancels what is left of the day (cancelled: true).

   2. THE BALCONY. A Truman-style speaking balcony is built here on the
      Mansion's front facade, over the front door, between the two columns
      that flank the doorway: stone deck at the upper floor, a balustrade, two
      corbels under it, a lectern with the seal, two flags, and a BULLETPROOF
      glass screen in front of the lectern (a losBlocker, with the
      balustrade under it). You reach it from the
      state residence upstairs ("Step out"); "Go
      inside" takes you in again.

   3. THE CROWD. For a speech a crowd gathers on the PUBLIC side of the
      railing, in the pen behind the bike racks across from the gate (city/
      perimeter.js), looking up the drive at the balcony; or round the rally
      stage. Never on the grounds: the fence is a wall to every crowd. Its SIZE is the approval rating:
      a handful at 20%, three dozen at 80%. Supporters wave small flags and a
      few hold FOUR MORE YEARS boards; protesters, a bigger share the lower the
      rating and after unpopular orders and attacks, hold signs over their
      heads whose words are what actually happened (NO CURFEW, SOLDIERS OUT,
      WHERE IS THE MONEY ...). They face the balcony and cheer or boo each beat,
      out loud: audio.js crowdVoice, the cheer/boo balance set by approval.

   4. THE SPEECH. When you are the President your Chief of Staff comes to find
      you about 20 seconds before, and you have to physically go. At the
      lectern you give a 3 beat speech; each beat you pick one of two stances
      that fit the moment (read off the real state: attacks, curfew, soldiers,
      treasury, emergency powers) and the crowd answers. Approval moves by how
      well each stance fits. Skip it and the crowd waits, drifts off, and it
      is on the news. An NPC President walks out and does the same by himself.

   5. PROTESTS. A crowd comes to the Mansion gate for a REASON the President
      can know (§5, WHY): an order he gave, somebody he had killed or taken,
      an attack, a war going badly, or the controversy he inherited; the news,
      the boards and the man at the gate all name it. Nobody is born there and
      nobody is born furious (city/mob.js GATHER, TEMPER): a few dozen walk in
      from the streets, thousands follow over some minutes, and how angry they
      get depends on how angry the country is and on what is done to them. You
      can hear it from the house and see it from any window at the front:
      chants, fists, bottles, the racks going over. The man at the gate tells
      you on the radio. They stand in the pen behind the bike racks; uniformed
      officers stand on the strip between it and the gate (protection.js).
      A crowd furious for a while goes at the racks, and the men who are
      really there hold it or lose the strip a metre at a time: only when all
      of it is gone are they through, at the vehicle lane (breachGate).

   6. THE STATE ON THE STREET. statecraft.js already puts real troopers at the
      martial-law point and adds real cops to the police pool for a surge. What
      nobody showed was the CURFEW (at night you now meet checkpoints: a
      cruiser, two officers, cones), the surge on YOUR corner (officer pairs
      near you), soldiers where you actually are, and a LOCKDOWN (roadblock on
      the Mansion approach road, soldiers at the gate). All within ~150 m of
      the player, budgeted, and taken down cleanly.

   Budget: every body this file owns counts against one cap (~50). Nothing
   spawns unless the player is near. One CanvasTexture per distinct sign text.
   Idle cost: one cheap check every quarter second.

   PUBLIC: CBZ.presidentPublic = { schedule(day), now(), crowd(), balcony(),
   protests(), evacuate() } plus harness-only _startNow/_speechBeat/_protestNow.
   Bus (CBZ.presidency.emit): "appearance" {kind, phase, place},
   "speech" {crowd, supporters, protesters, approvalDelta},
   "protest" {phase, size, at}.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game;

  // ============================================================
  //  §0  SMALL THINGS
  // ============================================================
  // THE CLOCK IS THE SKY (CBZ.dayTime, days): appearances are a timetable
  // keyed to the hour — the 8am balcony speech happens at 8am. Durations are
  // stated in REAL seconds and converted with sec(). Memory windows (how long
  // a crackdown is remembered, how long a protest lasts) are GAMEPLAY pace,
  // stated in PACE days (core/daynight.js, 150 real s each) via pace(), so the
  // city's 48-minute sky day does not make the street 19x slower to forget.
  function sec(s) { return s / CBZ.dayCycleSeconds(); }        // real seconds -> dayTime units
  function pace(d) { return sec(d * CBZ.PACE_DAY_SECONDS); }   // pace days -> dayTime units
  function now() { return CBZ.dayTime ? CBZ.dayTime() : 0; }
  function clockHour(t) { const f = ((t % 1) + 1) % 1; return (f * 24 + 6) % 24; } // phase 0 = 06:00
  function h01(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, salt) : ((Math.sin(a * 12.9898 + b * 78.233 + salt) * 43758.5453) % 1 + 1) % 1; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function inCity() { return !!(g && g.mode === "city"); }
  function Pres() { return CBZ.presidency || null; }
  function emit(evt, payload) { const p = Pres(); if (p && p.emit) { try { p.emit(evt, payload); } catch (e) {} } }
  function current() {
    const p = Pres();
    if (p && p.current) { try { return p.current() || { kind: "vacant" }; } catch (e) {} }
    return { kind: "vacant" };
  }
  function site() {
    const p = Pres();
    if (p && p.site) { try { const s = p.site(); if (s) return s; } catch (e) {} }
    const L = CBZ.govComplexes;
    if (Array.isArray(L)) for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion" && L[i].rect) return L[i];
    return null;
  }
  function complex(id) {
    const L = CBZ.govComplexes;
    if (Array.isArray(L)) for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id && L[i].rect) return L[i];
    return null;
  }
  function seatId() {
    const p = Pres();
    if (p && p.seat) { try { const h = p.seat(); if (h && h.id) return h.id; } catch (e) {} }
    return null;
  }
  function countryRec() {
    const c = current();
    if (c && c.seatId && CBZ.polity && CBZ.polity.get) { try { const r = CBZ.polity.get(c.seatId); if (r) return r; } catch (e) {} }
    return null;
  }
  function approval() { const r = countryRec(); return r && isFinite(r.approval) ? clamp(r.approval, 0, 100) : 50; }
  function status() {
    const p = Pres();
    if (p && p.status) { try { return p.status() || {}; } catch (e) {} }
    return {};
  }
  // (he lived here once: the rooms upstairs are the next one's. Who never held the office comes through the gate like any visitor)
  function notHis() { const Pz = CBZ.presidency; return !!(Pz && Pz.former && Pz.former()); }
  function playerPres() { return current().kind === "player"; }
  function shock(delta) { const id = seatId(); if (id && CBZ.approvalShock && isFinite(delta) && delta) { try { CBZ.approvalShock(id, delta); } catch (e) {} } }
  function news(headline, kind) {
    const O = CBZ.presidentOffice;
    if (O && typeof O.news === "function") { try { O.news(headline, { kind: kind || "story" }); } catch (e) {} }
  }
  function say(ped, text, color, secs) { if (ped && !ped.dead && text && CBZ.citySay) { try { CBZ.citySay(ped, text, color || "#e8ecf4", secs || 2.6); } catch (e) {} } }
  function playerPos() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function distXZ(a, x, z) { return a ? Math.hypot(a.x - x, a.z - z) : Infinity; }
  function faceTo(px, pz, tx, tz) { return Math.atan2(tx - px, tz - pz); }
  function arenaRoot() { const A = CBZ.city && CBZ.city.arena; return (A && A.root) || null; }
  function pick(list, a, b, salt) { return list[Math.floor(h01(a, b, salt) * list.length) % list.length]; }
  function rpick(list) { return list[(Math.random() * list.length) | 0]; }   // runtime feel only
  function surname(n) { const p = String(n || "").trim().split(/\s+/); return p[p.length - 1] || ""; }
  function isNight() { const h = CBZ.citySunHour ? CBZ.citySunHour() : clockHour(now()); return h >= 23 || h < 5; }

  // ============================================================
  //  §1  THE BALCONY — geometry derived from the Mansion front the header of
  //  president_regime.js documents: facade plane z = cz-17, doorway columns
  //  at t = +/-5.44 (R 0.42), entablature a thin band 0.34-0.52 m deep from
  //  4.29 up. The deck sits at the upper floor, 3.5 m out, 9.8 m wide.
  // ============================================================
  const B = {
    builtFor: null, group: null, shield: null, cols: [], plats: [],
    deckY: 3.35, floorY: 3.2, facadeZ: 0, cx: 0, stand: null, lect: null, inside: null, door: null,
    zonesWired: false,
  };
  const MAT = {};
  function cm(hex) {
    if (CBZ.cmat) { try { return CBZ.cmat(hex); } catch (e) {} }
    return MAT[hex] || (MAT[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  }
  const GEO = {};
  function boxG(w, h, d) {
    if (CBZ.boxGeom) { try { return CBZ.boxGeom(w, h, d); } catch (e) {} }
    const k = w + ":" + h + ":" + d;
    return GEO[k] || (GEO[k] = new THREE.BoxGeometry(w, h, d));
  }
  function box(parent, x, y, z, w, h, d, mat) {
    const m = new THREE.Mesh(boxG(w, h, d), typeof mat === "number" ? cm(mat) : mat);
    m.position.set(x, y, z); parent.add(m); return m;
  }
  function col(list, minX, maxX, minZ, maxZ, y0, y1) {
    const c = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, y0: y0, y1: y1, _city: true };
    if (CBZ.colliders) CBZ.colliders.push(c);
    list.push(c);
    return c;
  }
  function uncol(c) {
    if (!c || !CBZ.colliders) return;
    const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1);
  }
  function dirtyCols() { if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} } }
  function dirtyPlats() { if (CBZ.markPlatformsDirty) { try { CBZ.markPlatformsDirty(); } catch (e) {} } }

  // ---- canvas textures (cached; one per distinct picture/text) ----------
  const TEX = {};
  function canvasTex(key, w, h, paint) {
    if (TEX[key]) return TEX[key];
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const cc = c.getContext("2d");
    try { paint(cc, w, h); } catch (e) {}
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 2;
    // painted colour, so it is sRGB like the renderer's output (core/renderer.js);
    // uploaded linear it washed every sign and seal out pale
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    TEX[key] = t;
    return t;
  }
  function star(cc, x, y, R, r) {
    cc.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
      cc.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    cc.closePath(); cc.fill();
  }
  function sealTex() {
    return canvasTex("seal", 128, 128, function (cc, w, h) {
      cc.clearRect(0, 0, w, h);
      cc.fillStyle = "#1b2a4d"; cc.beginPath(); cc.arc(64, 64, 60, 0, Math.PI * 2); cc.fill();
      cc.strokeStyle = "#d4b05a"; cc.lineWidth = 6; cc.beginPath(); cc.arc(64, 64, 55, 0, Math.PI * 2); cc.stroke();
      cc.lineWidth = 2; cc.beginPath(); cc.arc(64, 64, 45, 0, Math.PI * 2); cc.stroke();
      cc.fillStyle = "#d4b05a"; star(cc, 64, 60, 22, 9);
      // laurel: two arcs of leaves
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 7; i++) {
        const a = Math.PI / 2 + s * (0.35 + i * 0.28);
        cc.beginPath(); cc.ellipse(64 + Math.cos(a) * 36, 64 + Math.sin(a) * 36, 5, 2.4, a, 0, Math.PI * 2); cc.fill();
      }
    });
  }
  /* A SIGN IS A PIECE OF BOARD SOMEBODY LETTERED BY HAND the night before:
     brown corrugated cardboard or white foam board, the words in thick
     marker, letters a little uneven (each its own size, tilt and baseline,
     gone over twice where the pen ran thin), sized to fill the board the way
     a person fills it. Painted ONCE per slogan on a 512x256 canvas (power of
     two, drawn in the board's own 0.72:0.50 aspect) and cached. Everything
     random is seeded off the text, so one slogan is one board everywhere. */
  function seeded(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
  }
  function marker(px) { return "900 " + px.toFixed(1) + "px 'Arial Black', 'Helvetica Neue', Impact, sans-serif"; }
  function boardPaint(cc, w, h, r, foam) {
    if (foam) {
      cc.fillStyle = "#f1efe8"; cc.fillRect(0, 0, w, h);
      // foam board: smooth, a faint bloom and the smudges of handling
      for (let i = 0; i < 6; i++) {
        const x = r() * w, y = r() * h, g = cc.createRadialGradient(x, y, 0, x, y, 40 + r() * 90);
        g.addColorStop(0, "rgba(120,115,100,0.08)"); g.addColorStop(1, "rgba(120,115,100,0)");
        cc.fillStyle = g; cc.fillRect(0, 0, w, h);
      }
    } else {
      cc.fillStyle = "#b98d5c"; cc.fillRect(0, 0, w, h);
      // the corrugation shows through the liner as soft vertical ribs
      for (let x = 0; x < w; x += 7) { cc.fillStyle = "rgba(90,60,30," + (0.05 + r() * 0.04).toFixed(3) + ")"; cc.fillRect(x, 0, 3, h); }
      // fibre speckle and a water mark
      for (let i = 0; i < 900; i++) { cc.fillStyle = r() < 0.5 ? "rgba(70,45,20,0.18)" : "rgba(235,210,170,0.16)"; cc.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
      const sx = r() * w, sy = r() * h, g = cc.createRadialGradient(sx, sy, 4, sx, sy, 50 + r() * 60);
      g.addColorStop(0, "rgba(80,50,20,0)"); g.addColorStop(0.8, "rgba(80,50,20,0.12)"); g.addColorStop(1, "rgba(80,50,20,0)");
      cc.fillStyle = g; cc.fillRect(0, 0, w, h);
    }
    // the cut edge: a darker rim, ragged where the box was cut down
    cc.strokeStyle = foam ? "rgba(150,145,130,0.6)" : "rgba(95,62,30,0.55)"; cc.lineWidth = 5;
    cc.beginPath();
    const P = [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3]];
    for (let k = 0; k < 4; k++) {
      const p0 = P[k], p1 = P[(k + 1) % 4];
      for (let i = 0; i <= 8; i++) {
        const f = i / 8, x = p0[0] + (p1[0] - p0[0]) * f + (r() - 0.5) * 3, y = p0[1] + (p1[1] - p0[1]) * f + (r() - 0.5) * 3;
        if (!k && !i) cc.moveTo(x, y); else cc.lineTo(x, y);
      }
    }
    cc.stroke();
  }
  // the words into 1..3 lines: the split that lets the letters be biggest
  function signLayout(cc, text, W, H) {
    const words = text.split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    let best = null;
    for (let n = 1; n <= Math.min(3, words.length); n++) {
      const lines = [];
      let i = 0;
      for (let l = 0; l < n; l++) {
        const want = words.slice(i).join(" ").length / (n - l);
        let line = words[i++];
        while (i < words.length && words.length - i > n - l - 1 &&
               Math.abs((line + " " + words[i]).length - want) <= Math.abs(line.length - want)) line += " " + words[i++];
        lines.push(line);
      }
      if (i < words.length) lines[lines.length - 1] += " " + words.slice(i).join(" ");
      cc.font = marker(100);
      let wide = 1;
      for (let k = 0; k < lines.length; k++) wide = Math.max(wide, cc.measureText(lines[k]).width + lines[k].length * 4);
      const size = Math.min(100 * W / wide, H / (n * 1.1), 150);
      if (!best || size > best.size) best = { lines: lines, size: size };
    }
    return best;
  }
  function signTex(text, support) {
    text = String(text || "").toUpperCase();
    const key = "sign:" + (support ? "s:" : "p:") + text;
    return canvasTex(key, 512, 256, function (cc, w, h) {
      const r = seeded(key);
      const LW = 512, LH = 356;                       // the board's aspect, squeezed onto the POT canvas
      cc.save(); cc.scale(w / LW, h / LH);
      const foam = support ? r() < 0.75 : r() < 0.35;
      boardPaint(cc, LW, LH, r, foam);
      const inks = support ? ["#1d3474", "#1d3474", "#a81e18", "#161616"] : ["#161616", "#161616", "#a81e18", "#1d3474"];
      const ink = inks[(r() * inks.length) | 0];
      const L = signLayout(cc, text, LW - 70, LH - 60);
      if (!L) { cc.restore(); return; }
      const lh = L.size * 1.06, top = LH / 2 - (L.lines.length - 1) * lh / 2 + (r() - 0.5) * 10;
      cc.textBaseline = "middle"; cc.lineJoin = "round"; cc.lineCap = "round";
      for (let li = 0; li < L.lines.length; li++) {
        const line = L.lines[li];
        const slope = (r() - 0.5) * 0.05;             // a hand runs a little uphill or down
        cc.font = marker(L.size);
        const adv = [];
        let tot = 0;
        for (let k = 0; k < line.length; k++) { const a = cc.measureText(line[k]).width + (line[k] === " " ? 0 : 4); adv.push(a); tot += a; }
        let x = LW / 2 - tot / 2 + (r() - 0.5) * 14;
        const y = top + li * lh;
        for (let k = 0; k < line.length; k++) {
          if (line[k] !== " ") {
            const sz = L.size * (0.93 + r() * 0.12);
            cc.save();
            cc.translate(x + adv[k] / 2, y + (x - LW / 2) * slope + (r() - 0.5) * L.size * 0.07);
            cc.rotate((r() - 0.5) * 0.10);
            cc.font = marker(sz); cc.textAlign = "center";
            cc.fillStyle = ink; cc.strokeStyle = ink;
            cc.lineWidth = Math.max(2, sz * 0.05);    // the felt tip rounds every corner
            cc.globalAlpha = 0.92;
            cc.strokeText(line[k], 0, 0); cc.fillText(line[k], 0, 0);
            if (r() < 0.45) { cc.globalAlpha = 0.35; cc.fillText(line[k], (r() - 0.5) * 3, (r() - 0.5) * 3); }
            cc.restore();
          }
          x += adv[k];
        }
      }
      // a one-line slogan often gets the underline people add at the end
      if (L.lines.length === 1 && text.length <= 9 && r() < 0.6) {
        const y = top + L.size * 0.6, x0 = LW * 0.18 + r() * 20, x1 = LW * 0.82 - r() * 20;
        cc.strokeStyle = ink; cc.globalAlpha = 0.85; cc.lineWidth = Math.max(4, L.size * 0.07);
        cc.beginPath(); cc.moveTo(x0, y + (r() - 0.5) * 6); cc.quadraticCurveTo((x0 + x1) / 2, y + (r() - 0.5) * 12, x1, y + (r() - 0.5) * 8); cc.stroke();
      }
      cc.restore();
    });
  }
  const SIGN_MATS = {};
  function signMats(text, support) {
    text = String(text || "").toUpperCase();
    const key = (support ? "s:" : "p:") + text;
    if (SIGN_MATS[key]) return SIGN_MATS[key];
    const face = new THREE.MeshLambertMaterial({ map: signTex(text, support) });
    const edge = cm(0x9a7a52);                       // the board's cut edge (and the furring strip: the same pine)
    // lettered both sides: a sign is read coming and going. Slot 0 = the
    // wood (stick + the board's four edges), slot 1 = both faces: see placardGeo
    SIGN_MATS[key] = [edge, face];
    return SIGN_MATS[key];
  }
  let _glassMat = null;
  // every flag here is city/flags.js's: the President's own national design
  function nation() { return CBZ.flags ? CBZ.flags.home() : "republic"; }
  function glassMat() {
    if (!_glassMat) {
      _glassMat = new THREE.MeshPhongMaterial({ color: 0xcfe2ea, transparent: true, opacity: 0.2, shininess: 90, depthWrite: false });
      _glassMat._cbzGlass = true; _glassMat._shared = true;
    }
    return _glassMat;
  }

  // ---- THE LECTERN ---------------------------------------------------------
  /* A SPEAKER'S LECTERN IS A PIECE OF JOINERY, not a box with a lid on it.
     The balcony and the rally stage both stand this one. Its parts, at real
     sizes: a plinth, proud of the body at the front and sides and set back
     7.5 cm on the speaker's side (the toe kick, so his feet go under); a
     carcass of four corner posts and rails with the panels sunk 2-3 cm
     between them; on the front a raised field in a light moulding, the seal
     on it in a brass ring; a cornice band under the top; a reading desk that
     slopes down to the speaker with a lip on its low edge so papers stay put;
     a flat shelf across the front of the desk where two gooseneck
     microphones are clamped. The back is open above a shelf (notes, a glass
     of water), with real side boards round the opening.
     0.72 m wide, 0.6 m deep at the desk, 1.17 m to the reading edge (the top
     of the lip), 1.26 m at the front.
     Local frame: origin on the floor under the middle, +z towards the
     audience (the seal side), -z the speaker's side, +y up. Built ONCE into
     two merged geometries (all the wood and the black mics on vertex colours,
     the brass on its own) and shared: three draw calls with the seal. */
  const LEC = {
    KNEE: 0.20,      // the desk slopes from the back to here, flat from here to the front
    HF: 1.225,       // carcass top under the flat front shelf
    SLOPE: 0.24,     // fall of the desk towards the speaker, metres per metre
    T: 0.035,        // desk board thickness
    SEAL_Y: 0.65,    // centre of the seal on the front field
    // what a body bumps into: plinth front to carcass back, up to the shelf
    foot: { x0: -0.36, x1: 0.36, z0: -0.25, z1: 0.30, h: 1.26 },
    geo: null, brassGeo: null, mat: null, brass: null, sealGeo: null, sealMat: null,
  };
  function lecTop(z) { return z >= LEC.KNEE ? LEC.HF : LEC.HF - (LEC.KNEE - z) * LEC.SLOPE; }
  function lecternParts() {
    if (LEC.geo) return LEC;
    const KN = LEC.KNEE, HF = LEC.HF, T = LEC.T;
    const PLINTH = 0x1c120b, PANEL = 0x22150c, BODY = 0x3a2414, FIELD = 0x4a2e19,
      TRIM = 0x8a5a32, DESK = 0x3a2414, LEATHER = 0x18261c, BLACK = 0x0c0c0d, BRASS = 0xb08a36;
    function acc() { return { P: [], N: [], C: [] }; }
    const wood = acc(), brass = acc();
    function rgb(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
    // one flat-shaded triangle, wound so its normal points along (hx, hy, hz)
    function tri(A, a, b, c, col, hx, hy, hz) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (!l) return;
      nx /= l; ny /= l; nz /= l;
      if (nx * hx + ny * hy + nz * hz < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
      A.P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) { A.N.push(nx, ny, nz); A.C.push(col[0], col[1], col[2]); }
    }
    // a solid run across x from x0 to x1 whose side profile is the convex
    // polygon pts ([z, y] pairs, in order round it)
    function prism(x0, x1, pts, hex) {
      const col = rgb(hex), n = pts.length;
      let cz = 0, cy = 0;
      for (let i = 0; i < n; i++) { cz += pts[i][0] / n; cy += pts[i][1] / n; }
      for (let i = 1; i < n - 1; i++) {
        const a = pts[0], b = pts[i], c = pts[i + 1];
        tri(wood, [x1, a[1], a[0]], [x1, b[1], b[0]], [x1, c[1], c[0]], col, 1, 0, 0);
        tri(wood, [x0, a[1], a[0]], [x0, b[1], b[0]], [x0, c[1], c[0]], col, -1, 0, 0);
      }
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        const hy = (p[1] + q[1]) / 2 - cy, hz = (p[0] + q[0]) / 2 - cz;
        const a = [x0, p[1], p[0]], b = [x0, q[1], q[0]], c = [x1, q[1], q[0]], d = [x1, p[1], p[0]];
        tri(wood, a, b, c, col, 0, hy, hz); tri(wood, a, c, d, col, 0, hy, hz);
      }
    }
    function bx(x0, x1, y0, y1, z0, z1, hex) { prism(x0, x1, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], hex); }
    // profile from a flat bottom yb up to the desk line (+dy)
    function upTo(za, zb, yb, dy) {
      const p = [[za, yb], [zb, yb], [zb, lecTop(zb) + dy]];
      if (za < KN && zb > KN) p.push([KN, HF + dy]);
      p.push([za, lecTop(za) + dy]);
      return p;
    }
    // a strip that follows the desk line between dy d0 and d1 (one side of the knee)
    function band(za, zb, d0, d1) { return [[za, lecTop(za) + d0], [zb, lecTop(zb) + d0], [zb, lecTop(zb) + d1], [za, lecTop(za) + d1]]; }
    // a THREE geometry (round parts), copied in with smooth normals
    function addGeo(A, gm, hex) {
      const ng = gm.index ? gm.toNonIndexed() : gm;
      const pa = ng.attributes.position.array, na = ng.attributes.normal.array, col = rgb(hex);
      for (let i = 0; i < pa.length; i++) { A.P.push(pa[i]); A.N.push(na[i]); }
      for (let i = 0; i < pa.length / 3; i++) A.C.push(col[0], col[1], col[2]);
      gm.dispose(); if (ng !== gm) ng.dispose();
    }

    // plinth and its cap moulding; the back stops short (the toe kick)
    bx(-0.36, 0.36, 0, 0.08, -0.175, 0.29, PLINTH);
    bx(-0.35, 0.35, 0.08, 0.105, -0.175, 0.28, TRIM);
    // the inside of the carcass, which shows as the sunk panels. Solid below
    // the shelf; above it the back is an open bay with side boards round it.
    bx(-0.315, 0.315, 0.105, 0.70, -0.235, 0.235, PANEL);
    prism(-0.315, 0.315, upTo(-0.02, 0.235, 0.70, 0), PANEL);
    prism(-0.315, -0.295, upTo(-0.235, -0.02, 0.70, 0), PANEL);
    prism(0.295, 0.315, upTo(-0.235, -0.02, 0.70, 0), PANEL);
    bx(-0.295, 0.295, 0.70, 0.72, -0.245, -0.02, TRIM);              // the shelf
    for (const s of [-1, 1]) {
      const pa = s < 0 ? -0.335 : 0.275, pb = s < 0 ? -0.275 : 0.335;
      bx(pa, pb, 0.105, HF - 0.05, KN, 0.265, BODY);                    // front post
      prism(pa, pb, upTo(-0.25, -0.19, 0.105, -0.05), BODY);           // back post
      // side frame: a bottom and a top rail, the panel sunk 2 cm between
      const fa = s < 0 ? -0.335 : 0.315, fb = s < 0 ? -0.315 : 0.335;
      bx(fa, fb, 0.105, 0.20, -0.19, KN, BODY);
      prism(fa, fb, band(-0.19, KN, -0.15, -0.05), BODY);
      // the cornice down the side, under the desk
      const ca = s < 0 ? -0.355 : 0.335, cb = s < 0 ? -0.335 : 0.355;
      prism(ca, cb, band(-0.25, KN, -0.05, 0), TRIM);
      prism(ca, cb, band(KN, 0.29, -0.05, 0), TRIM);
    }
    // the front: rails, the raised field and the moulding round it
    bx(-0.275, 0.275, 0.105, 0.24, 0.235, 0.265, BODY);
    bx(-0.275, 0.275, HF - 0.17, HF - 0.05, 0.235, 0.265, BODY);
    bx(-0.21, 0.21, 0.33, 0.97, 0.235, 0.25, FIELD);
    bx(-0.232, -0.21, 0.308, 0.992, 0.235, 0.257, TRIM);
    bx(0.21, 0.232, 0.308, 0.992, 0.235, 0.257, TRIM);
    bx(-0.21, 0.21, 0.308, 0.33, 0.235, 0.257, TRIM);
    bx(-0.21, 0.21, 0.97, 0.992, 0.235, 0.257, TRIM);
    // the cornice across the front: a bead under a band
    bx(-0.345, 0.345, HF - 0.065, HF - 0.05, 0.265, 0.277, TRIM);
    bx(-0.355, 0.355, HF - 0.05, HF, 0.265, 0.29, TRIM);
    // the desk: the slope, the flat mic shelf, a leather panel let into the
    // slope, and the lip along its low edge
    const yb = lecTop(-0.31);
    prism(-0.36, 0.36, [[-0.31, yb], [KN, HF], [KN, HF + T], [-0.31, yb + T]], DESK);
    bx(-0.36, 0.36, HF, HF + T, KN, 0.30, DESK);
    prism(-0.30, 0.30, band(-0.275, 0.17, T, T + 0.003), LEATHER);
    bx(-0.345, 0.345, yb + T - 0.012, yb + T + 0.035, -0.318, -0.292, TRIM);
    // two gooseneck microphones on one clamp: a stem that rises and bends
    // over to the speaker, a head on the end, a brass collar at the foot
    const my = HF + T + 0.018;
    bx(-0.085, 0.085, HF + T, my, 0.225, 0.275, BLACK);
    for (const s of [-1, 1]) {
      const p0 = new THREE.Vector3(s * 0.05, my, 0.25);
      const p1 = new THREE.Vector3(s * 0.05, my + 0.19, 0.25);
      const p2 = new THREE.Vector3(s * 0.035, my + 0.2, 0.04);
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      addGeo(wood, new THREE.TubeGeometry(curve, 12, 0.0055, 6, false), BLACK);
      const tan = curve.getTangent(1);
      const head = new THREE.CylinderGeometry(0.0125, 0.009, 0.075, 10);
      head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan));
      head.translate(p2.x + tan.x * 0.0375, p2.y + tan.y * 0.0375, p2.z + tan.z * 0.0375);
      addGeo(wood, head, BLACK);
      const collar = new THREE.CylinderGeometry(0.0095, 0.011, 0.026, 10);
      collar.translate(p0.x, my + 0.013, p0.z);
      addGeo(brass, collar, BRASS);
    }
    // the brass ring the seal sits in
    const ring = new THREE.TorusGeometry(0.196, 0.0075, 6, 36);
    ring.translate(0, LEC.SEAL_Y, 0.2505);
    addGeo(brass, ring, BRASS);

    function toGeo(A) {
      const gm = new THREE.BufferGeometry();
      gm.setAttribute("position", new THREE.Float32BufferAttribute(A.P, 3));
      gm.setAttribute("normal", new THREE.Float32BufferAttribute(A.N, 3));
      gm.setAttribute("color", new THREE.Float32BufferAttribute(A.C, 3));
      gm.computeBoundingSphere();
      gm._shared = true;                     // stood by every lectern: never disposed
      return gm;
    }
    LEC.geo = toGeo(wood);
    LEC.brassGeo = toGeo(brass);
    // its own materials: microboot's early cmat() has no vertex-colour option
    LEC.mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    LEC.mat._shared = true;
    LEC.brass = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x6b5a33, shininess: 70, vertexColors: true });
    LEC.brass._shared = true;
    // the seal: 3.5 mm off the field, inside the brass ring, pulled forward
    // in depth so it never fights the field it lies on
    LEC.sealGeo = new THREE.PlaneGeometry(0.376, 0.376);
    LEC.sealGeo._shared = true;
    LEC.sealMat = new THREE.MeshLambertMaterial({ map: sealTex(), transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    LEC.sealMat._shared = true;
    return LEC;
  }
  // stand a lectern on the floor at (x, y, z), its front (the seal) turned to
  // `face` (0 = +z, the yaw convention of the rest of this file)
  function placeLectern(parent, x, y, z, face) {
    const P = lecternParts();
    const grp = new THREE.Group();
    grp.name = "lectern";
    grp.position.set(x, y, z);
    grp.rotation.y = face || 0;
    grp.add(new THREE.Mesh(P.geo, P.mat));
    grp.add(new THREE.Mesh(P.brassGeo, P.brass));
    const seal = new THREE.Mesh(P.sealGeo, P.sealMat);
    seal.position.set(0, LEC.SEAL_Y, 0.2535);
    grp.add(seal);
    parent.add(grp);
    return grp;
  }
  // its collider: the box round the footprint as it is turned
  function lecternCol(list, x, y, z, face) {
    const F = LEC.foot, c = Math.cos(face || 0), s = Math.sin(face || 0);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const corners = [[F.x0, F.z0], [F.x1, F.z0], [F.x0, F.z1], [F.x1, F.z1]];
    for (let i = 0; i < 4; i++) {
      const lx = corners[i][0], lz = corners[i][1];
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
      if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
    }
    return col(list, x0, x1, z0, z1, y, y + F.h);
  }

  function residenceFloorY() {
    if (!CBZ.presidentInteriorRooms) return null;
    try {
      const L = CBZ.presidentInteriorRooms() || [];
      for (let i = 0; i < L.length; i++) if (L[i] && L[i].key === "stateresidence" && isFinite(L[i].floorY)) return L[i].floorY;
    } catch (e) {}
    return null;
  }

  function teardownBalcony() {
    if (B.group && B.group.parent) B.group.parent.remove(B.group);
    for (let i = 0; i < B.cols.length; i++) uncol(B.cols[i]);
    paneBlocks(false);
    for (let i = 0; i < B.plats.length; i++) {
      const k = CBZ.platforms ? CBZ.platforms.indexOf(B.plats[i]) : -1;
      if (k >= 0) CBZ.platforms.splice(k, 1);
    }
    dirtyCols(); dirtyPlats();
    B.group = null; B.shield = null; B.cols = []; B.plats = []; B.builtFor = null;
  }

  function buildBalcony() {
    const s = site();
    const root = arenaRoot();
    if (!s || !root || !CBZ.colliders) return false;
    if (B.group && B.builtFor === CBZ.govComplexes) return true;
    teardownBalcony();
    const cx = s.cx, cz = s.cz;
    // the family floor and the front as govcomplex.js BUILT them (site.layout):
    // the house now stands at 4.5 m a storey under a colossal order, so the
    // deck is wherever that floor is, and it fits BETWEEN the door-bay
    // columns whatever their radius (a 9.8 m deck clipped the thicker shafts)
    const LY = s.layout || null, O = LY && LY.order;
    const fy = residenceFloorY() != null ? residenceFloorY() : (LY && LY.floorTops && LY.floorTops[1]);
    B.floorY = fy != null && fy > 2.4 && fy < 7.0 ? fy : 3.2;
    B.deckY = B.floorY + 0.15;                       // one threshold step up from the floor inside
    B.facadeZ = LY && isFinite(LY.facadeZ) ? LY.facadeZ : cz - 17;
    B.cx = cx;
    const D = B.deckY, F = B.facadeZ;
    let W = 9.8;
    if (O && O.colsX && O.colsX.length) {
      let inner = Infinity;
      for (let i = 0; i < O.colsX.length; i++) inner = Math.min(inner, Math.abs(O.colsX[i] - cx));
      if (isFinite(inner)) W = Math.min(9.8, 2 * (inner - O.R - 0.12));
    }
    const DEP = 3.5;
    const x0 = cx - W / 2, x1 = cx + W / 2, z0 = F, z1 = F + DEP;
    // the man at the lectern stands 1.65 m off the wall: clear of the 0.52 m
    // cornice band by more than a metre, so no head is ever inside the stone
    B.stand = { x: cx, y: D, z: F + 1.65 };
    B.lect = { x: cx, y: D, z: F + 2.35 };
    B.door = { x: cx, y: D, z: F + 1.05 };
    B.inside = { x: cx, y: B.floorY, z: F - 1.9 };

    const grp = new THREE.Group();
    grp.name = "presidential-balcony";
    root.add(grp);
    B.group = grp;
    const STONE = 0xe6e0d2, STONE_D = 0xcfc7b5, STONE_L = 0xefeae0;

    // the deck: a slab with a moulded edge and a soffit band
    box(grp, cx, D - 0.13, (z0 + z1) / 2, W, 0.26, DEP, STONE);
    box(grp, cx, D - 0.30, z1 - 0.06, W + 0.16, 0.12, 0.2, STONE_D);             // drip moulding
    box(grp, cx, D - 0.30, (z0 + z1) / 2, 0.14, 0.12, DEP - 0.2, STONE_D);        // soffit rib
    box(grp, cx, D + 0.012, (z0 + z1) / 2 + 0.1, W - 0.9, 0.024, DEP - 0.9, 0x6d2a2e); // a runner of carpet

    // two stone corbels, stepped out of the wall like a scroll
    for (const sx of [-1, 1]) {
      const bx = cx + sx * Math.min(3.4, W / 2 - 0.35);   // inside the door bay's columns
      box(grp, bx, D - 1.05, F + 0.26, 0.52, 1.3, 0.52, STONE_D);
      box(grp, bx, D - 0.62, F + 0.62, 0.50, 0.55, 1.2, STONE);
      box(grp, bx, D - 0.38, F + 1.05, 0.48, 0.24, 2.0, STONE_L);
      box(grp, bx, D - 1.72, F + 0.22, 0.34, 0.12, 0.44, STONE);               // the scroll's toe
    }

    // balustrade: plinth, top rail, corner and centre piers, instanced balusters
    const RAIL_H = 1.05;
    box(grp, cx, D + 0.08, z1 - 0.14, W, 0.16, 0.28, STONE_D);
    box(grp, cx, D + RAIL_H - 0.05, z1 - 0.14, W + 0.1, 0.1, 0.34, STONE_L);
    for (const sx of [-1, 1]) {
      const ex = sx < 0 ? x0 + 0.14 : x1 - 0.14;
      box(grp, ex, D + 0.08, (z0 + z1) / 2 + 0.05, 0.28, 0.16, DEP - 0.1, STONE_D);
      box(grp, ex, D + RAIL_H - 0.05, (z0 + z1) / 2 + 0.05, 0.34, 0.1, DEP - 0.1, STONE_L);
    }
    for (const px of [x0 + 0.17, cx - 1.6, cx + 1.6, x1 - 0.17]) box(grp, px, D + RAIL_H / 2 + 0.025, z1 - 0.14, 0.34, RAIL_H + 0.05, 0.34, STONE);   // (a pier stands a little over the rail: level with it, the two tops were one plane)
    for (const sx of [-1, 1]) box(grp, sx < 0 ? x0 + 0.17 : x1 - 0.17, D + RAIL_H / 2, z0 + 0.2, 0.34, RAIL_H, 0.34, STONE);
    const balPts = [];
    for (let x = x0 + 0.45; x < x1 - 0.3; x += 0.3) {
      if (Math.abs(x - (cx - 1.6)) < 0.3 || Math.abs(x - (cx + 1.6)) < 0.3) continue;
      balPts.push([x, z1 - 0.14]);
    }
    for (const sx of [-1, 1]) for (let z = z0 + 0.5; z < z1 - 0.35; z += 0.3) balPts.push([sx < 0 ? x0 + 0.14 : x1 - 0.14, z]);
    const balGeo = new THREE.CylinderGeometry(0.055, 0.08, RAIL_H - 0.26, 8);
    const inst = new THREE.InstancedMesh(balGeo, cm(STONE), balPts.length);
    const M4 = new THREE.Matrix4();
    for (let i = 0; i < balPts.length; i++) {
      M4.makeTranslation(balPts[i][0], D + 0.16 + (RAIL_H - 0.26) / 2, balPts[i][1]);
      inst.setMatrixAt(i, M4);
    }
    inst.instanceMatrix.needsUpdate = true;
    grp.add(inst);

    // the lectern (lecternParts): seal to the lawn, the speaker on the house
    // side, standing on the carpet runner. It spans F+2.04..F+2.65 (desk lip
    // to front), so the glass (F+3.03..F+3.09 with its frame) and the rail's
    // inner face (F+3.19) stay clear in front of it; its mic heads (~D+1.5)
    // stay under the glass top (D+2.29).
    const L = B.lect;
    placeLectern(grp, L.x, D + 0.024, L.z, 0);

    // two flags on standards behind and either side of the lectern
    for (const sx of [-1, 1]) {
      const px = cx + sx * 1.45, pz = F + 1.2;
      if (CBZ.flags) CBZ.flags.staff(grp, { x: px, y: D, z: pz, flyX: -sx, flyZ: 0, height: 2.5, outdoor: true, id: nation() });
    }

    // the glass. It is
    // BULLETPROOF: the pane is a losBlocker, the one list both
    // the player's rounds (fpsmode wallDistance) and every NPC's line of fire
    // (city/los.js clearLineOfFire) are traced against, and `bulletproof`
    // stops fpsmode's thin-wall penetration. `mover` hangs any pock on the
    // glass itself, so the marks go away with it.
    const gl = new THREE.Group();
    gl.userData.mover = true;
    const pane = new THREE.Mesh(boxG(2.3, 1.2, 0.035), glassMat());
    pane.position.set(cx, D + RAIL_H + 0.62, z1 - 0.44);
    pane.userData.bulletproof = true;
    gl.add(pane);
    // the stone balustrade under it stops a round too (a steep shot from the
    // lawn crosses the rail, not the glass): an unseen block over the rail
    // in front of the lectern. (It stands there for good: it used to come up
    // out of nothing in front of him when he was to speak)
    const rail = new THREE.Mesh(boxG(2.3, RAIL_H, 0.34), glassMat());
    rail.position.set(cx, D + RAIL_H / 2, z1 - 0.14);
    rail.visible = false;
    rail.userData.bulletproof = true;
    gl.add(rail);
    B.shield = [pane, rail];
    for (const sx of [-1, 1]) box(gl, cx + sx * 1.16, D + RAIL_H + 0.62, z1 - 0.44, 0.05, 1.24, 0.06, 0x2a2e33);
    box(gl, cx, D + RAIL_H + 0.02, z1 - 0.44, 2.36, 0.06, 0.1, 0x2a2e33);
    grp.add(gl); paneBlocks(true);
    col(B.cols, cx - 1.18, cx + 1.18, z1 - 0.5, z1 - 0.38, D + RAIL_H, D + RAIL_H + 1.25);

    // solids: three rails, the lectern. The deck is a PLATFORM (physics'
    // one standable-top contract); people below walk under it untouched.
    col(B.cols, x0, x1, z1 - 0.3, z1, D, D + RAIL_H + 0.05);
    col(B.cols, x0, x0 + 0.3, z0, z1, D, D + RAIL_H + 0.05);
    col(B.cols, x1 - 0.3, x1, z0, z1, D, D + RAIL_H + 0.05);
    lecternCol(B.cols, L.x, D, L.z, 0);
    if (CBZ.platforms) {
      const plat = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: D };
      CBZ.platforms.push(plat); B.plats.push(plat);
    }
    dirtyCols(); dirtyPlats();
    B.builtFor = CBZ.govComplexes;
    return true;
  }
  function paneBlocks(on) {
    const L = CBZ.losBlockers, S = B.shield;
    if (!L || !S) return;
    let changed = false;
    for (let k = 0; k < S.length; k++) {
      const i = L.indexOf(S[k]);
      if (on && i < 0) { L.push(S[k]); changed = true; }
      else if (!on && i >= 0) { L.splice(i, 1); changed = true; }
    }
    if (changed && CBZ.losGridDirty) CBZ.losGridDirty();
  }
  function onBalcony(p) {
    if (!p || !B.group) return false;
    return Math.abs(p.y - B.deckY) < 1.0 && p.z > B.facadeZ - 0.2 && p.z < B.facadeZ + 3.6 && Math.abs(p.x - B.cx) < 5.2;
  }

  // ---- moving people: the player through a short fade, an NPC in place ---
  let fadeEl = null;
  function fade(cb, instant) {
    if (instant || typeof document === "undefined") { try { cb(); } catch (e) {} return; }
    if (!fadeEl) {
      fadeEl = document.createElement("div");
      fadeEl.style.cssText = "position:fixed;inset:0;z-index:65;background:#000;opacity:0;pointer-events:none;transition:opacity .28s ease;";
      document.body.appendChild(fadeEl);
    }
    fadeEl.style.opacity = "1";
    setTimeout(function () { try { cb(); } catch (e) {} if (CBZ.roomHere) pz(function () { CBZ.roomHere(); }); setTimeout(function () { fadeEl.style.opacity = "0"; }, 220); }, 300);
  }
  function movePlayer(x, y, z, face, instant) {
    const P = CBZ.player; if (!P || !P.pos) return;
    const go = function () {
      P.pos.set(x, y, z); P.vy = 0; P.grounded = true;
      if (P._phys) { P._phys.air = false; P._phys.vx = P._phys.vz = P._phys.vy = 0; }
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
      if (face != null) {
        if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = face;
        if (P.yaw != null) P.yaw = face;
      }
    };
    if (!instant && CBZ.cityLiftRide && CBZ.cityLiftRide(x, y, z, { force: true, busyMs: 900 })) {
      return;
    }
    fade(go, instant);
  }
  // THE NPC PRESIDENT. He is a posted body (govcomplex.js staffSite: pinned,
  // controlled), so his post IS where he is. We move the post, stand him on
  // the right floor (occupy.js's lift), and put it all back afterwards.
  const NPCP = { ped: null, home: null, homeY: 0, away: false };
  function npcTo(ped, x, y, z, face) {
    if (!ped || ped.dead || !ped.pos) return false;
    if (CBZ.presidentHome && (ped._propSeat || ped._propBed)) CBZ.presidentHome.up(ped, true);      // (he was at his desk, or asleep)
    if (NPCP.ped !== ped || !NPCP.away) {
      NPCP.ped = ped;
      NPCP.home = ped.staffPost ? { x: ped.staffPost.x, z: ped.staffPost.z, face: ped.staffPost.face } : { x: ped.pos.x, z: ped.pos.z, face: ped.group ? ped.group.rotation.y : 0 };
      NPCP.homeY = ped.pos.y || 0;
    }
    NPCP.away = true;
    ped.pos.x = x; ped.pos.z = z;
    if (ped.staffPost) { ped.staffPost.x = x; ped.staffPost.z = z; ped.staffPost.face = face; }
    else ped.staffPost = { x: x, z: z, face: face };
    if (ped.target && ped.target.set) ped.target.set(x, 0, z);
    if (ped.group) ped.group.rotation.y = face;
    if (CBZ.cityFloorPed) { try { CBZ.cityFloorPed(ped, y > 0.2 ? y : 0); } catch (e) {} }
    else ped.pos.y = y;
    return true;
  }
  function npcHome() {
    const ped = NPCP.ped;
    if (ped && !ped.dead && NPCP.away && NPCP.home) {
      const h = NPCP.home;
      npcTo(ped, h.x, NPCP.homeY || 0, h.z, h.face);
      if (!(NPCP.homeY > 0.2) && ped.pos) ped.pos.y = CBZ.floorAt ? CBZ.floorAt(h.x, h.z) : 0;
    }
    NPCP.away = false;
  }

  // ============================================================
  //  §2  PLACES — every appearance goes somewhere that exists
  // ============================================================
  const PLACES = { builtFor: null, rallies: [], visits: [] };
  function lotsOf() {
    const A = CBZ.city && CBZ.city.arena;
    const out = [];
    const src = [A && A.lots, A && A.shopLots, CBZ.city && CBZ.city.lots];
    for (let s = 0; s < src.length; s++) {
      const L = src[s]; if (!L) continue;
      for (let i = 0; i < L.length; i++) if (L[i] && L[i].kind === "park" && isFinite(L[i].cx)) out.push(L[i]);
      if (out.length) break;
    }
    return out;
  }
  function buildPlaces() {
    if (PLACES.builtFor === CBZ.govComplexes && PLACES.visits.length) return PLACES;
    const s = site();
    if (!s) return PLACES;
    PLACES.rallies = []; PLACES.visits = [];
    const gx = s.gate ? s.gate.x : s.cx, gz = s.gate ? s.gate.z : s.cz;
    // RALLIES: the Capitol plaza (public ground by design) and the parks
    // nearest the Mansion (open plazas, buildings.js calls them).
    const cap = complex("capitol");
    if (cap && cap.seatPoint && cap.gate) {
      const sp = cap.seatPoint, gt = cap.gate;
      const dx = gt.x - sp.x, dz = gt.z - sp.z, L = Math.hypot(dx, dz) || 1;
      const nx = dx / L, nz = dz / L;
      const st = { x: sp.x + nx * 12, z: sp.z + nz * 12 };
      PLACES.rallies.push({ name: "The Capitol plaza", x: st.x, y: 0, z: st.z, face: Math.atan2(nx, nz), stage: "rally", road: { x: gt.x, z: gt.z } });
    }
    const parks = lotsOf().map(function (l) { return { l: l, d: Math.hypot(l.cx - gx, l.cz - gz) }; });
    parks.sort(function (a, b) { return a.d - b.d || a.l.cx - b.l.cx; });
    for (let i = 0; i < parks.length && i < 3; i++) {
      const l = parks[i].l;
      const dd = (l.d || 24) * 0.22;
      PLACES.rallies.push({ name: (l.building && l.building.name) || "City Park", x: l.cx, y: 0, z: l.cz - dd, face: 0, stage: "rally", road: { x: l.cx, z: l.cz } });
    }
    /* THE TOWNS HE GOVERNS (another map has them on its roads: src/frontier/nation.js). A stage on a town's open ground, and
       the people who come are that town's; the nearest first, so that a morning's drive is a morning's drive. */
    const TW = CBZ.frontier && CBZ.frontier.squares ? CBZ.frontier.squares() : [];
    TW.map(function (q) { return { q: q, d: Math.hypot(q.x - gx, q.z - gz) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 6).forEach(function (e) {
      const q = e.q; PLACES.rallies.push({ name: q.name, x: q.x, y: 0, z: q.z, face: q.face || 0, stage: "rally", road: q.road || { x: q.x, z: q.z } });
      PLACES.visits.push({ id: q.id, name: q.name, x: (q.road || q).x, y: 0, z: (q.road || q).z });
    });
    // VISITS: the other seats of the state, arrived at by their gate
    const VIS = ["capitol", "cityhall", "defence", "governor", "agency"];
    for (let i = 0; i < VIS.length; i++) {
      const c = complex(VIS[i]);
      const hall = !c && VIS[i] === "cityhall" && CBZ.cityHallFront ? CBZ.cityHallFront() : null;
      if (hall) { PLACES.visits.push({ id: "cityhall", name: "City Hall", x: hall.x, y: 0, z: hall.z }); continue; }
      if (!c || !c.gate) continue;
      PLACES.visits.push({ id: c.id, name: (c.def && c.def.name) || c.name || c.id, x: c.gate.x, y: 0, z: c.gate.z });
    }
    PLACES.builtFor = CBZ.govComplexes;
    return PLACES;
  }
  function balconyPlace() {
    const s = site(); if (!s) return null;
    return { name: "the White House balcony", x: s.cx, y: B.group ? B.deckY : 3.35, z: s.cz - 17 + 1.65, stage: "balcony" };
  }
  function homePoint() {
    const s = site(); if (!s) return null;
    return s.gate ? { x: s.gate.x, z: s.gate.z } : { x: s.cx, z: s.cz };
  }

  // ============================================================
  //  §3  THE DIARY — schedule(day). Pure function of (seed, day, world).
  // ============================================================
  const SCHED = { cache: {}, keys: [], builtFor: null };
  const APP = { state: {}, live: null, extra: [], seq: 0 };
  function routeTo(dest) {
    const M = CBZ.motorcade;
    if (M && typeof M.routeTo === "function") {
      try { const r = M.routeTo({ x: dest.x, z: dest.z }); if (Array.isArray(r) && r.length) return r.map(function (p) { return { x: p.x, z: p.z }; }); } catch (e) {}
    }
    return null;
  }
  function baseSchedule(D) {
    if (SCHED.builtFor !== CBZ.govComplexes) { SCHED.cache = {}; SCHED.keys = []; SCHED.builtFor = CBZ.govComplexes; }
    if (SCHED.cache[D]) return SCHED.cache[D];
    const bal = balconyPlace();
    if (!bal) return [];
    const PL = buildPlaces();
    const out = [];
    const two = h01(D, 3, 0x51a7) < 0.45;
    function kindFor(i) {
      const r = h01(D, 11 + i * 7, 0x51a8);
      if (i === 0) return r < 0.62 ? "speech" : r < 0.8 ? "visit" : "motorcade";
      const k0 = out[0] ? out[0].kind : "speech";
      if (k0 === "speech") return r < 0.6 ? "visit" : "motorcade";
      return r < 0.7 ? "speech" : "visit";
    }
    function placeFor(kind, i) {
      if (kind === "speech") {
        const rally = PL.rallies.length && h01(D, 21 + i, 0x51a9) < 0.3;
        return rally ? Object.assign({}, pick(PL.rallies, D, 31 + i, 0x51aa)) : Object.assign({}, bal);
      }
      const pool = kind === "visit" ? PL.visits : PL.visits.concat(PL.rallies);
      if (!pool.length) return null;
      return Object.assign({}, pick(pool, D, 41 + i, 0x51ab));
    }
    function durFor(kind, lo, hi) { return sec(lo + (hi - lo) * h01(D, kind.length, 0x51ac)); }
    let t0, t1;
    const k0 = kindFor(0), p0 = placeFor(k0, 0);
    if (!p0) return [];
    if (!two) {
      t0 = D + 0.08 + 0.18 * h01(D, 5, 0x51ad);                   // 08:00 .. 12:20
      t1 = t0 + durFor(k0, 55, 85);
      out.push(item(D, 0, k0, p0, t0, t1));
    } else {
      // a morning appearance and an afternoon one (the old 150 s day had to
      // cram them back to back at dawn; the 48-minute day has room)
      t0 = D + 0.06 + 0.10 * h01(D, 5, 0x51ad);                   // 07:30 .. 09:50
      t1 = t0 + durFor(k0, 40, 46);
      out.push(item(D, 0, k0, p0, t0, t1));
      const k1 = kindFor(1), p1 = placeFor(k1, 1);
      const s0 = Math.max(t1 + sec(8 + 5 * h01(D, 6, 0x51ae)), D + 0.33 + 0.12 * h01(D, 6, 0x51ae));   // 14:00 .. 16:50
      const e1 = Math.min(s0 + durFor(k1, 40, 46), D + 0.74);      // done before midnight
      if (p1 && e1 - s0 >= sec(38)) out.push(item(D, 1, k1, p1, s0, e1));
    }
    SCHED.cache[D] = out;
    SCHED.keys.push(D);
    while (SCHED.keys.length > 6) delete SCHED.cache[SCHED.keys.shift()];
    return out;
  }
  function item(D, i, kind, place, t0, t1) {
    const it = { id: "pa:" + D + ":" + i, kind: kind, place: place, t0: t0, t1: t1, hour0: +clockHour(t0).toFixed(2) };
    if (kind !== "speech" || place.stage === "rally") {
      const r = routeTo(place);
      if (r) it.route = r;
    }
    return it;
  }
  function lockdown() {
    const p = Pres();
    if (p && p.lockdown) { try { return p.lockdown() || { active: false }; } catch (e) {} }
    return { active: false };
  }
  function isCancelled(it) {
    const s = APP.state[it.id];
    if (s && (s.phase === "cancelled")) return true;
    if (s && (s.phase === "live" || s.phase === "done" || s.phase === "skipped")) return false;
    const L = lockdown();
    if (L.active && (L.until == null || L.until > it.t0) && (L.since == null || L.since < it.t1)) return true;
    if (current().kind === "vacant") return true;
    return false;
  }
  function schedule(day) {
    const D = day == null ? Math.floor(now()) : Math.floor(+day);
    if (!isFinite(D)) return [];
    let base = [];
    try { base = baseSchedule(D); } catch (e) { base = []; }
    const out = [];
    for (let i = 0; i < base.length; i++) {
      const it = base[i];
      const o = { id: it.id, kind: it.kind, place: Object.assign({}, it.place), t0: it.t0, t1: it.t1, hour0: it.hour0 };
      if (it.route) o.route = it.route.map(function (p) { return { x: p.x, z: p.z }; });
      if (isCancelled(it)) o.cancelled = true;
      out.push(o);
    }
    return out;
  }

  // ============================================================
  //  §4  CROWD BODIES — posted peds with props and poses
  // ============================================================
  const BUDGET = 50;
  const CROWD = { members: [], slots: [], stage: null, want: 0, tries: 0, drifting: [], supporters: 0, protesters: 0, press: null };
  const PROT = { active: false, at: null, size: 0, anger: 0, until: 0, members: [], police: [], slogans: [], chantT: 0, cooldownUntil: -1, drifting: [], startT: 0, lastEval: 0, captain: null, micAt: null, cruisers: [], cars: [], lineAdv: false, lineFiring: false, speech: null, overrun: false, overrunT: 0, stormers: [], mobLine: null, stormRefillT: 0,
    why: null, told: {}, tempT: 0, dead: 0, furyT: 0, endedAt: null, racks: 0, gate: null, gateT: -1 };
  const CONS = { items: [], t: 0 };
  function owned() {
    let n = CROWD.members.length + CROWD.drifting.length + PROT.members.length + PROT.police.length + PROT.drifting.length + GEAR.crew.length;
    for (let i = 0; i < CONS.items.length; i++) n += CONS.items[i].bodies.length;
    return n;
  }
  // may somebody (or a patrol car) come to be at this spot, or stop being
  // there: only where you could neither see nor hear it (city/protection.js
  // offstage, the one rule for everybody of the state's)
  function spawnSafe(x, z, force) {
    if (CBZ.citySpawnDraining) return false;
    if (force) return true;
    if (CBZ.protection && CBZ.protection.offstage) { try { return !!CBZ.protection.offstage(x, z, 0, false); } catch (e) {} }
    if (CBZ.npcTransitionSafe) { try { return !!CBZ.npcTransitionSafe(x, z, { minDistance: 95, maxDistance: 260, margin: 0.30, occlusion: false }); } catch (e) {} }
    return true;
  }
  function unpost(ped) {
    if (!ped || ped.dead) return;
    ped._pubWalk = null;
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(ped); return; } catch (e) {} }
    try {
      if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
      const arr = CBZ.cityPeds; if (arr) { const i = arr.indexOf(ped); if (i >= 0) arr.splice(i, 1); }
    } catch (e) {}
  }

  function setPose(ped, pose) {
    if (!ped || !ped.char) return;
    if (CBZ.setCharPose) { try { CBZ.setCharPose(ped.char, pose || "stand"); return; } catch (e) {} }
    ped.char.pose = pose || null;
  }

  // ---- props (shared geometry, cached materials) -------------------------
  let _stickGeo = null;
  function stickGeo() { return _stickGeo || (_stickGeo = new THREE.CylinderGeometry(0.017, 0.017, 1.0, 6)); }
  /* THE PLACARD: a 0.72 x 0.50 board stapled to the front of a 1.25 m
     furring strip. The prop's ORIGIN is the lower fist's grip on the stick
     and its +y runs up the stick, so entities/poses.js pubPlacard can put it
     on the solved hands every frame, mob.js can draw the same thing
     instanced, and a dropped one falls as ONE rigid body (systems/debris.js
     adopt, whole "all"). */
  const PLACARD = { stickBot: -0.25, stickLen: 1.35, stickW: 0.03, boardW: 0.72, boardH: 0.50, boardT: 0.012, boardY: 0.84, boardZ: 0.026,
                    gripY: 1.23, gripZ: 0.34 };          // the grip on an adult, in metres over the feet (poses.js PLACARD, measured)
  /* THE PLACARD IS ONE MESH, TWO DRAWS: the stick and the board's edges are
     the same pine (slot 0), the lettered faces are slot 1. It was a stick
     mesh plus a six-material box: seven draw calls a sign, and a protest's
     front rows hold dozens. Origin = the lower fist's grip (as above);
     mob.js draws the same geometry instanced (props.placardGeo). */
  let _plGeo = null;
  function placardGeo() {
    if (_plGeo) return _plGeo;
    const P = PLACARD;
    const st = new THREE.BoxGeometry(P.stickW, P.stickLen, P.stickW * 0.6); st.translate(0, P.stickBot + P.stickLen / 2, 0);
    const bd = new THREE.BoxGeometry(P.boardW, P.boardH, P.boardT); bd.translate(0, P.boardY, P.boardZ);
    const pos = [], nor = [], uv = [], idx = [], faces = [];
    const add = function (g) {
      const o = pos.length / 3, a = g.attributes;
      for (let i = 0; i < a.position.count; i++) {
        pos.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        uv.push(a.uv.getX(i), a.uv.getY(i));
      }
      return o;
    };
    const so = add(st), bo = add(bd);
    const si = st.index.array, bi = bd.index.array;
    // BoxGeometry: six faces of six indices, in +x -x +y -y +z -z order
    for (let i = 0; i < si.length; i++) idx.push(si[i] + so);
    for (let i = 0; i < 24; i++) idx.push(bi[i] + bo);
    for (let i = 24; i < 36; i++) faces.push(bi[i] + bo);
    const wood = idx.length;
    for (let i = 0; i < faces.length; i++) idx.push(faces[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.addGroup(0, wood, 0); g.addGroup(wood, idx.length - wood, 1);
    g.computeBoundingSphere();
    st.dispose(); bd.dispose();
    g._shared = true;
    return (_plGeo = g);
  }
  function giveSign(ped, text, support) {
    if (!ped || !ped.group) return;
    text = String(text || "ENOUGH").toUpperCase();
    const pr = new THREE.Group();
    pr.name = "placard";
    pr.position.set(0, PLACARD.gripY, PLACARD.gripZ);  // until the pose puts it on the fists
    pr.add(new THREE.Mesh(placardGeo(), signMats(text, support)));
    ped.group.add(pr);
    ped._pubProp = pr; ped._sign = text;
    if (ped.char) { ped.char._pubProp = pr; ped.char._pubPropKind = "sign"; ped.char._pubPh = Math.random() * 6; }
    setPose(ped, "pubPlacard");
    // mob.js watches every held prop: it leaves the hands on a fall or a run
    if (CBZ.heldPropWatch) { try { CBZ.heldPropWatch(ped); } catch (e) {} }
  }
  /* A BIG FLAG IN A CROWD'S OWN COLOUR, on a pole above the heads (no nation's, no party's sign on it: its colour is what it
     says). The cloth hangs a little and has the wind in it. id "#rrggbb". city/mob.js draws the same one for the rest of them. */
  const BIG = { pole: 2.3, y: 0.75, top: 1.86 }, _big = Object.create(null); let _cloth = null, _printed = null;
  function bigFlag(id) {
    if (!_cloth) {
      _cloth = new THREE.PlaneGeometry(1.5, 0.95, 10, 4); const P = _cloth.attributes.position;
      for (let i = 0; i < P.count; i++) { const u = 0.5 - P.getX(i) / 1.5, v = 0.5 - P.getY(i) / 0.95; P.setXYZ(i, -u * 1.42, -v * 0.95 - u * u * 0.16, Math.sin(u * 8.2 + v * 1.1) * 0.1 * Math.min(1, u * 2.2)); }
      _cloth.computeVertexNormals(); _cloth._shared = true;
    }
    // "#rrggbb": a plain one; "big:<id>": one of city/flags.js's designs (its pole is at the picture's left, the cloth's at u = 1)
    const own = /^big:/.test(id) ? id.slice(4) : null;
    if (own && !_printed) { _printed = _cloth.clone(); const U = _printed.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, 1 - U.getX(i)); _printed._shared = true; }
    let m = _big[id]; if (!m) { m = _big[id] = new THREE.MeshLambertMaterial(own && CBZ.flags ? { color: 0xffffff, map: CBZ.flags.texture(own), side: THREE.DoubleSide } : { color: parseInt(String(id).slice(1), 16) || 0x6e2b33, side: THREE.DoubleSide }); m._shared = true; }
    return { geo: own ? _printed : _cloth, mat: m };
  }
  function giveFlag(ped, flagId) {
    if (!ped || !ped.group) return;
    const pr = new THREE.Group();
    pr.name = "flag";
    pr.position.set(-0.22, 1.72, 0.3);              // the right hand, raised
    const st = new THREE.Mesh(stickGeo(), cm(0x3a3a3a));
    const own = /^(#|big:)/.test(String(flagId || "")); st.scale.y = own ? BIG.pole : 0.9; st.position.y = own ? BIG.y : 0.2; pr.add(st);
    if (own) { const B = bigFlag(flagId), c = new THREE.Mesh(B.geo, B.mat); c.position.y = BIG.top; c.receiveShadow = c.castShadow = false; pr.add(c); pr.userData.bigFlag = String(flagId); }
    // the cloth hoisted at the stick's top, the fly out toward -x
    if (!own && CBZ.flags) CBZ.flags.hand(pr, { x: 0, top: 0.645, z: 0, yaw: Math.PI, fly: 0.44, id: flagId || nation() });
    ped.group.add(pr);
    ped._pubProp = pr;
    if (ped.char) { ped.char._pubProp = pr; ped.char._pubPropKind = "flag"; ped.char._pubPh = Math.random() * 6; }
    setPose(ped, "pubFlag");
    if (CBZ.heldPropWatch) { try { CBZ.heldPropWatch(ped); } catch (e) {} }
  }
  /* A TORCH: what an angry crowd carries after dark. Origin = the fist round the
     stick, held up like a flag (the same pose). The stick with its burning wrap is
     one geometry in two colours, the flame three crossed leaves in a faint glow,
     added to what is behind it: no light object (city/mob.js gives the nearest few
     a real one out of the street's own pool). mob.js draws the same two instanced. */
  let _torch = null;
  function torchParts() {
    if (_torch) return _torch;
    const geo = new THREE.LatheGeometry([[0, -0.16], [0.014, -0.16], [0.017, 0.35], [0.036, 0.37], [0.041, 0.5], [0.022, 0.54], [0, 0.54]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 7);
    const P = geo.attributes.position, col = new Float32Array(P.count * 3), wood = new THREE.Color(0x7a5a38), wrap = new THREE.Color(0x231a14);
    for (let i = 0; i < P.count; i++) (P.getY(i) > 0.355 ? wrap : wood).toArray(col, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pos = [], c = [], tri = function (a, b, d, ca, cb, cd) { pos.push.apply(pos, a.concat(b, d)); c.push.apply(c, ca.concat(cb, cd)); };
    const H = [[0, 0.03, [1, 0.72, 0.3]], [0.1, 0.078, [1, 0.5, 0.12]], [0.22, 0.05, [0.85, 0.27, 0.04]], [0.38, 0, [0.3, 0.05, 0]]];
    for (let k = 0; k < 3; k++) { const s = Math.sin(k * Math.PI / 3), o = Math.cos(k * Math.PI / 3), at = function (h, e) { return [o * h[1] * e, h[0], s * h[1] * e]; };
      for (let i = 0; i < 3; i++) { const a = H[i], b = H[i + 1]; tri(at(a, -1), at(a, 1), at(b, 1), a[2], a[2], b[2]); tri(at(a, -1), at(b, 1), at(b, -1), a[2], b[2], b[2]); } }
    for (let k = 0; k < 2; k++) for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5, at = function (q) { return k ? [0, 0.15 + Math.sin(q) * 0.36, Math.cos(q) * 0.36] : [Math.cos(q) * 0.36, 0.15 + Math.sin(q) * 0.36, 0]; }; tri([0, 0.15, 0], at(a), at(b), [0.26, 0.1, 0.02], [0, 0, 0], [0, 0, 0]); }
    const fl = new THREE.BufferGeometry(); fl.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); fl.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), flameM = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mat._shared = flameM._shared = true;
    return (_torch = { geo: geo, mat: mat, flame: fl, flameM: flameM, top: 0.5 });
  }
  function giveTorch(ped) {
    if (!ped || !ped.group) return;
    const T = torchParts(), pr = new THREE.Group(); pr.name = "torch"; pr.position.set(-0.22, 1.72, 0.3);
    pr.add(new THREE.Mesh(T.geo, T.mat));
    const f = new THREE.Mesh(T.flame, T.flameM), ph = (ped.pos ? ped.pos.x * 7 + ped.pos.z * 3 : 0); f.position.y = T.top; f.renderOrder = 4;
    f.onBeforeRender = function () { const t = (CBZ.now || 0) / 1000 + ph; f.scale.set(1, 0.9 + 0.22 * Math.sin(t * 11) * Math.sin(t * 4.3), 1); f.rotation.y = t * 1.7; f.visible = (CBZ.nightAmount || 0) > 0.2 || !ped._pubProp; };
    pr.add(f); ped.group.add(pr); ped._pubProp = pr;
    if (ped.char) { ped.char._pubProp = pr; ped.char._pubPropKind = "flag"; ped.char._pubPh = ph; }
    setPose(ped, "pubFlag");
    if (CBZ.heldPropWatch) { try { CBZ.heldPropWatch(ped); } catch (e) {} }
  }
  // THE BULLHORN: a protest leader's megaphone (city/carryitems.js), at his mouth in his right hand
  // (entities/carry.js; mob.js draws the same model instanced)
  function giveBullhorn(ped) {
    const pr = ped && ped.group && CBZ.carry ? CBZ.carry.model("bullhorn") : null, ch = pr && ped.char;
    if (!pr) return;
    pr.name = "bullhorn";
    if (!ch) { pr.position.set(0, 1.5, 0.3); ped.group.add(pr); }
    else if (!CBZ.carry(ch, pr, { side: "r", now: true, onDrop: function () { return !!(CBZ.dropHeldProp && CBZ.dropHeldProp(ped, null)); } })) return;
    ped._pubProp = pr;
    if (ch) { ch._pubProp = pr; ch._pubPropKind = "bullhorn"; ch._pubPh = Math.random() * 6; }
    setPose(ped, "pubBullhorn");
    if (CBZ.heldPropWatch) { try { CBZ.heldPropWatch(ped); } catch (e) {} }
  }
  // Keep pr parented and managed by syncPubProp: flags switch to pubFlagCarry,
  // signs stay on pubPlacard (never detaching into floating static offsets)
  function lowerProp(ped) {
    const pr = ped && ped._pubProp;
    if (!pr || !ped.char) return;
    ped.char._pubProp = pr;
    if (ped._sign || ped.char._pubPropKind === "sign") {
      ped.char._pubPropKind = "sign";
      setPose(ped, "pubPlacard");
    } else if (ped.char._pubPropKind === "bullhorn") {
      setPose(ped, "pubBullhorn");
    } else {
      ped.char._pubPropKind = "flag";
      setPose(ped, "pubFlagCarry");
    }
  }
  function hype(ped, t) { if (ped && ped.char) ped.char._pubHype = t || 3; }

  const SUP_JOBS = ["teacher", "nurse", "office worker", "student", "retiree", "shop assistant", "electrician", "bus driver"];
  const PRO_JOBS = ["student", "activist", "labourer", "teacher", "nurse", "unemployed"];
  /* PEOPLE ARRIVE; THEY DO NOT APPEAR. A slot the player can see is never
     spawned on: the person is minted out of view (behind the crowd, off the
     padded screen or behind a wall) and WALKS to his place. This used to post
     him on the slot anyway once the fill was "late" (or forced), so peds.js
     minted him spawn-hidden: an invisible man standing in the crowd until the
     camera looked away. */
  function entryFor(x, z, invited) {
    const inv = !!invited;
    const st = inv ? CROWD.stage : (PROT.at || CROWD.stage || null);
    const ox = st ? st.x : x, oz = st ? st.z : z;
    let ax = x - ox, az = z - oz, L = Math.hypot(ax, az);
    if (L < 1e-3) { ax = 0; az = 1; L = 1; }
    ax /= L; az /= L;
    const DIRS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI];
    for (let r = 22; r <= 176; r += 14) {
      for (let k = 0; k < DIRS.length; k++) {
        const a = DIRS[k], c = Math.cos(a), si = Math.sin(a);
        const dx = ax * c + az * si, dz = -ax * si + az * c;
        let ex = x + dx * r, ez = z + dz * r;
        if (!inv) { const q = publicPoint(ex, ez); ex = q.x; ez = q.z; }
        if (!inv && CBZ.cityKeepOutAt && CBZ.cityKeepOutAt(ex, ez, 0.6, true)) continue;
        if (CBZ.queryCollidersNear) {
          const cs = CBZ.queryCollidersNear(ex, ez, 0.6, _entryCols);
          let inside = false;
          for (let i = 0; i < cs.length && !inside; i++) { const b = cs[i]; if (b.yaw == null && ex > b.minX - 0.5 && ex < b.maxX + 0.5 && ez > b.minZ - 0.5 && ez < b.maxZ + 0.5 && !(b.y0 > 1.5)) inside = true; }
          if (inside) continue;
        }
        if (!spawnSafe(ex, ez, false)) continue;
        return { x: ex, z: ez };
      }
    }
    return null;
  }
  const _entryCols = [];
  const WALKING = [];
  function postMember(x, z, face, role, idx, force, invited) {
    if (!CBZ.cityPostNpc || owned() >= BUDGET) return null;
    if (CBZ.citySpawnDraining) return null;
    let inv = !!invited;
    if (typeof x === "object" && x !== null) {
      const spec = x; inv = !!z;
      x = spec.x; z = spec.z; face = spec.face; role = spec.role; idx = spec.idx || 0; force = spec.force;
    }
    let at = { x: x, z: z }, walk = false;
    if (!spawnSafe(x, z, inv && force)) {
      if (!force) return null;
      at = entryFor(x, z, inv);
      if (!at) return null;                     // nowhere unseen to come from yet: try next tick
      walk = true;
    }
    let ped = null;
    try {
      const post = force === true ? CBZ.cityPostNpc : function (x, z, o) { return CBZ.cityPostBeat("prespublic:" + role + idx, x, z, o); };      // (true: they are to stand there now)
      ped = post(at.x, at.z, {
        job: role === "pro" ? PRO_JOBS[idx % PRO_JOBS.length] : SUP_JOBS[idx % SUP_JOBS.length],
        kind: "civilian", archetype: "resident", pin: !walk, face: face, armed: false, aggr: 0.08,
        wealth: role === "pro" ? 0.3 : 0.5, src: "prespublic:" + role,
      });
    } catch (e) { ped = null; }
    if (!ped) return null;
    if (walk) { ped._pubWalk = { x: x, z: z, face: face, t: 0, prop: null }; WALKING.push(ped); }
    const fy = CBZ.floorAt ? CBZ.floorAt(at.x, at.z) : 0;
    if (ped.pos && isFinite(fy)) ped.pos.y = fy;
    ped._pubRole = role;
    ped._iOnly = true;              // here for the President: his verbs, not the street's
    wireMember(ped, role);
    return ped;
  }

  /* ---- WHAT YOU DO WITH THE PEOPLE WHO CAME (2026-10-08) -------------------
     A protester:  E "Hear out": he says his piece, you nod, he goes home
                   (approval up a little; once a day it is on the news).
                   "Escort out" is the detail's (city/orders.js); a protester
                   walked off is a story too (the "guards-escort" bus below).
                   Come close and the nearest one calls out to you himself;
                   your answer rides on him (campaign_ui.js).
     A supporter:  E "Shake hands", the wheel "Selfie": a tick of approval
                   each, once per person.
     Every one of these is an act the one political model hears
     (CBZ.politics.act, city/politics.js) and prices; without it they fall
     back to the presidency's own approval and scandal. No store here.
     Anyone else of the state on the street (soldiers, officers on a line)
     offers only the President's orders about a man (city/orders.js). */
  // pacing only: one call-out at a time, one story a day per kind
  const PEOPLE = { heardNews: -1, removedNews: -1, callAt: -1e9 };
  function polAct(kind, t) {
    const PM = CBZ.politics;
    if (!PM || typeof PM.act !== "function") return false;
    try { const r = PM.act(kind, { target: t || null, by: "president", ideology: (t && t.ideology) || null, institution: null }); return !!(r && r.ok); } catch (e) { return false; }
  }
  function scandalUp(n) {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null, pol = w && w.politics;
    if (pol) pol.scandal = clamp((+pol.scandal || 0) + n, 0, 100);
  }
  function heard(ped) {
    if (!ped || ped.dead || ped._heard || !playerPres()) return false;
    ped._heard = true;
    const sl = (PROT.slogans && PROT.slogans[0]) || "ENOUGH";
    const line = { "NO CURFEW": "You can't lock us in our own homes!", "SOLDIERS OUT": "Get the soldiers off my street!", "RESIGN": "You promised us and you lied!",
      "WHERE IS THE MONEY": "Where did our money go?", "NO DICTATOR": "We voted for you! Remember that!", "BRING THEM HOME": "Bring my son home!",
      "STOP THE CRACKDOWN": "The cops beat up my brother!", "PROTECT US": "We're scared! Do something!" }[ped._sign || sl] || "We just want you to listen!";
    say(ped, line, "#ffd9c8", 3.2);
    if (!polAct("hear-out", ped)) shock(0.4);
    const d = Math.floor(now());
    if (PEOPLE.heardNews !== d) { PEOPLE.heardNews = d; news("President stops to talk with protesters"); }
    // he said it; he goes home
    setTimeout(function () {
      for (let i = PROT.members.length - 1; i >= 0; i--) if (PROT.members[i].ped === ped) { const m = PROT.members.splice(i, 1)[0]; if (m.slot) m.slot.ped = ped; startDrift(ped, PROT.drifting, PROT.at, false); return; }
      for (let i = CROWD.members.length - 1; i >= 0; i--) if (CROWD.members[i].ped === ped) { CROWD.members.splice(i, 1); startDrift(ped, CROWD.drifting, CROWD.stage, false); return; }
    }, 3200);
    return true;
  }
  function wireMember(ped, role) {
    const I = CBZ.interactions;
    if (!I || !I.registerFor) return;
    if (role === "pro") {
      I.registerFor(ped, { id: "pv-hear-out", slot: "e", prio: 30, campaignSafe: true, forceYes: true, label: "Listen",
        canShow: function () { return playerPres() && !ped.dead && !ped._heard; },
        onSelect: function () { heard(ped); } });
      return;
    }
    I.registerFor(ped, { id: "pv-shake-hands", offer: true, slot: "e", prio: 30, campaignSafe: true, forceYes: true, label: "Shake hands",
      canShow: function () { return playerPres() && !ped.dead && !ped._shook; },
      onSelect: function () { ped._shook = true; if (!polAct("handshake", ped)) shock(0.1); hype(ped, 3); say(ped, rpick(["It's an honor, sir!", "God bless you, Mr. President!", "Keep going, sir!"]), "#d9f2c8", 2.4); } });
    I.registerFor(ped, { id: "pv-selfie", prio: 28, campaignSafe: true, forceYes: true, label: "Selfie",
      canShow: function () { return playerPres() && !ped.dead && !ped._selfie; },
      onSelect: function () { ped._selfie = true; if (!polAct("selfie", ped)) shock(0.1); hype(ped, 3); say(ped, rpick(["My mother won't believe this!", "Say cheese, sir!", "I'm posting this tonight!"]), "#d9f2c8", 2.4); } });
  }
  // the nearest protester calls out when you come close; one at a time
  function tickCallOut() {
    const P = playerPos(), UI = CBZ.campaignUI;
    if (!P || !PROT.active || !PROT.members.length || !playerPres() || !UI || !UI.say) return;
    if (UI.replies && UI.replies()) return;
    const T = performance.now() / 1000;
    if (T - PEOPLE.callAt < 45) return;
    let best = null, bd = 7;
    for (let i = 0; i < PROT.members.length; i++) {
      const p = PROT.members[i].ped;
      if (!p || p.dead || p._heard || p._calledOut) continue;
      const d = distXZ(P, p.pos.x, p.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    PEOPLE.callAt = T; best._calledOut = true;
    const sl = best._sign || (PROT.slogans && PROT.slogans[0]) || "ENOUGH";
    const line = (CHANTS[sl] ? "Mr. President! " + CHANTS[sl].split("!")[0] + "!" : "Mr. President! Over here!");
    const ped = best;
    let pr = null;
    try { pr = UI.say(ped.name || "Protester", line, [{ id: "hear", label: "Listen" }, { id: "out", label: "Escort out" }], { actor: ped }); } catch (e) { pr = null; }
    if (pr && pr.then) pr.then(function (c) {
      if (c === "hear") heard(ped);
      else if (c === "out" && CBZ.cityOrders2 && CBZ.cityOrders2.takeDown) CBZ.cityOrders2.takeDown(ped, "escort");
    });
  }
  // a protester walked off by the detail is a story (city/orders.js bus)
  function onEscort(e) {
    if (!e || e.pubRole !== "pro") return;
    // city/orders.js already told the political model; without it, ours
    if (!(CBZ.politics && typeof CBZ.politics.act === "function")) { shock(-0.4); scandalUp(1); }
    const d = Math.floor(now());
    if (PEOPLE.removedNews !== d) { PEOPLE.removedNews = d; news("Secret Service drags a protester from the President's path"); }
  }
  // THE GATE OFFICER clears the road outside his gate when you tell him
  let gateWired = false;
  function wireGate() {
    const I = CBZ.interactions;
    if (gateWired || !I || !I.register) return;
    gateWired = true;
    I.register("ped", { id: "pv-clear-gate", slot: "e", prio: 30, campaignSafe: true, forceYes: true, anyone: true, label: "Clear",
      canShow: function (t) { return !!(t && !t.dead && t._protRole === "gate" && PROT.active && playerPres()); },
      onSelect: function (t) {
        say(t, "Clear the road! Move back!", "#dfe7ff", 2.4);
        if (!polAct("clear-protest", null)) { shock(-1); scandalUp(2); }
        disperseProtest();
      } });
  }
  // ============================================================
  //  §4b  THE CONTROVERSY ENGINE — sharp, polarizing flashpoints
  //  Every term seeds a real political powder keg that drives the mob's
  //  cardboard signs, chants, Chief's opening brief, Day-1 Resolute Desk
  //  folder, Press Room questions, balcony beats, Gate PA confrontation,
  //  and live TV address options.
  // ============================================================
  const CRISES = [
    {
      id: "files",
      title: "the sealed client list",
      chiefBrief: { news: "Sir, everybody's asking about the client list this morning.", crowd: "There are about ten thousand people at the front gate, and they want you to release it. The captain's waiting for you out there.", press: "The press is downstairs." },
      pressQ: "Mr. President! Sources say three of your own donors are on the client list. Are you covering for them?",
      proSlogans: ["RELEASE THE FILES", "WHO ARE YOU HIDING?", "NAME EVERY NAME", "STOP THE COVER-UP", "LOCK THEM ALL UP", "NO MORE SECRETS"],
      supSlogans: ["DEEP STATE HOAX", "FAKE LEAKS", "DRAIN THE SWAMP", "WITCH HUNT", "END THE SMEARS"],
      folder: {
        role: "chief", dept: "Department of Justice", subject: "The sealed client list",
        body: [
          "The list names billionaires, judges, and three of our biggest donors.",
          "About ten thousand people are outside demanding we release all of it.",
          "If we release it, we'll lose donors and allies. If we don't, the protests will get worse.",
        ],
        rec: "We need a decision today.",
        yesLabel: "Unseal all", noLabel: "Keep sealed",
        yesNews: "President orders full release of sealed client list", yesSub: "Donors scramble as names go public",
        noNews: "President keeps client list sealed, citing national security", noSub: "Outrage grows outside the White House",
        yesVec: { liberty: 0.12, welfare: 0.04 }, noVec: { liberty: -0.14, police: 0.06 },
        yesScandal: -8, noScandal: 14, yesShock: 3, noShock: -5, yesAnger: -0.30, noAnger: 0.25,
        ignoredNews: "White House refuses to say whether client files will ever be released",
      },
      balconyBeats: [
        {
          line: "I know everybody's talking about the client list.",
          a: { label: "Unseal names", say: "No more secrets! Every name on that list is going public tonight!", fit: 2.2, pro: true },
          b: { label: "Call it a smear", say: "That list is a hoax, made up by people who want me gone. I'm not releasing it!", fit: -1.6 },
        },
        {
          line: "A few billionaires think their money means the rules don't apply to them.",
          a: { label: "Prosecute elites", say: "Well, they do! I'm asking for indictments this week!", fit: 1.9 },
          b: { label: "Protect donors", say: "We don't put people on trial because a crowd is angry.", fit: -1.4 },
        },
      ],
      gateBeats: [
        {
          line: "I hear you! You want the client list released.",
          a: { label: "Unseal the list", say: "Every name is going public at noon!", anger: -0.32, pressure: -18, scandal: -6, shock: 2.5, news: "President agrees to release client list after protests", react: "cheer" },
          b: { label: "Call it a hoax", say: "That list is a smear, and I'm not going to be bullied into releasing it!", anger: 0.22, pressure: 18, scandal: 6, shock: -2.5, news: "President calls client list a hoax in front of protesters", react: "boo" },
        },
        {
          line: "A lot of you think the whole government is corrupt.",
          a: { label: "Indict the donors", say: "Nobody's above the law! Everyone on that list is going to be investigated!", anger: -0.18, pressure: -10, scandal: -3, shock: 1.5, react: "cheer" },
          b: { label: "Paid agitators", say: "Half of you were paid to be here!", anger: 0.20, pressure: 16, scandal: 3, shock: -1.8, react: "boo" },
        },
        {
          line: "You've been out here for hours and you want an answer.",
          a: { label: "Summon loyalists", say: "If you support me, come down here right now and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "I warned you! Captain, clear them out with tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.0, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "yes", label: "Unseal client list", line: "Tonight I'm declassifying the entire client list. Every page, no redactions.", pleases: "all", heat: 6, scandal: -9, shock: 3, anger: -0.30, vec: { liberty: 0.12 }, headline: "President declassifies entire client list on live TV" },
        { verb: "crisisB", side: "no", label: "Seal files forever", line: "The client list will stay classified for fifty years. Anyone who leaks it is going to prison.", pleases: "none", heat: 6, scandal: 12, shock: -4, anger: 0.25, force: 8, vec: { liberty: -0.14, police: 0.08 }, headline: "President seals client list for 50 years, threatens leakers" },
      ],
    },
    {
      id: "deport",
      title: "the dawn deportation sweeps",
      chiefBrief: { news: "Sir, there were immigration raids in four neighborhoods this morning.", crowd: "Now there are about ten thousand people at the front gate, and the captain's waiting for you.", press: "The press is downstairs." },
      pressQ: "Mr. President! There's video of armed agents raiding a school bus stop this morning. Do you stand by that?",
      proSlogans: ["STOP THE RAIDS", "SHUT THE CAMPS", "NO HUMAN IS ILLEGAL", "KEEP FAMILIES HOME", "END THE SWEEPS", "ABOLISH THE CAMPS"],
      supSlogans: ["DEPORT THEM ALL", "SEAL THE BORDER", "BUILD THE WALL", "NO AMNESTY", "LAW AND ORDER"],
      folder: {
        role: "police", dept: "Homeland Security", subject: "Operation Dawn Sweep",
        body: [
          "Detention centers are at 140% capacity after last night's raids.",
          "Mayors are telling their police not to cooperate, and there are protests outside.",
          "You can double the raids nationwide, or stop them and grant an emergency amnesty.",
        ],
        rec: "Expand the raids or stop them.",
        yesLabel: "Expand raids", noLabel: "Halt sweeps",
        yesNews: "President doubles immigration raids in major cities", yesSub: "Protests grow as new detention centers open",
        noNews: "President halts immigration raids after mass protests", noSub: "Supporters of the raids are furious as releases begin",
        yesVec: { nation: 0.14, police: 0.08, liberty: -0.08 }, noVec: { nation: -0.12, liberty: 0.10, welfare: 0.05 },
        yesScandal: 6, noScandal: -2, yesShock: -1, noShock: 1, yesAnger: 0.24, noAnger: -0.28,
        ignoredNews: "Immigration raids continue as White House stays silent",
      },
      balconyBeats: [
        {
          line: "I know a lot of you saw those federal vans on your street this morning.",
          a: { label: "Double the sweeps", say: "We have laws, and we're going to enforce them! The deportations are going to continue!", fit: 1.4 },
          b: { label: "Halt the raids", say: "No more raids on families! I'm stopping them tonight!", fit: 1.5, pro: true },
        },
        {
          line: "Some mayors say they won't cooperate with federal agents.",
          a: { label: "Arrest mayors", say: "Any mayor who gets in the way of federal agents is going to be arrested!", fit: -1.1 },
          b: { label: "Pass border reform", say: "We can have a secure border without terrifying entire neighborhoods.", fit: 1.6 },
        },
      ],
      gateBeats: [
        {
          line: "You're here because of the immigration raids.",
          a: { label: "Halt the raids", say: "I'm stopping the raids tonight. You can go home to your families.", anger: -0.32, pressure: -18, scandal: -4, shock: 2.0, news: "President halts immigration raids in front of protesters", react: "cheer" },
          b: { label: "Deport them all", say: "We're going to enforce every immigration law we have. I'm not backing down!", anger: 0.24, pressure: 18, scandal: 4, shock: -1.5, news: "President tells protesters he'll double deportations", react: "boo" },
        },
        {
          line: "You've all seen the pictures from the detention centers.",
          a: { label: "Close the camps", say: "We're closing the overflow camps this week.", anger: -0.20, pressure: -12, shock: 1.2, react: "cheer" },
          b: { label: "Build ten more", say: "If they're full, we'll build ten more!", anger: 0.22, pressure: 16, scandal: 4, shock: -2.0, react: "boo" },
        },
        {
          line: "There are a lot of you out here tonight.",
          a: { label: "Call loyalists", say: "If you want a secure border, come down here right now and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "That's enough! Captain, push them back with tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.0, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "yes", label: "Mass deportations", line: "Tomorrow morning we're starting the largest deportation operation in our history.", pleases: "mine", heat: 6, scandal: 6, shock: -1, anger: 0.26, force: 6, vec: { nation: 0.16, police: 0.08, liberty: -0.10 }, headline: "President orders largest deportation operation in history" },
        { verb: "crisisB", side: "no", label: "Abolish camps & amnesty", line: "Tonight I'm closing every detention center and signing an amnesty for millions of people.", pleases: "theirs", heat: 6, scandal: -2, shock: 1, anger: -0.30, vec: { nation: -0.16, liberty: 0.12, welfare: 0.08 }, headline: "President closes detention centers, grants amnesty" },
      ],
    },
    {
      id: "bailout",
      title: "the $400B bank bailout",
      chiefBrief: { news: "Sir, somebody leaked that we're about to give the banks four hundred billion dollars.", crowd: "There are about ten thousand angry people at the front gate, and the captain's waiting for you.", press: "The press is downstairs." },
      pressQ: "Mr. President! Families can't afford groceries, and you're giving four hundred billion to the banks. Who do you actually work for?",
      proSlogans: ["NO MORE BAILOUTS", "TAX THE BILLIONAIRES", "EAT THE RICH", "JAIL WALL STREET", "RENT IS ROBBERY", "STOP THE LOOTING"],
      supSlogans: ["SAVE THE MARKET", "CUT THE TAXES", "NO SOCIALISM", "FREE MARKET NOW", "STOP THE MOB"],
      folder: {
        role: "treasury", dept: "The Treasury", subject: "Emergency bank bailout ($400B)",
        body: [
          "Three of the biggest banks will fail on Monday unless we send them $400 billion tonight.",
          "Unions are threatening a general strike, and there are ten thousand protesters outside.",
          "You can approve the bailout, or let the banks fail and put a 70% tax on billionaires.",
        ],
        rec: "Approve the bailout or tax billionaires.",
        yesLabel: "Bail out banks", noLabel: "70% wealth tax",
        yesNews: "President approves $400B bailout for Wall Street banks", yesSub: "Crowds protest the bailout outside the White House",
        noNews: "President rejects bank bailout, signs 70% tax on billionaires", noSub: "Markets plunge as crowds celebrate",
        yesVec: { taxes: -0.10, welfare: -0.12 }, noVec: { taxes: 0.16, welfare: 0.14 },
        yesScandal: 10, noScandal: -4, yesShock: -4, noShock: 3, yesAnger: 0.26, noAnger: -0.30,
        ignoredNews: "Markets freeze as President stalls on $400B bailout",
      },
      balconyBeats: [
        {
          line: "The banks want four hundred billion dollars of your money.",
          a: { label: "Tax billionaires", say: "They're not getting a dime! We're going to tax the billionaires instead!", fit: 2.1, pro: true },
          b: { label: "Save the banks", say: "If those banks go under on Monday, a lot of you won't get a paycheck.", fit: -1.4 },
        },
        {
          line: "Your rent doubled, and bank executives got record bonuses.",
          a: { label: "Indict bank CEOs", say: "Any banker who broke the law is going to prison!", fit: 1.8 },
          b: { label: "Deregulate markets", say: "We need to cut regulations, cut taxes, and let businesses grow!", fit: -1.1 },
        },
      ],
      gateBeats: [
        {
          line: "You're angry about the banks, and you're angry about your rent.",
          a: { label: "Kill the bailout", say: "There's not going to be a bailout! We're going to tax the billionaires!", anger: -0.34, pressure: -20, scandal: -5, shock: 2.8, news: "President kills $400B bank bailout in front of cheering crowd", react: "cheer" },
          b: { label: "Back Wall Street", say: "If we don't save the banks, the whole economy goes down with them!", anger: 0.24, pressure: 18, scandal: 6, shock: -2.6, news: "President defends $400B bank bailout to angry protesters", react: "boo" },
        },
        {
          line: "A lot of you think the economy's rigged.",
          a: { label: "Freeze rents now", say: "I'm signing a national rent freeze tonight!", anger: -0.20, pressure: -12, shock: 1.8, react: "cheer" },
          b: { label: "Blame the crowd", say: "Standing out here isn't going to pay your bills. Go back to work!", anger: 0.22, pressure: 16, shock: -2.0, react: "boo" },
        },
        {
          line: "You're all still out here, and you want an answer.",
          a: { label: "Call supporters", say: "If you support me, come down here and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "Captain, clear the street! Use the tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.2, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "no", label: "70% billionaire tax", line: "There won't be a bailout. Tonight I'm taking over the failed banks and taxing billionaires seventy percent.", pleases: "theirs", heat: 6, scandal: -4, shock: 3, anger: -0.30, vec: { taxes: 0.18, welfare: 0.14 }, headline: "President imposes 70% tax on billionaires, refuses bank bailout" },
        { verb: "crisisB", side: "yes", label: "$400B bank bailout", line: "I've approved four hundred billion dollars to rescue our banks tonight.", pleases: "mine", heat: 5, scandal: 10, shock: -4, anger: 0.26, vec: { taxes: -0.10, welfare: -0.14 }, headline: "President signs $400B bank bailout on live TV" },
      ],
    },
    {
      id: "guns",
      title: "the gun confiscation memo",
      chiefBrief: { news: "Sir, somebody leaked the draft of the gun confiscation order.", crowd: "There are about ten thousand people at the front gate, and the captain needs to know what you want to do.", press: "The press is downstairs." },
      pressQ: "Mr. President! Your leaked memo talks about taking people's rifles door to door. Are you really going to do that?",
      proSlogans: ["COME AND TAKE IT", "HANDS OFF OUR GUNS", "DONT TREAD ON US", "NO CONFISCATION", "SHALL NOT INFRINGE", "ARM THE PEOPLE"],
      supSlogans: ["BAN ASSAULT RIFLES", "TAKE THE GUNS", "SAFE STREETS NOW", "DISARM MILITIAS", "END THE SHOOTINGS"],
      folder: {
        role: "police", dept: "Office of the Attorney General", subject: "Mandatory Firearm Seizure",
        body: [
          "The leaked order would let federal agents confiscate semi-automatic rifles.",
          "Militias are organizing against it, and gun-control groups want you to sign it.",
          "You can sign it, or kill it and expand gun rights.",
        ],
        rec: "Sign the order or kill it.",
        yesLabel: "Seize rifles", noLabel: "Burn memo",
        yesNews: "President signs mandatory assault rifle confiscation order", yesSub: "Sheriffs refuse to enforce it as gun-rights protests grow",
        noNews: "President kills gun confiscation order, promises to protect gun rights", noSub: "Gun-control groups outraged as crowds cheer",
        yesVec: { police: 0.12, liberty: -0.16 }, noVec: { liberty: 0.14, police: -0.06 },
        yesScandal: 6, noScandal: -2, yesShock: -2, noShock: 2, yesAnger: 0.28, noAnger: -0.30,
        ignoredNews: "Leaked gun confiscation draft sparks protests outside the White House",
      },
      balconyBeats: [
        {
          line: "You've all seen the leaked memo about guns.",
          a: { label: "Ban & confiscate", say: "Nobody needs a weapon of war at home. You're going to have to turn them in!", fit: -1.0 },
          b: { label: "Protect gun rights", say: "Nobody's coming to your door for your guns. That memo is dead!", fit: 1.7, pro: true },
        },
        {
          line: "Some sheriffs say they'll arrest federal agents who try to take guns.",
          a: { label: "Crush militias", say: "Any armed group that breaks federal law will be disarmed.", fit: -1.3 },
          b: { label: "Stand with sheriffs", say: "People who follow the law have every right to defend their homes.", fit: 1.5 },
        },
      ],
      gateBeats: [
        {
          line: "You're here because of that leaked memo about your guns.",
          a: { label: "Kill confiscation", say: "I'm tearing it up right now! Nobody's coming for your guns!", anger: -0.34, pressure: -18, scandal: -3, shock: 2.2, news: "President kills gun confiscation order in front of protesters", react: "cheer" },
          b: { label: "Turn them in", say: "The memo's real! Assault rifles are banned, and we start collecting them Monday!", anger: 0.28, pressure: 20, scandal: 5, shock: -2.4, news: "President doubles down on gun confiscation in front of angry crowd", react: "boo" },
        },
        {
          line: "There are militias in three states saying they're ready to fight.",
          a: { label: "De-escalate", say: "There won't be any raids. We're going after gangs, not law-abiding gun owners.", anger: -0.18, pressure: -10, shock: 1.2, react: "cheer" },
          b: { label: "Send the Bureau", say: "If they want a fight with the federal government, they're going to get one!", anger: 0.22, pressure: 18, shock: -2.0, react: "boo" },
        },
        {
          line: "I can see how angry you are.",
          a: { label: "Call supporters", say: "If you want safe streets, come down here and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "Get back from the fence! Captain, use the tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.0, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "yes", label: "Confiscate rifles", line: "Starting tonight, semi-automatic rifles are banned. We begin collecting them tomorrow.", pleases: "theirs", heat: 6, scandal: 6, shock: -2, anger: 0.28, force: 8, vec: { police: 0.12, liberty: -0.18 }, headline: "President orders door-to-door assault rifle confiscation" },
        { verb: "crisisB", side: "no", label: "Repeal all gun bans", line: "I'm getting rid of every federal gun restriction. People have a right to defend themselves.", pleases: "mine", heat: 5, scandal: -2, shock: 2, anger: -0.28, vec: { liberty: 0.16, police: -0.06 }, headline: "President repeals federal gun restrictions" },
      ],
    },
    {
      id: "surveillance",
      title: "the domestic wiretap leak",
      chiefBrief: { news: "Sir, a whistleblower just leaked files showing the CIA records everybody's calls and texts.", crowd: "There are about ten thousand people at the front gate, and the captain's waiting for you.", press: "The press is downstairs." },
      pressQ: "Mr. President! The CIA's recording everybody's phone calls without a warrant. Are you going after the whistleblower?",
      proSlogans: ["NO POLICE STATE", "DELETE THE DATABASE", "FREE THE LEAKER", "WARRANTS NOT SPIES", "HANDS OFF OUR PHONES", "END MASS SPYING"],
      supSlogans: ["LOCK UP THE LEAKER", "HANG THE TRAITOR", "SECURITY FIRST", "CATCH TERRORISTS", "TRUST THE AGENCY"],
      folder: {
        role: "bureau", dept: "National Security Agency", subject: "Project Panopticon",
        body: [
          "The CIA is recording calls, texts, and street cameras all over the capital without warrants.",
          "The whistleblower who leaked it is still hiding somewhere in the city.",
          "You can go after the whistleblower and keep the program, or shut it down and issue a pardon.",
        ],
        rec: "Go after the whistleblower or shut the program down.",
        yesLabel: "Hunt leaker", noLabel: "Shut it down",
        yesNews: "President orders manhunt for surveillance whistleblower", yesSub: "Protests grow as mass surveillance continues",
        noNews: "President ends mass surveillance and pardons whistleblower", noSub: "Intelligence chiefs furious as crowds celebrate",
        yesVec: { police: 0.14, liberty: -0.18 }, noVec: { liberty: 0.18, police: -0.08 },
        yesScandal: 11, noScandal: -7, yesShock: -3, noShock: 3, yesAnger: 0.26, noAnger: -0.32,
        ignoredNews: "President dodges questions as mass surveillance continues",
      },
      balconyBeats: [
        {
          line: "You've all seen the leaked files about the surveillance program.",
          a: { label: "Shut down spying", say: "The government shouldn't be reading your texts. I'm shutting it down tonight!", fit: 2.2, pro: true },
          b: { label: "Defend wiretaps", say: "That program stopped three attacks. If you have nothing to hide, you have nothing to worry about!", fit: -1.8 },
        },
        {
          line: "The whistleblower is still in hiding.",
          a: { label: "Pardon the leaker", say: "He told the truth, and he shouldn't go to prison for it. I'm giving him a full pardon!", fit: 1.9, pro: true },
          b: { label: "Charge with treason", say: "He stole state secrets, and we're going to find him and put him in prison!", fit: -1.5 },
        },
      ],
      gateBeats: [
        {
          line: "You're here because of the CIA leak.",
          a: { label: "Delete database", say: "I'm shutting the program down tonight, and I'm pardoning the whistleblower!", anger: -0.34, pressure: -18, scandal: -6, shock: 2.6, news: "President ends domestic surveillance in front of cheering crowd", react: "cheer" },
          b: { label: "Keep spying", say: "That program keeps you safe! And we're going to arrest the traitor who leaked it!", anger: 0.26, pressure: 18, scandal: 7, shock: -2.6, news: "President defends surveillance program, promises to jail leaker", react: "boo" },
        },
        {
          line: "A lot of you think this country's turning into a police state.",
          a: { label: "Fire Agency chief", say: "I'm firing the CIA Director tonight. From now on, they need a warrant.", anger: -0.20, pressure: -12, shock: 1.5, react: "cheer" },
          b: { label: "Nothing to hide", say: "The only people who should be worried are criminals!", anger: 0.22, pressure: 16, scandal: 4, shock: -2.0, react: "boo" },
        },
        {
          line: "Some of you have started throwing bottles at the officers.",
          a: { label: "Call loyalists", say: "If you support the police, come down here and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "Captain, clear the street! Use the tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.2, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "no", label: "Pardon leaker & end spying", line: "I'm ending warrantless surveillance, and I'm giving the whistleblower a full pardon.", pleases: "all", heat: 6, scandal: -8, shock: 3, anger: -0.32, vec: { liberty: 0.18, police: -0.06 }, headline: "President pardons whistleblower, ends mass surveillance" },
        { verb: "crisisB", side: "yes", label: "Expand wiretap grid", line: "I'm expanding the surveillance program to every phone and camera in the country, and we're going to find the traitor who leaked it.", pleases: "none", heat: 6, scandal: 12, shock: -4, anger: 0.26, force: 10, vec: { police: 0.14, liberty: -0.20 }, headline: "President expands phone surveillance, vows treason charges" },
      ],
    },
    {
      id: "war",
      title: "the leaked military draft",
      chiefBrief: { news: "Sir, the draft notices leaked online.", crowd: "There are about ten thousand people at the front gate, and the captain's waiting for you.", press: "The press wants answers too." },
      pressQ: "Mr. President! Draft notices for twenty-year-olds just leaked. Are you really sending them to fight overseas?",
      proSlogans: ["NO DRAFT", "END THE FOREVER WAR", "HELL NO WE WONT GO", "NO BLOOD FOR OIL", "BRING TROOPS HOME", "STOP FUNDING WAR"],
      supSlogans: ["PEACE THRU STRENGTH", "STRIKE THEM FIRST", "FINISH THE JOB", "SUPPORT OUR TROOPS", "CRUSH OUR ENEMIES"],
      folder: {
        role: "general", dept: "Department of Defence", subject: "Military draft order",
        body: [
          "We're losing a lot of soldiers overseas. The generals want to draft 250,000 people next month.",
          "People are burning their draft notices outside. The generals say pulling out means we lose.",
          "You can sign the draft, or cancel it and bring the troops home.",
        ],
        rec: "Sign the draft or bring the troops home.",
        yesLabel: "Sign draft", noLabel: "End war",
        yesNews: "President signs draft order calling up 250,000 people", yesSub: "Anti-war protests grow outside the White House",
        noNews: "President cancels draft and orders troops home", noSub: "Generals stunned as anti-war crowds celebrate",
        yesVec: { war: 0.20, nation: 0.08, liberty: -0.10 }, noVec: { war: -0.20, liberty: 0.10 },
        yesScandal: 8, noScandal: -3, yesShock: -4, noShock: 3, yesAnger: 0.28, noAnger: -0.32,
        ignoredNews: "White House silent on draft as protests grow",
      },
      balconyBeats: [
        {
          line: "I know some of you just got a draft notice.",
          a: { label: "Cancel the draft", say: "There's not going to be a draft! We're bringing the troops home!", fit: 2.2, pro: true },
          b: { label: "Defend the draft", say: "Freedom isn't free! When somebody threatens us, we fight!", fit: -1.5 },
        },
        {
          line: "Defense contractors want another fifty billion dollars.",
          a: { label: "Cut war spending", say: "We're done sending billions overseas while our own cities fall apart!", fit: 1.8 },
          b: { label: "Strike them first", say: "We're going to send more troops and more missiles, and we're going to win this war!", fit: -1.4 },
        },
      ],
      gateBeats: [
        {
          line: "You're here because of the draft.",
          a: { label: "Cancel the draft", say: "There won't be a draft! Tear up those notices! The troops are coming home!", anger: -0.34, pressure: -18, scandal: -4, shock: 2.6, news: "President cancels draft in front of protesters", react: "cheer" },
          b: { label: "Enforce the draft", say: "Dodging the draft is a crime. Serve your country or go to prison!", anger: 0.28, pressure: 20, scandal: 6, shock: -2.8, news: "President threatens draft resisters with prison", react: "boo" },
        },
        {
          line: "A lot of families have lost somebody in this war.",
          a: { label: "End foreign wars", say: "I'm not sending one more kid to die overseas!", anger: -0.20, pressure: -12, shock: 1.6, react: "cheer" },
          b: { label: "Call them cowards", say: "Our enemies are watching you right now, and they're laughing! We're going to finish this fight!", anger: 0.24, pressure: 18, shock: -2.4, react: "boo" },
        },
        {
          line: "I know you're scared, and I know you're angry.",
          a: { label: "Call patriots", say: "If you support our troops, come down here and stand with me!", action: "rally", anger: 0.14, pressure: 8, news: "President calls supporters to the White House to confront protesters", react: "roar" },
          b: { label: "Use tear gas", say: "That's enough! Captain, clear them out with tear gas!", action: "gas", anger: 0.16, pressure: -12, scandal: 5, shock: -2.2, react: "boo" },
        },
      ],
      addrStmts: [
        { verb: "crisisA", side: "no", label: "Cancel draft & end war", line: "Tonight I'm canceling the draft for good, and every soldier will be home in thirty days.", pleases: "theirs", heat: 6, scandal: -3, shock: 3, anger: -0.32, vec: { war: -0.22, liberty: 0.10 }, headline: "President cancels draft, orders troops home" },
        { verb: "crisisB", side: "yes", label: "Reinstate military draft", line: "Starting Monday, everyone between eighteen and twenty-six can be drafted.", pleases: "mine", heat: 6, scandal: 9, shock: -4, anger: 0.30, force: 8, vec: { war: 0.22, nation: 0.10, liberty: -0.14 }, headline: "President brings back the draft in national address" },
      ],
    },
  ];
  let _crisisOverride = null;
  function crisis() {
    if (_crisisOverride) {
      for (let i = 0; i < CRISES.length; i++) if (CRISES[i].id === _crisisOverride) return CRISES[i];
    }
    const seedNum = Number(CBZ.seed || g.seed || 1) || 1;
    const idx = Math.floor(h01(seedNum, strHash(seatId()), 0x7c1d) * CRISES.length) % CRISES.length;
    return CRISES[idx];
  }
  function strHash(s) { s = String(s || ""); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffff; return h; }
  function recentGateForce() {
    const T = now();
    if (ORD.gatefire != null && T - ORD.gatefire < pace(2.5)) return "fire";
    if (ORD.gategas != null && T - ORD.gategas < pace(2.5)) return "gas";
    return null;
  }
  function onCrisisAct(id, side, angerDelta) {
    const C0 = crisis();
    if (angerDelta && C0 && (!id || id === C0.id)) {
      CRIS.id = C0.id; CRIS.how = angerDelta < 0 ? "given" : "defied";
      if (angerDelta > 0) why("crisis", C0.title, 0.6); else whyNot("crisis");
      answered(0);                                   // (a yes or a no, but an answer)
    }
    if (!PROT.active || !PROT.mob || !CBZ.mob) return;
    if (angerDelta) {
      try { CBZ.mob.provoke(PROT.mob, angerDelta, angerDelta > 0 ? 12 : -10); } catch (e) {}
    }
    try { CBZ.mob.react(angerDelta > 0 ? "roar" : "cheer"); } catch (e) {}
  }

  /* WHAT IS ON THE BOARDS. What a person would actually write the night
     before with a marker: one to four words, about THIS president, THIS
     country, the live national controversy, and whatever extreme order he
     just gave. Never prints "PRESIDENT OUT". */
  function signName(s) {
    s = String(s || "").toUpperCase().trim();
    if (/^(PRESIDENT|PLAYER|THE|CHIEF|SIR|MR|MS|MRS)$/.test(s)) return "";
    return s && s.length <= 10 && /^[A-Z'-]+$/.test(s) ? s : "";
  }
  function presSurname() { const c = current(); return c && c.kind !== "vacant" ? signName(surname(c.name)) : ""; }
  function landName() {
    const r = countryRec();
    const n = String((r && r.name) || "").replace(/^(the\s+)?(republic|kingdom|federation|empire|state|commonwealth|union|people's republic)\s+of\s+/i, "")
      .replace(/\s+(federation|republic|kingdom|empire|union)$/i, "").trim();
    return /\s/.test(n) ? "" : signName(n);
  }
  function slogansNow() {
    const out = [];
    const T = now();
    const S = status();
    const recent = function (k, days) { return ORD[k] != null && T - ORD[k] < pace(days || 3); };
    const dep = deployments();
    const sn = presSurname(), land = landName();
    // what the country is angry about, the worst of it first (frontier/outcry.js)
    const oc = CBZ.frontier && CBZ.frontier.outcry ? pz(function () { return CBZ.frontier.outcry.signs(0); }) : null;
    if (oc && oc.length) out.push.apply(out, oc);
    // explosive live reactions to violence or authoritarian acts at the gate
    if (recent("gatefire", 3)) out.push("BLOOD ON YOUR HANDS", "MURDERER IN CHIEF", "ARREST THE PRESIDENT");
    if (recent("gategas", 2)) out.push("STOP GASSING US", "GAS WONT STOP US");
    if (curfewLive() || recent("curfew")) out.push("NO CURFEW", "LIFT THE CURFEW");
    if (dep.martial || recent("martial")) out.push("TANKS OFF OUR STREETS", "SOLDIERS OUT");
    if (recent("crackdown")) out.push("STOP THE CRACKDOWN", "FREE THEM ALL");
    if (recent("crown")) out.push("NO KINGS", sn ? "NO KING " + sn : "NO CROWN");
    if (recent("fascism")) out.push("NO DICTATOR", land ? "FREE " + land : "NEVER AGAIN");
    if ((S.emergency || 0) >= 40 || recent("emergency")) out.push("END THE EMERGENCY", "NO DICTATOR");
    if (recent("gatedead", 4)) out.push("SAY THEIR NAMES", "HOW MANY MORE");
    if (recent("taxup")) out.push("TAX THE BILLIONAIRES", "NO NEW TAXES");
    if (recent("war") || recent("strike") || recent("nuke")) out.push("WAR CRIMINAL", "NO BLOOD FOR OIL");
    // somebody they do not want in this house is on his way to it
    const vg = CBZ.stateVisit && CBZ.stateVisit.guest ? pz(function () { return CBZ.stateVisit.guest(); }) : null;
    if (vg) { const vn = String(vg.surname || "").toUpperCase(); return [vn + " GO HOME", vg.uniform ? "NO TABLE FOR TYRANTS" : "NOT IN OUR HOUSE", "NO DEAL WITH " + vn, "YOU EAT, WE PAY"]; }
    // the active national controversy leads the signs from minute one!
    const C = crisis();
    if (C && C.proSlogans) for (let i = 0; i < C.proSlogans.length; i++) out.push(C.proSlogans[i]);
    if (approval() < 35) out.push(sn ? "IMPEACH " + sn : "IMPEACH NOW", "RESIGN");
    // the angriest political bloc adds its sharpest boards
    const Pol = CBZ.politics;
    const A = Pol && Pol.angriest ? (function () { try { return Pol.angriest(); } catch (e) { return null; } })() : null;
    if (A && A.anger >= 55 && A.slogans) {
      for (let i = 0; i < A.slogans.length; i++) {
        if (!/^ENOUGH/i.test(A.slogans[i])) out.push(A.slogans[i]);
      }
    }
    if (!out.length) out.push("RELEASE THE FILES", "STOP THE COVER-UP", "IMPEACH NOW");
    return out.filter(function (s, i) { return s && out.indexOf(s) === i; });
  }
  function supportSlogans() {
    const sn = presSurname(), land = landName();
    const out = [];
    const C = crisis();
    if (C && C.supSlogans) for (let i = 0; i < C.supSlogans.length; i++) out.push(C.supSlogans[i]);
    out.push("FOUR MORE YEARS");
    if (sn) out.push("I STAND WITH " + sn);
    out.push(land ? land + " FIRST" : "LAW AND ORDER");
    return out.filter(function (s, i) { return s && out.indexOf(s) === i; });
  }

  // ---- the speech crowd ----------------------------------------------------
  function crowdSize() {
    const a = approval();
    return Math.round(8 + (clamp(a, 20, 80) - 20) / 60 * 28);       // 8 at 20% .. 36 at 80%
  }
  function protestShare() {
    const a = approval();
    let s = clamp((58 - a) / 70, 0.05, 0.7);
    s += anger() * 0.2;
    return clamp(s, 0.05, 0.85);
  }
  function makeSlots(stage, n) {
    const out = [];
    const f = stage.face;                             // the way the speaker looks = out to the crowd
    const dx = Math.sin(f), dz = Math.cos(f), px = Math.cos(f), pz = -Math.sin(f);
    const maxR = stage.invited ? 3 : 8;
    const stepR = stage.invited ? 1.45 : 1.9;
    let r = 0;
    while (out.length < n && r < maxR) {
      const cnt = stage.invited ? (10 + r * 2) : (7 + r);
      const dist = stage.d0 + r * stepR;
      for (let i = 0; i < cnt && out.length < n; i++) {
        // centre-out so a small crowd still fills the front middle
        const k = i === 0 ? 0 : (i % 2 ? (i + 1) / 2 : -i / 2);
        const lat = k * (stage.invited ? 1.45 : 1.35) + (r % 2 ? 0.55 : 0) + (h01(r, i, 0x5b1) - 0.5) * 0.35;
        const dd = dist + (h01(i, r, 0x5b2) - 0.5) * 0.35;
        const wx = stage.x + dx * dd + px * lat, wz = stage.z + dz * dd + pz * lat;
        // invited Rose-Garden / South-Lawn guests stand on the carriage court
        // clear of the front steps (d >= 12 m) and clear of the fountain island
        // (d <= 19 m), never clamped out to the front gate 146 m away!
        const q = stage.invited ? { x: wx, z: wz } : publicPoint(wx, wz);
        out.push({ x: q.x, z: q.z, row: r, lat: lat, face: faceTo(q.x, q.z, stage.x, stage.z) });
      }
      r++;
    }
    return out;
  }
  function buildBalconyPress(stage) {
    dropBalconyPress();
    const root = arenaRoot();
    if (!root || !stage || !stage.invited) return;
    const grp = new THREE.Group(), deep = CBZ.propDeep;
    grp.name = "balcony-press-pool";
    const f = stage.face, dx = Math.sin(f), dz = Math.cos(f), px = Math.cos(f), pz = -Math.sin(f);
    const dRope = stage.d0 - 1.35;
    const gy = CBZ.floorAt ? CBZ.floorAt(stage.x + dx * dRope, stage.z + dz * dRope) : 0.1;
    // velvet stanchion line framing the invited press & VIP section
    for (let k = -4; k <= 4; k++) {
      const x = stage.x + dx * dRope + px * (k * 2.2), z = stage.z + dz * dRope + pz * (k * 2.2);
      box(grp, x, gy + 0.45, z, 0.06, 0.9, 0.06, 0xc8a44e);
      box(grp, x, gy + 0.03, z, 0.28, 0.06, 0.28, 0xc8a44e);
      if (k < 4) {
        const nx = stage.x + dx * dRope + px * ((k + 0.5) * 2.2), nz = stage.z + dz * dRope + pz * ((k + 0.5) * 2.2);
        const rope = box(grp, nx, gy + 0.72, nz, 2.2, 0.045, 0.045, deep(0x8a1c1c));
        rope.rotation.y = f;
      }
    }
    // twin broadcast camera rigs on the press riser aimed UP at the balcony
    for (const s of [-3.2, 3.2]) {
      const cx = stage.x + dx * (dRope - 0.5) + px * s, cz = stage.z + dz * (dRope - 0.5) + pz * s;
      const rig = new THREE.Group();
      rig.position.set(cx, gy, cz);
      rig.rotation.y = faceTo(cx, cz, stage.x, stage.z);
      box(rig, 0, 0.68, 0, 0.07, 1.36, 0.07, deep(0x2e333a));
      box(rig, 0, 0.04, 0, 0.55, 0.06, 0.55, deep(0x2e333a));
      const cam = box(rig, 0, 1.48, 0, 0.24, 0.22, 0.44, deep(0x1a1d22));
      cam.rotation.x = -0.26;
      const lens = box(rig, 0, 1.54, 0.28, 0.14, 0.14, 0.26, deep(0x3b414a));
      lens.rotation.x = -0.26;
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.045), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
      led.position.set(0, 1.64, 0.18); rig.add(led);
      grp.add(rig);
    }
    CROWD.press = { group: grp, job: CBZ.unseen(grp, function () { root.add(grp); }) };
  }
  function dropBalconyPress() {
    const K = CROWD.press; if (!K) return; CROWD.press = null; K.job.off();
    CBZ.unseen(K.group, function () { if (K.group.parent) K.group.parent.remove(K.group); });
  }
  function stageOf(place) {
    if (!place) return null;
    if (place.stage === "balcony") {
      if (!B.group) return null;
      // INVITED SOUTH-LAWN / COURT AUDIENCE + PRESS POOL: stands 12..18 m out on
      // the carriage court past the perron steps and clear of the fountain island,
      // looking straight UP at the balcony. Protesters NEVER enter the grounds —
      // protesters remain strictly outside the front gate behind the bike racks!
      return { kind: "balcony", x: B.stand.x, y: B.deckY, z: B.stand.z, face: 0, d0: 14.0, place: place, pen: false, invited: true };
    }
    return { kind: "rally", x: place.x, y: 0.42, z: place.z, face: place.face || 0, d0: 5.2, place: place };
  }
  function crowdGather(stage, force) {
    if (!stage) return;
    if (CROWD.stage !== stage) {
      crowdRelease(CROWD.stage != null);       // the last crowd walks off (systems/leave.js removes it unseen)
      CROWD.stage = stage;
      if (stage.pen) penUse("speech", true);
      if (stage.invited) buildBalconyPress(stage);
      const n = stage.invited ? Math.min(14, Math.max(8, Math.round(crowdSize() * 0.45))) : crowdSize();
      // invited lawn audience is credentialed supporters & press pool (zero protesters inside fence)
      const share = stage.invited ? 0 : protestShare();
      CROWD.slots = makeSlots(stage, n);
      // protesters take the right-rear block: a real protest is a knot of
      // people, not a sprinkle
      const k = Math.round(n * share);
      const ord = CROWD.slots.map(function (s, i) { return { s: s, v: s.lat + s.row * 1.5 + i * 0.001 }; });
      ord.sort(function (a, b) { return b.v - a.v; });
      for (let i = 0; i < ord.length; i++) ord[i].s.role = i < k ? "pro" : "sup";
      const pro = slogansNow(), sup = supportSlogans();
      for (let i = 0; i < CROWD.slots.length; i++) {
        const s = CROWD.slots[i];
        if (stage.invited) {
          s.role = "sup"; s.sign = null;
          s.prop = h01(i, n, 0x5b3) < 0.35 ? "film" : "none";
        } else if (s.role === "pro") {
          s.sign = pro[i % pro.length];
        } else {
          const r = h01(i, n, 0x5b3);
          s.prop = r < 0.50 ? "flag" : r < 0.80 ? "sign" : "none";
          if (s.prop === "sign") s.sign = sup[i % sup.length];
        }
      }
      CROWD.want = n; CROWD.tries = 0;
      CROWD.supporters = n - k; CROWD.protesters = k;
    }
    crowdFill(force);
  }
  function crowdFill(force) {
    const st = CROWD.stage; if (!st) return;
    const P = playerPos();
    if (!force && distXZ(P, st.x, st.z) > 150) return;
    let made = 0, coming = 0;                       // (coming: those being made. A beat that only waits for them is none of the twenty-four)
    for (let i = 0; i < CROWD.slots.length; i++) if (!CROWD.slots[i].ped && CBZ.cityPostBeat.making("prespublic:" + CROWD.slots[i].role + i)) coming++;
    const late = force || (coming ? CROWD.tries : ++CROWD.tries) > 24 && "late";
    coming = 0;
    for (let i = 0; i < CROWD.slots.length; i++) {
      const s = CROWD.slots[i];
      if (s.ped) continue;
      if (!force && made >= 4) break;
      const ped = postMember(s.x, s.z, s.face, s.role, i, late, !!st.invited);
      if (!ped) { if (owned() >= BUDGET || CBZ.cityPostBeat.making("prespublic:" + s.role + i) && ++coming >= 4) break; continue; }
      s.ped = ped; made++;
      CROWD.members.push({ ped: ped, role: s.role, slot: s });
      if (st.invited) {
        if (s.prop === "film") setPose(ped, "film");
      } else {
        if (s.role === "pro") giveSign(ped, s.sign || "RESIGN", false);
        else if (s.prop === "flag") giveFlag(ped);
        else if (s.prop === "sign") giveSign(ped, s.sign || "FOUR MORE YEARS", true);
      }
    }
  }
  function crowdRelease(drift) {
    for (let i = 0; i < CROWD.members.length; i++) {
      const m = CROWD.members[i];
      if (drift) startDrift(m.ped, CROWD.drifting, CROWD.stage, false);
      else unpost(m.ped);
    }
    if (CROWD.stage && CROWD.stage.pen) penUse("speech", false);
    dropBalconyPress();
    CROWD.members.length = 0; CROWD.slots = []; CROWD.stage = null; CROWD.want = 0;
    CROWD.supporters = 0; CROWD.protesters = 0;
  }
  // WALKING OFF (drift) or RUNNING (flee). The pin comes off and peds.js's
  // own brain takes the body; we only take it back out of the world once it
  // has gone a way off or enough time has passed.
  function startDrift(ped, list, from, flee) {
    if (!ped || ped.dead) return;
    ped._pubWalk = null;                 // no longer walking in (tickWalkIn lets go)
    ped.staffPost = null;
    ped.controlled = false;
    const fx = from ? from.x : ped.pos.x, fz = from ? from.z : ped.pos.z;
    // a man who RUNS lets go of his sign (it falls, mob.js dropHeldProp);
    // one who walks home carries it
    if (flee && (ped._sign || ped._pubProp) && CBZ.dropHeldProp) { try { CBZ.dropHeldProp(ped, { fromX: fx, fromZ: fz }); } catch (e) {} }
    if (!flee && ped._pubProp) lowerProp(ped);
    else setPose(ped, null);
    if (flee && CBZ.cityFleeFrom) { try { CBZ.cityFleeFrom(ped, fx, fz); } catch (e) {} ped.fear = Math.max(ped.fear || 0, 4); }
    else {
      const dx = ped.pos.x - fx, dz = ped.pos.z - fz, L = Math.hypot(dx, dz) || 1;
      ped.state = "walk";
      if (ped.target && ped.target.set) ped.target.set(ped.pos.x + dx / L * 40, 0, ped.pos.z + dz / L * 40);
    }
    list.push({ ped: ped, t: 0 });
  }
  function tickDrift(list, dt) {
    const P = playerPos();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      d.t += dt;
      const p = d.ped;
      if (!p || p.dead) { list.splice(i, 1); continue; }
      const far = distXZ(P, p.pos.x, p.pos.z) > 40;
      // gone a way off, or long enough: out of the world, but only where
      // nobody can see him (systems/leave.js); until then he keeps walking
      if (((d.t > 12 && far) || d.t > 40) && (!CBZ.leave || CBZ.leave.unseen(p.pos))) { unpost(p); list.splice(i, 1); }
    }
  }
  function members(role) {
    const out = [];
    for (let i = 0; i < CROWD.members.length; i++) { const m = CROWD.members[i]; if (!m.ped.dead && (!role || m.role === role)) out.push(m); }
    return out;
  }
  function frontOf(list) {
    let best = null, bv = Infinity;
    for (let i = 0; i < list.length; i++) { const v = list[i].slot.row * 10 + Math.abs(list[i].slot.lat) + Math.random() * 3; if (v < bv) { bv = v; best = list[i]; } }
    return best;
  }
  const CHEERS = ["Yes!", "Hear, hear!", "Four more years!", "That's right!", "We're with you!", "I voted for you!", "Say it again!"];
  const BOOS = ["Boo!", "Liar!", "Resign!", "Shame!", "Nobody believes you!", "Where's my pension?", "My son's still in jail because of you!"];
  /* THE CROWD IS HEARD. One synthesised crowd (systems/audio.js crowdVoice)
     from the middle of the people who are actually there. Approval sets the
     balance: a cheer from a country that likes him is a big warm one with
     hardly a boo in it; a cheer at 20% is thin, and the protest block boos
     through it. A boo is the mirror. */
  function crowdSound(kind, proToo, sup, pro) {
    if (!CBZ.crowdVoiceAt) return;
    const all = sup.concat(pro);
    if (!all.length) return;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < all.length; i++) { x += all[i].ped.pos.x; y += all[i].ped.pos.y || 0; z += all[i].ped.pos.z; }
    x /= all.length; y /= all.length; z /= all.length;
    const a = approval() / 100;
    const proShare = pro.length / all.length, supShare = 1 - proShare;
    let cheer, boo;
    if (kind === "cheer") {
      cheer = supShare * (0.45 + 0.55 * a);
      boo = proToo ? proShare * 0.25 : proShare * (0.4 + 0.6 * (1 - a));
    } else {
      boo = Math.max(proShare, 0.35) * (0.5 + 0.5 * (1 - a));
      cheer = supShare * a * 0.3;
    }
    try { CBZ.crowdVoiceAt(x, z, { y: y + 1.5, cheer: cheer, boo: boo, size: all.length }); } catch (e) {}
  }
  function react(kind, proToo) {
    const sup = members("sup"), pro = members("pro");
    crowdSound(kind, proToo, sup, pro);
    if (kind === "cheer") {
      for (let i = 0; i < sup.length; i++) {
        hype(sup[i].ped.char ? sup[i].ped : null, 3.2);
        if (sup[i].slot.prop === "none") { setPose(sup[i].ped, "pubCheer"); sup[i].cheerT = 3.2; }
      }
      const f = frontOf(sup); if (f) say(f.ped, rpick(CHEERS), "#cfe3ff");
      if (proToo) { for (let i = 0; i < pro.length; i++) hype(pro[i].ped, 2.5); }
      else if (pro.length > 2) { const b = frontOf(pro); if (b) setTimeout(function () { say(b.ped, rpick(BOOS), "#ffb4a8"); }, 900); }
    } else {
      for (let i = 0; i < pro.length; i++) hype(pro[i].ped, 3.5);
      const b = frontOf(pro.length ? pro : sup);
      if (b) say(b.ped, pro.length ? rpick(BOOS) : "Come on...", "#ffb4a8");
    }
  }
  // the walk in: a standing order to the slot each frame (peds.js moveOrder
  // seam), the sign carried low on the way, posted and raised on arrival
  function tickWalkIn(dt) {
    const now = CBZ.now || 0;
    for (let i = WALKING.length - 1; i >= 0; i--) {
      const ped = WALKING[i], W = ped && ped._pubWalk;
      if (!W || ped.dead || !ped.group || !ped.group.parent || ped.state === "flee" || ped.rage || ped.controlled || ped.restraint) {
        if (ped) { if (ped.moveOrder && ped.moveOrder._pubWalk) ped.moveOrder = null; ped._pubWalk = null; }
        WALKING.splice(i, 1); continue;
      }
      W.t += dt;
      if (ped._pubProp && !W.prop) {
        const pr = ped._pubProp;
        W.prop = { pos: pr.position.clone(), rot: pr.rotation.clone(), pose: ped._sign ? "pubPlacard" : "pubFlag" };
        lowerProp(ped);
      }
      const d = Math.hypot(W.x - ped.pos.x, W.z - ped.pos.z);
      // stuck on the way (a wall the straight line never cleared): after 40 s
      // he is put on his slot, but only in a moment neither spot is seen
      const stuck = W.t > 40 && CBZ.npcTransitionSafe &&
        CBZ.npcTransitionSafe(ped.pos.x, ped.pos.z, { minDistance: 18, maxDistance: 150, occlusion: true }) &&
        CBZ.npcTransitionSafe(W.x, W.z, { minDistance: 18, maxDistance: 150, occlusion: true });
      if (d < 0.5 || stuck) {
        if (d >= 0.5) { ped.pos.x = W.x; ped.pos.z = W.z; }
        ped.moveOrder = null;
        ped.staffPost = { x: W.x, z: W.z, face: W.face || 0 };
        ped.state = "idle"; ped.speed = 0;
        if (ped.group) ped.group.rotation.y = W.face || 0;
        const fy = CBZ.floorAt ? CBZ.floorAt(W.x, W.z) : 0;
        if (isFinite(fy)) ped.pos.y = fy;
        if (W.prop && ped._pubProp) {
          ped._pubProp.position.copy(W.prop.pos); ped._pubProp.rotation.copy(W.prop.rot);
          if (ped.char) ped.char._pubProp = ped._pubProp;
          setPose(ped, W.prop.pose);
        }
        ped._pubWalk = null; WALKING.splice(i, 1); continue;
      }
      let o = ped.moveOrder;
      if (!o || !o._pubWalk) o = ped.moveOrder = { _pubWalk: true, x: 0, z: 0, speed: 1.4, stop: 0.3, t: 0 };
      o.x = W.x; o.z = W.z; o.speed = d > 6 ? 1.5 : 1.1; o.t = now;
    }
  }
  function tickCrowdPoses(dt) {
    for (let i = 0; i < CROWD.members.length; i++) {
      const m = CROWD.members[i];
      if (m.cheerT > 0) { m.cheerT -= dt; if (m.cheerT <= 0) setPose(m.ped, null); }
    }
  }
  // A CROWD DOES NOT BOLT ON ONE FRAME. Each person hears it after the sound
  // reaches him and he makes sense of it (distance + his own beat), flinches
  // at once, and then does what CBZ.brain.threat.respond says a person like
  // him does: runs, or freezes / ducks for a second first, then runs.
  const PANIC = [];
  function queuePanic(ped, list, x, z) {
    if (!ped || ped.dead) return;
    const d = distXZ(ped.pos, x, z);
    let r = "flee";
    const B = CBZ.brain;
    if (B && B.threat && typeof B.threat.respond === "function") {
      try { if (B.of) B.of(ped); r = B.threat.respond(ped, { x: x, z: z, kind: "gunshot", armed: true, distance: d }) || "flee"; } catch (e) { r = "flee"; }
    }
    const still = r === "freeze" || r === "cover" || r === "surrender";
    ped.poseCower = Math.max(ped.poseCower || 0, still ? 1.6 : 0.5);
    const beat = 0.12 + Math.min(0.9, d / 45) + h01(ped.id | 0, (d * 10) | 0, 71) * 0.45;
    if (ped._pubProp && CBZ.dropHeldProp) { try { CBZ.dropHeldProp(ped, null); } catch (e) {} }
    // taking cover: down on his heels, hands over his head (poses.js
    // coverHead), whatever he held let go first
    const cover = r === "cover";
    if (cover) setPose(ped, "coverHead");
    PANIC.push({ ped: ped, list: list, x: x, z: z, cover: cover, t: -(beat + (still ? 0.9 + h01(ped.id | 0, 3, 72) * 1.1 : 0)) });
  }
  function tickPanic(dt) {
    for (let i = PANIC.length - 1; i >= 0; i--) {
      const q = PANIC[i];
      q.t += dt;
      if (q.t < 0 && q.ped && !q.ped.dead) continue;
      PANIC.splice(i, 1);
      if (q.cover && q.ped && q.ped.char && q.ped.char.pose === "coverHead") setPose(q.ped, null);
      if (q.ped && !q.ped.dead) startDrift(q.ped, q.list, { x: q.x, z: q.z }, true);
    }
  }
  function panicAll(x, z) {
    for (let i = 0; i < CROWD.members.length; i++) queuePanic(CROWD.members[i].ped, CROWD.drifting, x, z);
    CROWD.members.length = 0; CROWD.slots = []; CROWD.stage = null;
    for (let i = 0; i < PROT.members.length; i++) queuePanic(PROT.members[i].ped, PROT.drifting, x, z);
    PROT.members.length = 0;
    if (CBZ.mob && CBZ.mob.panic) { try { CBZ.mob.panic(x, z); } catch (e) {} }
    if (CBZ.streetLife && CBZ.streetLife.panic) { try { CBZ.streetLife.panic(x, z, 60, 10); } catch (e) {} }
    if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(x, z, 1.2); } catch (e) {} }
  }

  /* ---- the rally stage: a riser, a lectern, two flags; only while in use ----
     It is set up some minutes before he speaks and taken down after it, both while nobody can see the place (core/sight.js unseen). Somebody
     who stands there and looks the whole time is no reason for him not to speak: what is not up when he begins does not come up any more,
     and he speaks from the ground (stage.y). */
  let RALLY = null;
  function buildRally(stage) {
    if (RALLY && RALLY.stage === stage) return; dropRally();
    const root = arenaRoot(); if (!root) return;
    const grp = new THREE.Group(), R = RALLY = { stage: stage, group: grp, plat: null, cols: [], job: null };
    const f = stage.face, dx = Math.sin(f), dz = Math.cos(f);
    const gy = floorY(stage.x, stage.z);
    const top = gy + 0.42;
    stage.y = gy;
    const riser = box(grp, stage.x + dx * 0.4, gy + 0.21, stage.z + dz * 0.4, 4.2, 0.42, 4.2, CBZ.propDeep(0x3b3f47));
    riser.rotation.y = f;
    const skirt = box(grp, stage.x + dx * 2.5, gy + 0.2, stage.z + dz * 2.5, 4.3, 0.36, 0.04, CBZ.propDeep(0x1d3160));
    skirt.rotation.y = f;
    const lx = stage.x + dx * 0.75, lz = stage.z + dz * 0.75;
    placeLectern(grp, lx, top, lz, f);
    for (const s of [-1, 1]) {
      const px = stage.x - dx * 0.8 + Math.cos(f) * s * 1.6, pz = stage.z - dz * 0.8 - Math.sin(f) * s * 1.6;
      if (CBZ.flags) CBZ.flags.staff(grp, { x: px, y: top, z: pz, flyX: -Math.cos(f) * s, flyZ: Math.sin(f) * s, height: 2.5, outdoor: true, id: nation() });
    }
    R.job = CBZ.unseen({ x: stage.x + dx * 0.4, y: gy, z: stage.z + dz * 0.4, r: 3, h: 3.2 }, function () {
      root.add(grp); stage.y = top;
      if (CBZ.platforms) {
        const h = 2.1;
        R.plat = { minX: stage.x + dx * 0.4 - h, maxX: stage.x + dx * 0.4 + h, minZ: stage.z + dz * 0.4 - h, maxZ: stage.z + dz * 0.4 + h, top: top };
        CBZ.platforms.push(R.plat); dirtyPlats();
      }
      lecternCol(R.cols, lx, top, lz, f); dirtyCols();
    });
  }
  function dropRally(now) {
    const R = RALLY; if (!R) return; RALLY = null; R.job.off(); if (!R.job.done) return;
    const down = function () {
      if (R.group.parent) R.group.parent.remove(R.group);
      const k = CBZ.platforms ? CBZ.platforms.indexOf(R.plat) : -1; if (k >= 0) { CBZ.platforms.splice(k, 1); dirtyPlats(); }
      for (const c of R.cols) uncol(c); dirtyCols();
    };
    if (now) down(); else CBZ.unseen({ x: R.stage.x, y: R.stage.y - 0.42, z: R.stage.z, r: 3, h: 3.2 }, down);
  }

  // ---- THE PEN: bike-rack barricades on the sidewalk in front of the gate --
  // Where any crowd at the Mansion stands (a protest, the balcony speech's
  // public). city/perimeter.js owns the plan (where the racks go, the crowd's
  // front row, the officers' spots, the apron the crowd may not enter);
  // protection.js mans the officers; the racks stand here while the pen is
  // open, and along the railing while it is not. A RACK IS A LOOSE 15 kg STEEL BARRIER, NOT A WALL (owner: "you can't
  // drive a car through the crowd, it's like there's a wall in front of
  // them"): each one is a systems/pushables.js piece — one instanced mesh for
  // all of them, a collider tagged pushProp that vehicles.js never walls a
  // car on. A body leans on it and shoves it; a car knocks it flying and over.
  // The crowd's own line is the perimeter's apron clamp, not these boxes.
  const PEN = { users: {}, recs: [], plan: null };      // recs: the racks that stand on the line now
  const RACK_HEX = 0xa4a9ad;
  // a 2.4 m galvanised crowd barrier in the piece's frame: end tubes, top and
  // bottom rails, eleven pickets, two splayed flat feet; local x along the run
  function rackBuild(box) {
    const L = 2.3, H = 1.08, t = 0.04;
    for (const s of [-1, 1]) {
      box(s * L / 2, 0.1 + (H - 0.1) / 2, 0, t * 1.3, H - 0.1, t * 1.3, RACK_HEX);
      box(s * (L / 2 - 0.1), 0.015, 0, 0.07, 0.03, 0.62, RACK_HEX);       // the foot
    }
    for (let k = 0; k < 6; k++) { const x = -L / 2 + (k + 0.5) * L / 6; box(x, H, 0, L / 6, t * 1.3, t * 1.3, RACK_HEX); box(x, 0.2, 0, L / 6, t, t, RACK_HEX); }      // (in lengths, so that a struck one can be bent)
    for (let k = 1; k <= 11; k++) box(-L / 2 + k * (L / 12), 0.2 + (H - 0.2) / 2, 0, 0.036, H - 0.2, 0.036, RACK_HEX);
  }
  /* WHERE IT TOUCHES THE WORLD (systems/loosebody.js), from its middle: along both rails, the ends, the tips of the four feet;
     and how it looks after something has met it: folded about the bumper, folded and twisted, ironed out by a track. */
  const RACK_BODY = (function () {
    const p = [], h = 0.55; for (let k = 0; k <= 6; k++) p.push([-1.15 + k * 2.3 / 6, 1.1 - h, 0]); for (let k = 0; k <= 4; k++) p.push([-1.15 + k * 0.575, 0.2 - h, 0]); for (const u of [-0.77, -0.38, 0, 0.38, 0.77]) p.push([u, 0.62 - h, 0]); for (const s of [-1, 1]) { p.push([s * 1.17, 0.62 - h, 0]); for (const f of [-1, 1]) p.push([s * 1.05, 0.035 - h, f * 0.29]); }
    const fold = function (a, at, lean, twist) { const c = Math.cos(a), s = Math.sin(a), m = 0.55 * s; return function (q) { const u = q[0] - at, d = Math.abs(u), y = q[1] / 1.1, x = q[0], z = q[2]; q[0] = at + u * c + z * s * Math.sign(u) * -1; q[2] = z * c + d * s - m + (y - 0.5) * lean * (1 - d) + twist * x * (y - 0.5); q[1] += -0.06 * y * Math.max(0, 1 - d * 1.6) * (lean ? 1 : 0); }; };
    return { points: p, steel: true, forms: { v: fold(0.24, 0.18, 0.16, 0), w: fold(0.55, -0.12, 0.3, 0.22), flat: function (q) { const x = q[0], z = q[2]; q[2] = (Math.abs(z) < 0.05 ? z : Math.sign(z) * (0.03 + Math.abs(z) * 0.1)) + 0.035 * Math.sin(x * 5.1 + q[1] * 3); q[0] = x * 1.02 + 0.05 * Math.sin(q[1] * 6 + x * 2); } } };
  })();
  function penUse(who, on) {
    const P = CBZ.perimeter;
    if (!P) return null;
    if (on) PEN.users[who] = true; else delete PEN.users[who];
    if (CBZ.mobNet) { CBZ.mobNet.pens = PEN.users; if (CBZ.mobNet.say) CBZ.mobNet.say(["pen", who, !!on]); }
    const any = Object.keys(PEN.users).length > 0;
    if (on) P.openPen("execmansion", who); else P.closePen("execmansion", who);
    PEN.plan = any ? PEN.plan || P.pen("execmansion") : null;      // (tickGear sets them out, and takes them in again)
    return PEN.plan || P.pen("execmansion");
  }
  /* ---- THE GATE'S GEAR: the racks, a microphone on its stand, a loudspeaker on its tripod ------------------------
     NOTHING OF IT COMES OUT OF NOWHERE. All of it used to be put in front of the gate in the moment a protest began, and
     taken away when it ended, whoever was looking. Now it is part of the place. The microphone and the loudspeaker
     stand beside the drive, always. The racks stand in a row along the railing, past both ends of the pen, and when
     the pen opens they go to their line: at once where nobody can see it (core/sight.js unseen), and while he looks on officers come and
     carry them over, one a man. The same way back. */
  const GEAR = { grp: null, racks: [], pa: [], crew: [], built: 0, wait: 0, call: 0 };
  const PA = [      // what, how far along the fence and out from it, which way it turns, kg, where it touches the world (from its middle)
    { name: "micstand", u: -7.6, v: 3, turn: Math.PI, kg: 12, pts: [[0.13, -0.76, 0], [-0.13, -0.76, 0], [0, -0.76, 0.13], [0, -0.76, -0.13], [0, 0, 0], [0, 0.76, 0.06]] },
    { name: "paspeaker", u: -8.7, v: 3.4, turn: 0, kg: 16, pts: [[0, -0.95, -0.5], [0.44, -0.95, 0.25], [-0.44, -0.95, 0.25], [0, -0.1, 0], [0.19, 0.3, 0.17], [-0.19, 0.3, 0.17], [0.12, 0.3, -0.17], [-0.12, 0.3, -0.17], [0.19, 0.95, 0.17], [-0.19, 0.95, 0.17], [0.12, 0.95, -0.17], [-0.12, 0.95, -0.17]] },
  ];
  // a place at the gate, u along the fence and v out from it: (hu, hv) from there is where one stands to lift what is on it
  function gearAt(pen, u, v, yaw, hu, hv) {
    const g = pen.gate, o = pen.out, t = pen.along, W = function (a, b) { return { x: g.x + t.x * a + o.x * b, z: g.z + t.z * a + o.z * b }; }, p = W(u, v), h = W(u + (hu || 0), v + (hv || 0));
    return { x: p.x, z: p.z, yaw: yaw, hx: h.x, hz: h.z };
  }
  function floorY(x, z) { const y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0; return isFinite(y) ? y : 0; }
  function rackAt(p, owner) {             // (a rack runs along (sin yaw, cos yaw))
    return CBZ.pushables.piece({ key: "pen-rack", build: rackBuild, parent: GEAR.grp, lx: p.x, lz: p.z, y: floorY(p.x, p.z), yaw: p.yaw - Math.PI / 2,
      mass: 15, tip: true, body: RACK_BODY, owner: owner, leash: 30, mode: "city", kind: "barrier" });
  }
  function paAt(q) {
    return CBZ.pushables.piece({ key: "gate-" + q.what.name, build: function (b) { b.mesh(new THREE.Mesh(CBZ.propModel(q.what.name), CBZ.propMaterial())); }, parent: GEAR.grp, lx: q.at.x, lz: q.at.z, y: floorY(q.at.x, q.at.z), yaw: q.at.yaw,
      mass: q.what.kg, tip: true, body: { points: q.what.pts, steel: true }, owner: "mansion-pa", leash: 0.2, mode: "city", kind: "stand" });
  }
  // two of the line, end to end: hooked to one another, high and low
  function hook(a, b) {
    if (!CBZ.looseBody || !a.b || !b.b || Math.hypot(a.ux - b.ux, a.uz - b.uz) > 2.9) return;
    let best = null; for (const s of [-1, 1]) for (const e of [-1, 1]) { const d = Math.hypot(b.ux + Math.cos(b.yaw) * e * 1.17 - a.ux - Math.cos(a.yaw) * s * 1.17, b.uz - Math.sin(b.yaw) * e * 1.17 - a.uz + Math.sin(a.yaw) * s * 1.17); if (!best || d < best.d) best = { d: d, s: s, e: e }; }
    if (best.d < 0.45) for (const y of [0.35, -0.3]) CBZ.looseBody.link(a.b, b.b, [best.s * 1.17, y, 0], [best.e * 1.17, y, 0]);
  }
  function rackOff(q) {
    if (!q.rec) return; const i = PEN.recs.indexOf(q.rec); if (i >= 0) PEN.recs.splice(i, 1);
    CBZ.pushables.remove(q.rec); q.rec = null; CBZ.perimeter.bindRacks("execmansion", PEN.recs);
  }
  function rackTo(q, to) {
    rackOff(q); q.at = to; q.rec = rackAt(to, to === q.line ? "mansion-pen" : "mansion-racks"); if (!q.rec || to !== q.line) return;
    for (const r of PEN.recs) hook(q.rec, r);
    PEN.recs.push(q.rec); CBZ.perimeter.bindRacks("execmansion", PEN.recs);
  }
  // knocked over, or shoved from its place
  function astray(q) { const r = q.rec; return !r || !!(r._over || r.tipS || r.b && r.b.used) || Math.hypot(r.ux - q.at.x, r.uz - q.at.z) > 0.3; }
  function buildGear() {
    const pen = CBZ.perimeter && CBZ.perimeter.pen("execmansion"), root = arenaRoot(), PU = CBZ.pushables;
    if (!pen || !root || !PU || !PU.piece || !CBZ.unseen({ x: pen.gate.x, z: pen.gate.z, r: 38, h: 2, waited: GEAR.built })) return;
    const grp = GEAR.grp = new THREE.Group(); grp.name = "mansion-gate-gear"; root.add(grp); root.updateMatrixWorld(true);
    // the racks from the middle of the line outwards, its two ends last: who carries one in never has one in his way
    const lat = function (b) { return (b.x - pen.gate.x) * pen.along.x + (b.z - pen.gate.z) * pen.along.z; }, run = Math.atan2(pen.along.x, pen.along.z), n = { "-1": 0, "1": 0 };
    GEAR.racks = pen.barricades.slice().sort(function (a, b) { return Math.abs(lat(a)) - Math.abs(lat(b)); }).map(function (b) {
      const u = lat(b), v = (b.x - pen.gate.x) * pen.out.x + (b.z - pen.gate.z) * pen.out.z, side = u < 0 ? -1 : 1, end = Math.abs(b.yaw - run) > 0.1;
      const q = { side: side, line: gearAt(pen, u, v, b.yaw, end ? side * 0.62 : 0, end ? 0 : -0.62), home: gearAt(pen, side * (pen.half + 2 + 2.42 * n[side]++), 0.86, run, 0, 0.62), at: null, rec: null, by: null };
      rackTo(q, q.home); return q;
    });
    GEAR.pa = PA.map(function (w) { const q = { what: w, at: gearAt(pen, w.u, w.v, Math.atan2(pen.out.x, pen.out.z) + w.turn) }; q.rec = paAt(q); return q; });
  }
  function dropGear() {
    for (const m of GEAR.crew) { if (m.mesh && CBZ.carry) CBZ.carry.drop(m.cop.char, m.mesh, { leave: true }); dropBody(m.cop, true); }
    if (CBZ.pushables) for (const o of ["mansion-pen", "mansion-racks", "mansion-pa"]) CBZ.pushables.removeOwner(o);
    PEN.recs.length = 0; if (CBZ.perimeter) CBZ.perimeter.bindRacks("execmansion", null);
    if (GEAR.grp && GEAR.grp.parent) GEAR.grp.parent.remove(GEAR.grp);
    GEAR.grp = null; GEAR.racks = []; GEAR.pa = []; GEAR.crew = []; GEAR.built = GEAR.wait = GEAR.call = 0;
  }
  function tickGear(dt) {
    if (!GEAR.grp) { GEAR.built += dt; buildGear(); return; }
    const out = !!PEN.plan, goal = function (q) { return out ? q.line : q.home; };
    const hid = function (q, to, h) { const r = q.rec, w = GEAR.wait; return CBZ.unseen({ x: to.x, z: to.z, r: 1.25, h: h, waited: w }) && (!r || CBZ.unseen({ x: r.x, z: r.z, r: 1.25, h: h, waited: w })); };
    for (const q of GEAR.pa) if (astray(q) && hid(q, q.at, 1.9)) { if (q.rec) CBZ.pushables.remove(q.rec); q.rec = paAt(q); }
    // (one knocked down on the line lies there as long as they are out)
    let L = GEAR.racks.filter(function (q) { return !q.by && (q.at !== goal(q) || astray(q) && !(out && q.at === q.line)); });
    if (!L.length && !GEAR.crew.length) { GEAR.wait = 0; return; }
    GEAR.wait += dt; if (!out) L.reverse();
    let n = CBZ.cardUp ? 16 : 4; L = L.filter(function (q) { if (!n || !hid(q, goal(q), 1.1)) return true; rackTo(q, goal(q)); n--; return false; });
    // he looks on: they are fetched
    const todo = L.filter(function (q) { return !astray(q); }), hot = PROT.storm || PROT.breached;
    GEAR.crew = GEAR.crew.filter(function (m) { return haul(m, todo, goal, hot, dt); });
    if (GEAR.wait > 3 && (GEAR.call -= dt) <= 0 && todo.length > GEAR.crew.length && GEAR.crew.length < 4 && !hot && !(CBZ.net && CBZ.net.noSim && CBZ.net.noSim())) {
      const side = GEAR.crew.length % 2 ? 1 : -1, h = GEAR.racks.find(function (q) { return q.side === side; }).home, o = gateOutN(), c = postCop(h.hx, h.hz, -o.x, -o.z, "prespublic:racks", function () { return flankFor(side) || flankFor(); });
      if (c) GEAR.crew.push({ cop: c, side: side, q: null, mesh: null, t: 0, do: "" }); else if (c === null) GEAR.call = 1.5;
    }
  }
  /* HIS WAY: along the railing on a lane LANE m out, clear of what stands on the strip, and off it straight to where he lifts or sets down. No leg
     is as long as 7 m: a longer one the streets' own steering takes (city/citynav.js), which keeps off every wall, and here are walls on both sides. */
  const LANE = 2.1, _wayHit = {}, _wayIn = { any: true, inside: true };
  function clearWay(pen, u0, v0, u1, v1) {             // (a body's width of it, and not past the racks themselves)
    const g = pen.gate, o = pen.out, t = pen.along, du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, y = floorY(g.x, g.z) + 0.9, dx = (t.x * du + o.x * dv) / l, dz = (t.z * du + o.z * dv) / l;
    for (const s of Math.abs(dv) > Math.abs(du) ? [-0.45, 0, 0.45] : [0, -0.45]) {
      const u = u0 + (Math.abs(dv) > Math.abs(du) ? s : 0), v = v0 + (Math.abs(dv) > Math.abs(du) ? 0 : s);
      if (CBZ.rayColliders && CBZ.rayColliders(g.x + t.x * u + o.x * v, y, g.z + t.z * u + o.z * v, dx, 0, dz, l, _wayHit, _wayIn)) return false;
    }
    return true;
  }
  function wayTo(m, to) {
    const pen = PEN.plan || CBZ.perimeter.pen("execmansion"), P = m.cop._post, c = m.cop.pos, g = pen.gate, o = pen.out, t = pen.along;
    const U = function (x, z) { return (x - g.x) * t.x + (z - g.z) * t.z; }, V = function (x, z) { return (x - g.x) * o.x + (z - g.z) * o.z; };
    const go = function (u, v) { P.x = g.x + t.x * u + o.x * v; P.z = g.z + t.z * u + o.z * v; }, u = U(c.x, c.z), v = V(c.x, c.z), tu = U(to.hx, to.hz), tv = V(to.hx, to.hz), line = tv > LANE + 1;
    if (to.up == null) {                                 // where he leaves the lane for it: straight out, or a little beside it if something stands in between
      to.up = tu; if (line) for (const d of [0, 2.7, -2.7]) { const q = tu + d * Math.sign(tu); if (clearWay(pen, q, LANE, q, tv) && (!d || clearWay(pen, q, tv, tu, tv))) { to.up = q; break; } }
    }
    if (v < LANE + 0.4) m.via = null;                    // (via: the place on the line whose way he is on)
    const f = m.via;
    if (f && f !== to) { if (Math.abs(u - f.up) > 0.4 && v > V(f.hx, f.hz) - 0.5) go(f.up, V(f.hx, f.hz)); else go(f.up, LANE); }
    else if (line && Math.abs(v - tv) < 0.4) { m.via = to; go(tu, tv); }
    else if (f || Math.abs(u - to.up) < 0.4) { if (line) m.via = to; go(to.up, tv); }
    else go(u + clamp(to.up - u, -6, 6), LANE);
  }
  /* ONE MAN OF THEM: to a rack, it in his hand, over to its place, down. He hangs it from his fist by a picket, its foot just off the ground. */
  const RACK_HOLD = { kg: 15, how: "hang", box: [2.36, 1.1, 0.1], mid: [0, 0.55, 0], grip: [0, 0.62, 0], r: 0.018, up: [0, 1, 0], long: [1, 0, 0], plain: true };
  let rackGeo = null;
  function haul(m, todo, goal, hot, dt) {
    const c = m.cop, V = CBZ.verbs; m.t += dt;
    if (c.dead || c.ko > 0 || c.armed || !c._post || hot || m.t > 45) { letGo(m); dropBody(c); GEAR.call = 12; return false; }
    if (!m.q) {
      const i = Math.max(0, todo.findIndex(function (q) { return q.side === m.side; })), q = todo[i];
      if (!q) { dropBody(c); return false; }             // that was the last: he goes
      todo.splice(i, 1); q.by = m; m.q = q; m.do = "go"; m.t = -Math.hypot(c.pos.x - q.at.hx, c.pos.z - q.at.hz);
    }
    const q = m.q, busy = m.do === "take" || m.do === "put", to = m.do === "go" ? q.at : goal(q), P = c._post;
    if (m.do === "go" && (q.at === goal(q) || astray(q))) { q.by = m.q = null; return true; }      // (not wanted there any more, or somebody ran into it)
    P.tol = 0.3; P.v = m.mesh ? 1.6 : Math.hypot(c.pos.x - to.hx, c.pos.z - to.hz) > 12 ? null : 2.4; P.fx = to.x - to.hx; P.fz = to.z - to.hz;
    if (busy) { P.x = c.pos.x; P.z = c.pos.z; return true; }
    wayTo(m, to);
    if (Math.hypot(c.pos.x - to.hx, c.pos.z - to.hz) > 0.5) return true;
    m.t = -Math.hypot(q.line.x - q.home.x, q.line.z - q.home.z);
    if (m.do === "go") {
      const r = q.rec;
      if (!rackGeo) { const G = r.pool.mesh.geometry; rackGeo = new THREE.BufferGeometry(); for (const k of ["position", "normal", "color"]) rackGeo.setAttribute(k, G.attributes[k]); rackGeo.setIndex(G.index); rackGeo._shared = true; }
      const o = m.mesh = new THREE.Mesh(rackGeo, r.pool.mesh.material); o.castShadow = true; o.userData.hold = RACK_HOLD;
      o.position.set(r.ux, r.fy, r.uz); o.rotation.y = r.yaw; GEAR.grp.add(o); rackOff(q); m.do = "take";
      V.pickup(c, o, { carry: { side: "r", keep: true }, onTaken: function () { if (m.mesh === o) m.do = "haul"; } });
    } else {
      const o = m.mesh; m.do = "put";
      V.putDown(c, o, { x: to.x, y: floorY(to.x, to.z), z: to.z, yaw: to.yaw - Math.PI / 2, root: GEAR.grp }, { carry: true, onPlaced: function () { if (m.mesh !== o) return; m.mesh = null; if (o.parent) o.parent.remove(o); rackTo(q, to); q.by = m.q = null; } });
    }
    return true;
  }
  // he is hit, or has to run: what he carries falls where he is, and lies there until somebody can put it right unseen
  function letGo(m) {
    const q = m.q, o = m.mesh; m.q = m.mesh = null; if (!q) return; q.by = null; if (!o) return;
    o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, yaw = Math.atan2(-e[2], e[0]), at = { x: e[12], z: e[14], yaw: yaw + Math.PI / 2 };
    if (CBZ.carry) CBZ.carry.drop(m.cop.char, o, { leave: true }); if (o.parent) o.parent.remove(o);
    rackTo(q, at); if (q.rec) CBZ.pushables.tip(q.rec, Math.sin(yaw), Math.cos(yaw));
  }
  function penReset() {
    for (const k in PEN.users) if (CBZ.perimeter) CBZ.perimeter.closePen("execmansion", k);
    PEN.users = {}; PEN.plan = null; dropGear();
  }
  // a point a crowd may stand on (never on secured ground or the gate apron)
  function publicPoint(x, z) {
    const P = CBZ.perimeter;
    if (!P) return { x: x, z: z };
    const q = P.clampOut(x, z, {});
    return { x: q.x, z: q.z };
  }

  // ============================================================
  //  §5  WHAT THE COUNTRY IS ANGRY ABOUT — read off the bus and the state
  // ============================================================
  const ORD = {};                       // order key -> dayTime of its last yes
  const ATTACK = { t: null };
  let busWired = false;
  function wireBus() {
    if (busWired) return;
    const p = Pres();
    if (!p || typeof p.on !== "function") return;
    busWired = true;
    try {
      p.on("order", function (e) {
        if (!e || !e.key || e.ok === false) return;
        ORD[e.key] = now();
        const W = WHY_ORDER[e.key]; if (W) why(e.key, W[0], W[1]);
        if (e.key === "peace") whyNot("war");
        if ((e.key === "crackdown" || e.key === "martial") && PROT.active) disperseProtest("crackdown");
      });
      p.on("meeting", function (e) { if (e && e.id === "crowd" && e.phase === "ended") crowdLeaderTold(e.how); });
      p.on("attack", function (e) { ATTACK.t = now(); why("attack", e && e.gate ? "the attack at the gate" : "the bombing", 0.3); });
      // somebody dead or taken on his word: whoever it was had people
      p.on("act", function (e) {
        const V = e && e.target && { kill: 0.35, arrest: 0.2, detain: 0.15, ban: 0.5, deploy: 0.8 }[e.verb];
        // (his orders about a person reach the street when the street hears of
        // them, not when they are carried out: "order-known" below)
        if (V && CBZ.known && e.by !== "self" && /^(kill|arrest|detain)$/.test(e.verb)) return;
        if (!V || e.by === "unknown" || !(e.reactions || []).some(function (r) { return r.mood === "angry"; })) return;
        const n = clamp(+e.target.notable || 0, 0, 1), many = !(n >= 0.25) && (e.count | 0) >= 3;
        if (!(n >= 0.25) && !many) return;
        const who = e.target.plural || (e.target.title ? e.target.title + " " : "") + (e.target.name || "them");
        const what = many ? (e.verb === "kill" ? "the killings" : "the arrests") : { kill: "the killing of " + who, arrest: "the arrest of " + who, detain: "the arrest of " + who, ban: "the ban on " + who, deploy: "the troops sent against " + who }[e.verb];
        why(e.verb + ":" + (many ? "many" : who), what, V + n * 0.5);
      });
      // WHAT THE COUNTRY HAS HEARD about somebody he had killed or taken
      // (city/orders.js: seen by people, told, or simply missing). A killing
      // nobody lived to tell of never gets here
      p.on("order-known", function (e) {
        if (!e || e.how === "refused" || !(e.weight > 0.05)) return;
        const who = ((e.title && e.kind !== "met" ? e.title + " " : "") + (e.name || "")).trim() || "them";
        why("order:" + (e.id || who), e.how === "killed" ? "the killing of " + who : e.how === "lost" || e.known === "missing" ? "what became of " + who : "the arrest of " + who, e.weight);
      });
      // a war that goes badly comes home
      p.on("battle-ended", function (e) {
        const me = seatId(); if (!e || !me || !e.dead || e.dead[me] == null) return;
        const lost = e.loser === me, n = e.dead[me] | 0;
        if (lost || n >= 20) why("war", lost ? "the defeat" + (e.where ? " at " + e.where : "") : "the war dead", clamp((lost ? 0.5 : 0.35) + n / 400, 0, 0.9));
      });
      p.on("guards-escort", onEscort);
      p.on("lockdown", function (e) { if (e && e.active) cancelRest("lockdown"); });
    } catch (e) {}
    if (typeof p.onAssassinated === "function") {
      try { p.onAssassinated(function (ev) { onPresidentDown(ev); }); } catch (e) {}
    }
  }
  /* WHY THEY ARE HERE. A ledger of what the street holds against him: every
     entry is something that happened (an order of his on the bus, a death or
     an arrest laid at his door, an attack, a lost battle, force used on the
     people at his gate), how much it weighs (0..1) and when. It fades over
     WHY_FADE pace days. The heaviest one now is what a crowd at the gate is
     about: the news says it, the boards say it, the man at the gate says it. */
  const WHY = [], WHY_FADE = 5;
  const CRIS = { id: null, how: null };           // the inherited controversy: null (open), "given" (he gave in), "defied"
  const WHY_ORDER = {
    curfew: ["the curfew", 0.5], martial: ["the soldiers in the streets", 0.8], crackdown: ["the crackdown", 0.8], crown: ["the crown", 0.9],
    fascism: ["the end of the republic", 0.95], communism: ["the state takeover", 0.8], emergency: ["the emergency powers", 0.6], taxup: ["the new taxes", 0.45],
    war: ["the war", 0.6], strike: ["the bombing", 0.5], nuke: ["the bomb", 1], "strike-own": ["bombs on our own people", 1], "nuke-own": ["the bomb on our own people", 1],
    surveillance: ["the listening", 0.5], nationalise: ["the seizures", 0.4], surge: ["the police on every corner", 0.35], wall: ["the wall", 0.3], pardon: ["the pardon", 0.3],
  };
  function why(key, what, w) {
    const T = now();
    for (let i = 0; i < WHY.length; i++) if (WHY[i].key === key) { const q = WHY[i]; q.w = clamp(Math.max(w, weighs(q, T) + w * 0.35), 0, 1); q.t = T; q.what = what || q.what; return q; }
    const q = { key: key, what: what, w: clamp(w, 0, 1), t: T };
    WHY.push(q); if (w >= 0.3) PROT.eased = 0;
    if (WHY.length > 16) { let lo = 0; for (let i = 1; i < WHY.length; i++) if (weighs(WHY[i], T) < weighs(WHY[lo], T)) lo = i; WHY.splice(lo, 1); }
    return q;
  }
  function weighs(q, T) { return q.w * clamp(1 - (T - q.t) / pace(WHY_FADE), 0, 1); }
  function whyNot(key) { for (let i = WHY.length - 1; i >= 0; i--) if (WHY[i].key === key) WHY.splice(i, 1); }
  // the heaviest reason now, {key, what, w, t}; the open controversy when nothing outweighs it
  function whyNow() {
    const T = now(), C = crisis();
    let best = null, bw = 0.05;
    for (let i = 0; i < WHY.length; i++) { const w = weighs(WHY[i], T); if (w > bw) { bw = w; best = WHY[i]; } }
    if (C && C.id === CRIS.id && CRIS.how === "given") return best ? { key: best.key, what: best.what, w: bw, t: best.t } : null;
    if (C && bw < 0.3) return { key: "crisis", what: C.title, w: 0.3, t: null };
    return best ? { key: best.key, what: best.what, w: bw, t: best.t } : null;
  }
  /* WHAT CAN BE TAKEN BACK, AND WHAT CAN ONLY BE SAID. Every reason has its
     answer: `run` really takes the order back (false: it could not be), `ask`
     is the one sentence the crowd's own voice says, `keep` what he says when
     he stands by it. A death has no undoing; there he can only say it was
     wrong, and that weighs less than an order lifted. */
  function pz(fn) { try { return fn(); } catch (e) { return null; } }
  function policyBack(vec) { return !!pz(function () { return CBZ.politics.act("policy", { by: "self", verbWord: "withdraw", vec: vec, news: false }); }); }
  const UNDO = {
    curfew: { ask: "End the curfew.", label: "Lift curfew", say: "The curfew's over, starting right now!", keep: "The curfew stays until this city's safe at night.", run: function () { return pz(function () { return CBZ.gov.lift("curfew"); }) !== null; } },
    surge: { ask: "Get the police off our streets.", label: "Recall police", say: "I'm sending the extra police home tonight.", keep: "The police are staying where they are.", run: function () { return pz(function () { return CBZ.gov.lift("surge"); }) !== null; } },
    martial: { ask: "Get the soldiers off our streets.", label: "Recall army", say: "The soldiers are going home tonight!", keep: "The soldiers are staying until things calm down.", run: function () { return pz(function () { return CBZ.gov.lift("martial"); }) !== null; } },
    crackdown: { ask: "Let everybody you arrested go.", label: "Let them all go", say: "Everybody we arrested is going home tonight!", keep: "They broke the law, so they're going to court.", run: function () { return policyBack({ police: -0.2, liberty: 0.2 }); } },
    taxup: { ask: "Get rid of the new tax.", label: "Drop tax", say: "The new tax is gone! You won't have to pay it.", keep: "We need that money to run this country. The tax stays.", run: function () { const p = Pres(), r = p && p.order ? pz(function () { return p.order("taxdown"); }) : null; return !!(r && r.ok !== false); } },
    emergency: { ask: "End the state of emergency.", label: "End emergency", say: "The emergency's over, and I'm giving those powers back.", keep: "The emergency ends when the danger's over.", run: function () { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null, q = w && w.politics; if (!q) return false; q.emergencyPowers = 0; return policyBack({ liberty: 0.2 }); } },
    surveillance: { ask: "Stop spying on us.", label: "End wiretaps", say: "I'm shutting the program down tonight. Nobody's going to be listening to your calls.", keep: "That program keeps you safe.", run: function () { return policyBack({ surveillance: -0.35, liberty: 0.15 }); } },
    nationalise: { ask: "Give people their property back.", label: "Give it back", say: "Everything we took is going to be given back.", keep: "Those companies belong to all of us now.", run: function () { return policyBack({ welfare: -0.2, taxes: -0.1 }); } },
    war: { ask: "End the war.", label: "End war", say: "I'm ending the war! Our troops are coming home!", keep: "We're going to finish this war.", run: function () { const r = pz(function () { return CBZ.warroom.peace(); }); return !!(r && r.ok); } },
    // (somebody you have invited: city/statevisit.js. Once he is in the house it is too late)
    visit: { ask: "Send him home.", label: "Send him home", say: "Dinner's canceled. He's going home tonight.", keep: "He's my guest, and he's staying for dinner.", run: function () { const V = CBZ.stateVisit; return !!(V && V.sendHome && V.sendHome()); } },
    wall: { ask: "Stop building that wall.", label: "Stop the wall", say: "I'm stopping construction today.", keep: "We're building the wall.", run: function () { return policyBack({ nation: -0.25 }); } },
  };
  const SORRY = { sorry: true, ask: "Admit it. Admit you did it.", label: "Apologize", say: "Yes, I did it. It was wrong, and I'm sorry. There's going to be an investigation, and I'm going to cooperate with it.", keep: "I did what I had to do." };
  // the movement a reason belongs to ("cause:com", "owed:mon"), and the answer to it: the first thing they are still waiting for (causes.js)
  function causeOf(R) { const m = R && /^(?:cause|owed|coup):(\w+)$/.exec(R.key || ""); return m && CBZ.causes ? m[1] : null; }
  function undoOf(R) {
    if (!R) return SORRY;
    const id = causeOf(R), W = id ? CBZ.causes.wantsOf(id)[0] : null;
    if (id) return W ? { cause: id, ask: W.plea, label: W.label, say: W.say, keep: W.no, run: function () { return CBZ.causes.grant(id, W.id).ok; } } : { cause: id, ask: "Say it out loud, so everybody can hear it.", label: "Thank", say: "I heard you, and I meant what I said. Thank you for coming.", keep: "I've said everything I'm going to say about it.", run: function () { return true; } };
    if (R.key === "crisis" || !R.key) {
      const C = crisis(), a = C && C.gateBeats && C.gateBeats[0] && C.gateBeats[0].a;
      return a ? { crisis: true, ask: a.label + ".", label: a.label, say: a.say, keep: C.gateBeats[0].b.say, run: function () { return true; } } : SORRY;
    }
    if (UNDO[R.key]) return UNDO[R.key];
    const m = /^(arrest|detain):(.+)$/.exec(R.key) || (/^order:/.test(R.key) ? /^the (arrest) of (.+)$/.exec(R.what || "") : null);
    if (m && m[2] !== "many") {
      const last = surname(m[2]);
      return { ask: "Let " + last + " go.", label: "Let " + last + " go", say: last + " is getting out today.", keep: last + " is going to see a judge like anybody else.",
        run: function () { const L = pz(function () { return CBZ.politics.held(); }) || [], H = L.filter(function (h) { return h && h.name && m[2].indexOf(h.name) >= 0; })[0]; const r = H ? pz(function () { return CBZ.politics.pardon(H.name); }) : null; return !!(r && r.ok); } };
    }
    return SORRY;
  }
  /* HE GIVES THEM WHAT THEY CAME FOR (or says it was wrong). The order goes,
     the reason goes with it, the people at the gate hear it now and most of
     them start for home; the ones he let down by it are somebody else's anger
     (city/politics.js prices the order). `told`: the caller has said it. */
  function giveIn(told) {
    const R = PROT.why || whyNow(), U = undoOf(R);
    const ok = U.run ? U.run() !== false : true;
    const out = { ok: ok, line: "", what: R ? R.what : null };
    if (!ok) { out.line = "You can't even do that?"; return out; }
    if (U.crisis) { const C = crisis(); CRIS.id = C.id; CRIS.how = "given"; whyNot("crisis"); if (!told) { const a = C.gateBeats[0].a; if (a.shock) shock(a.shock); if (a.scandal) scandalUp(a.scandal); if (a.news) news(a.news); } }
    else if (U.cause) whyNot(R.key);                                       // (the order has made its own news)
    else if (U.sorry) { for (let i = 0; i < WHY.length; i++) if (R && WHY[i].key === R.key) WHY[i].w *= 0.4; scandalUp(3); shock(0.6); news("The President apologizes for " + (R ? R.what : "what happened") + "."); }
    else { whyNot(R.key); shock(0.8); news("The President gives in to protesters over " + R.what + "."); }
    out.line = U.sorry ? "At least you admitted it." : "Really? Okay! That's all we wanted. I'll go tell everyone.";
    PROT.heard = true; PROT.eased = U.sorry ? 0.35 : 0.7; answered(0);
    if (PROT.mob && CBZ.mob) {
      try { CBZ.mob.provoke(PROT.mob, U.sorry ? -0.18 : -0.32, 0); } catch (e) {}
      try { CBZ.mob.temper(PROT.mob, { top: boils() }); CBZ.mob.react("cheer", PROT.mob); } catch (e) {}
      if (boils() < 0.56) PROT.until = Math.min(PROT.until, now() + sec(75));
    }
    return out;
  }

  // HOW ANGRY A CROWD GETS if nobody does anything (city/mob.js temper.top):
  // how angry the country is, and how heavy what brought them is. A country at
  // ease that has one thing to say shouts; one that hates him, with blood on
  // the road, comes over the racks.
  // (People who have been given what they came for do not stand there for the
  // rest of it: PROT.eased is how much of the country's anger they let go of
  // tonight. Something new he does to them, and they have it all back.)
  /* A COUNTRY THAT HATES HIM DOES NOT COME OVER THE RACKS IN THE FIRST TWO MINUTES. What they brought with them beyond a sour
     mood comes out as they are kept waiting (heavy), and goes in again when somebody has come out to them. At 40 the gate was
     gone before he had crossed his own lawn, and nothing he did at the fifth minute changed the sixth. */
  function felt() { const a = clamp(anger(), 0, 1.1); return a <= 0.4 ? a : 0.4 + (a - 0.4) * heavy(); }
  function boils() { const R = whyNow(); return clamp(0.26 + felt() * 0.5 * (1 - (PROT.eased || 0)) + (R ? R.w * 0.3 : 0) + heavy() * heavy() * UNHEARD * (1 - (PROT.eased || 0)), 0.26, 1); }
  function boilsAt() { return 0.0016 + clamp(anger(), 0, 1) * 0.0016; }      // a second
  /* A CROWD NOBODY ANSWERS GETS HEAVIER. At the approval a term opens with they shouted for eight minutes and went home, every
     time, whatever he did or did not do: the racks, the storm, his own people coming up the avenue, all of it stood there for
     a President who had already ruined himself. What makes people at a gate angry is that nobody comes out. PROT.mute counts
     the seconds in which nobody said a word to them: more of them come, they get louder, they do not look at the time, the
     country sees it (a little approval every minute). About nine minutes to the racks for a man at 55, and the gate five
     minutes after that if he goes on looking out of the window. Anything said to them starts it again from nothing: he
     himself at the microphone, the one who speaks for them sat down with, the Vice President sent out, what they came for
     signed or refused. Men and gas are not an answer: they hold a gate, and cost what they cost. */
  const MUTE_FROM = 80, MUTE_FULL = 740, UNHEARD = 0.36, SWELL = [[0.1, 1.3], [0.3, 1.65], [0.55, 2], [0.8, 2.2]];      // (it goes with the square: slowly, and then not)
  function heavy() { return clamp(((PROT.mute || 0) - MUTE_FROM) / (MUTE_FULL - MUTE_FROM), 0, 1); }
  function answered(k) { PROT.mute = (PROT.mute || 0) * (k || 0); PROT.promised = null; if (!k) PROT.bled = 0; }

  // THE STREET'S ANGER IS THE COUNTRY'S (city/politics.js): the groups'
  // loyalty after every act and order, and the movement the angriest of
  // them has organised. Only a bombing on your watch is felt here first.
  function anger() {
    const T = now();
    let a = 0;
    const Pol = CBZ.politics;
    if (Pol && Pol.streetAnger && Pol.owns && Pol.owns(seatId())) { try { a = Pol.streetAnger(); } catch (e) { a = 0; } }
    else a = Math.max(0, (35 - approval()) / 35);
    if (ATTACK.t != null && T - ATTACK.t < pace(1.0)) a += 0.2;
    return clamp(a, 0, 1.5);
  }
  function curfewLive() {
    const G = CBZ.gov;
    if (!G || !G.curfewUntil) return false;
    try { return (G.curfewUntil() || 0) > (CBZ.worldDay ? CBZ.worldDay() : 0); } catch (e) { return false; }
  }
  function deployments() {
    const out = { surge: null, martial: null };
    const G = CBZ.gov;
    if (!G || !G.deployments) return out;
    try {
      const L = G.deployments() || [];
      for (let i = 0; i < L.length; i++) if (L[i] && (L[i].kind === "surge" || L[i].kind === "martial")) out[L[i].kind] = L[i];
    } catch (e) {}
    return out;
  }

  // ============================================================
  //  §6  APPEARANCES — the diary, executed for real
  // ============================================================
  function stateOf(it) { return APP.state[it.id] || (APP.state[it.id] = { phase: "pending", reminded: false }); }
  function cabinetChief() {
    const p = Pres();
    if (p && p.cabinet) { try { const c = p.cabinet(); if (c && c.chief) return { name: c.chief.display || c.chief.name, role: c.chief.role || "Chief of Staff" }; } catch (e) {} }
    return { name: "Chief of Staff", role: "Chief of Staff" };
  }
  // A yes marks the next place the President needs to reach on foot.
  // Boarding and starting the event still belong to the diary and the car.
  function markAppearance(it) {
    const s = stateOf(it), map = CBZ.fullMap;
    if (!playerPres() || !map?.setWaypoint || map.picking?.() || map.launcherContext?.() ||
        !["pending", "prep", "live"].includes(s.phase) || CBZ.motorcade?.active?.()) return;
    const home = site(), place = it.place;
    let point, name;
    if (it.kind === "speech" && place.stage === "balcony") {
      point = B.inside || place;
      name = "Balcony door upstairs";
    } else if (it.kind === "speech") {
      point = place;
      name = "Rally at " + place.name;
    } else {
      point = CBZ.motorcade?.car?.()?.pos || (home && { x: home.cx, z: home.cz - 4.5 });
      name = "Motorcade to " + place.name;
    }
    if (point) s.pin = map.setWaypoint(point.x, point.z, name, { exact: true });
  }
  function clearAppearancePin(s) {
    const map = CBZ.fullMap;
    if (s.pin && map?.waypoint?.() === s.pin) map.clearWaypoint();
    s.pin = null;
  }
  function remind(it) {
    const O = CBZ.presidentOffice;
    if (!O || typeof O.offer !== "function") return;
    const pl = it.place.name || "the city";
    const balcony = it.kind === "speech" && it.place.stage === "balcony";
    // The speech bubble may be gone by the time the player answers.
    // Both actions must make sense on their own, including on a narrow phone.
    const action = balcony ? "Give balcony speech" : it.kind === "speech" ? "Speak at " + pl :
      it.kind === "visit" ? "Visit " + pl : "Ride to " + pl;
    const cancel = balcony ? "Cancel speech" : it.kind === "speech" ? "Cancel rally" :
      it.kind === "visit" ? "Cancel visit" : "Cancel trip";
    const line = balcony ? "Sir, everybody's out on the lawn. Your speech is upstairs on the balcony." :
      it.kind === "speech" ? "Sir, they're ready for your speech at " + pl + "." :
      "Sir, the motorcade's ready to leave for " + pl + ".";
    try {
      O.offer({
        id: "pub:" + it.id, via: "aide", urgent: true, topic: "schedule", who: cabinetChief(), expires: 40,
        line: line,
        yes: { label: action, run: function () { markAppearance(it); },
          reply: balcony ? "The balcony door's upstairs, sir." : it.kind === "speech" ? "They're waiting for you at " + pl + "." : "Your car's out front, sir." },
        no: { label: cancel, reply: "I'll tell them.", run: function () { cancelItem(it, "cancelled"); } },
      });
    } catch (e) {}
  }
  function cancelItem(it, why) {
    const s = stateOf(it);
    if (s.phase === "done" || s.phase === "cancelled" || s.phase === "skipped") return;
    clearAppearancePin(s);
    const wasLive = s.phase === "live";
    s.phase = "cancelled";
    if (RALLY && RALLY.stage === s.stage) dropRally();
    if (wasLive && APP.live && APP.live.item.id === it.id) endLive("cancel");
    else if (CROWD.stage && CROWD.stage.itemId === it.id) { crowdRelease(true); }
    emit("appearance", { kind: it.kind, phase: "cancel", place: it.place, reason: why || "cancelled" });
    if (why === "cancelled" && playerPres()) {
      shock(-0.6);
      news(it.kind === "speech" ? "The President cancels an appearance at " + it.place.name + "." : "The President cancels a trip to " + it.place.name + ".");
    }
  }
  function cancelRest(why) {
    const list = schedule();
    for (let i = 0; i < list.length; i++) {
      const it = findItem(list[i].id);
      if (!it) continue;
      const s = stateOf(it);
      if (s.phase === "pending" || s.phase === "prep" || s.phase === "live") cancelItem(it, why);
    }
  }
  function findItem(id) {
    for (let i = 0; i < APP.extra.length; i++) if (APP.extra[i].id === id) return APP.extra[i];
    const D = +String(id).split(":")[1];
    if (!isFinite(D)) return null;
    const L = baseSchedule(D);
    for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
    return null;
  }

  // the live appearance record
  // APP.live = { item, who:"player"|"npc", ped, stage, waitUntil, sp (speech), phase, mc }
  function startLive(it, force) {
    const c = current();
    if (c.kind === "vacant") { stateOf(it).phase = "cancelled"; return false; }
    const s = stateOf(it);
    s.phase = "live";
    const L = APP.live = { item: it, who: c.kind, ped: c.kind === "npc" ? c.ped : null, stage: null, sp: null, t: 0, phase: "on", mc: null, waitUntil: now() + sec(35) };
    emit("appearance", { kind: it.kind, phase: "start", place: it.place });
    if (it.kind === "speech") {
      const pre = CROWD.stage && CROWD.stage.itemId === it.id ? CROWD.stage : null;
      L.stage = pre || stageOf(it.place);
      if (L.stage) {
        L.stage.itemId = it.id;
        if (L.stage.kind === "rally") { s.stage = L.stage; buildRally(L.stage); if (RALLY) RALLY.job.off(); }
        crowdGather(L.stage, force);
      }
      L.sp = { beats: null, i: 0, phase: c.kind === "npc" ? "npc" : "wait", t: 0, delta: 0, started: false, emitted: false, react: 0 };
      if (c.kind === "npc") npcToStage(L, true);
    } else {
      runMotorcade(L);
    }
    return true;
  }
  function npcToStage(L, force) {
    const ped = L.ped;
    if (!ped || ped.dead || !L.stage) return;
    if (L.stage.kind === "balcony") {
      npcTo(ped, B.stand.x, B.deckY, B.stand.z, 0);
      L.npcPlaced = true;
      return;
    }
    // a rally: he goes by car when there is a motorcade, else he is simply there
    const M = CBZ.motorcade;
    if (!force && M && typeof M.run === "function" && !L.mc) {
      try {
        L.mc = M.run({ principal: ped, from: { x: ped.pos.x, z: ped.pos.z }, to: { x: L.item.place.road ? L.item.place.road.x : L.stage.x, z: L.item.place.road ? L.item.place.road.z : L.stage.z }, route: L.item.route,
          onArrive: function () { if (APP.live === L) { npcTo(ped, L.stage.x, L.stage.y, L.stage.z, L.stage.face); L.npcPlaced = true; } } }) || null;             // (null: no car on the court just now, it is coming: asked again)
        return;
      } catch (e) { L.mc = null; }
    }
    npcTo(ped, L.stage.x, L.stage.y, L.stage.z, L.stage.face);
    L.npcPlaced = true;
  }
  function runMotorcade(L) {
    const it = L.item, M = CBZ.motorcade;
    const to = { x: it.place.x, z: it.place.z };
    const home = homePoint();
    if (L.who === "npc") {
      const ped = L.ped;
      if (!ped || ped.dead || !M || typeof M.run !== "function") return;      // it happens on paper; nobody to see
      try {
        L.mc = M.run({ principal: ped, from: { x: ped.pos.x, z: ped.pos.z }, to: to, route: it.route,
          onArrive: function () {
            if (APP.live !== L) return;
            L.arrivedT = now();
            if (it.kind === "motorcade") goHome(L);
          } }) || true;
      } catch (e) { L.mc = null; }
    } else {
      L.phase = "board";                             // waits for him to come to the court
    }
    L.home = home;
  }
  function goHome(L) {
    const M = CBZ.motorcade, ped = L.ped;
    if (L.returning) return;
    L.returning = true;
    if (L.who === "npc" && ped && !ped.dead && M && typeof M.run === "function" && L.home) {
      try {
        M.run({ principal: ped, from: { x: ped.pos.x, z: ped.pos.z }, to: L.home,
          onArrive: function () { npcHome(); } });
      } catch (e) {}
    }
  }
  function playerNearCourt() {
    const s = site(), P = playerPos();
    if (!s || !P) return false;
    const Pl = CBZ.player;
    if (Pl && Pl.driving) return distXZ(P, s.cx, s.cz + 18) < 90;
    return distXZ(P, s.cx, s.cz + 18) < 45 || distXZ(P, s.seatPoint ? s.seatPoint.x : s.cx, s.seatPoint ? s.seatPoint.z : s.cz) < 14;
  }
  function skip(L, why) {
    const it = L.item;
    stateOf(it).phase = "skipped";
    if (L.who === "player") {
      shock(-1.5);
      news(it.kind === "speech"
        ? "A crowd waits outside " + (it.place.stage === "balcony" ? "the White House" : it.place.name) + ". The President never shows up."
        : "The President doesn't show up at " + it.place.name + ".");
    }
    endLive("cancel", why || "no-show");
  }
  function endLive(phase, why) {
    const L = APP.live;
    if (!L) return;
    APP.live = null;
    const it = L.item;
    const s = stateOf(it);
    clearAppearancePin(s);
    if (s.phase === "live") s.phase = "done";
    if (L.sp && L.sp.awaiting && CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
    if (it.kind === "speech") {
      if (L.sp && !L.sp.emitted && (L.sp.started || L.who === "npc")) emitSpeech(L);
      if (phase === "panic") { /* the crowd is already running */ }
      else crowdRelease(true);
      if (RALLY && RALLY.stage === L.stage) dropRally();
      if (L.who === "npc" && L.npcPlaced) npcHome();
    } else if (L.who === "npc" && !L.returning && phase !== "panic") {
      goHome(L);
    }
    emit("appearance", { kind: it.kind, phase: phase === "end" ? "end" : "cancel", place: it.place, reason: why || null });
  }
  function emitSpeech(L) {
    L.sp.emitted = true;
    emit("speech", { crowd: CROWD.supporters + CROWD.protesters || CROWD.want, supporters: CROWD.supporters, protesters: CROWD.protesters, approvalDelta: +L.sp.delta.toFixed(2), by: L.who });
  }

  // ---- THE SPEECH ------------------------------------------------------
  // Each beat: a line he delivers, two stances that fit THIS moment, and a
  // fit score per stance read off the real state. Stances are words unless a
  // real order exists that does exactly what the words say.
  function buildBeats() {
    const S = status();
    const T = now();
    const a = approval();
    const dep = deployments();
    const recentAttack = (ATTACK.t != null && T - ATTACK.t < pace(1.5)) || !!(S.threat && S.threat.armed);
    const threat = S.threat && S.threat.members > 0;
    const broke = S.seat && (S.treasury || 0) < 20000;
    const taxed = ORD.taxup != null && T - ORD.taxup < pace(2);
    const beats = [];
    const C = crisis();
    if (C && Array.isArray(C.balconyBeats)) {
      for (let i = 0; i < C.balconyBeats.length; i++) beats.push(C.balconyBeats[i]);
    }
    if (recentAttack) beats.unshift({
      line: "We were attacked. They attacked this city, your streets, and your kids.",
      a: { label: "Promise justice", say: "We're going to find every single person who did this!", fit: threat ? 2.4 : 1.4 },
      b: { label: "Urge calm", say: "Take time to grieve. Then go back to your lives, because that's how we beat them.", fit: a >= 45 ? 1.4 : 0.4 },
    });
    if (curfewLive()) beats.push({
      line: "I know the curfew's been hard on you and your families.",
      a: { label: "Keep curfew", say: "It has to stay until the streets are safe.", fit: (recentAttack || threat) ? 0.6 : -2.0 },
      b: { label: "Lift curfew", say: "I'm going to lift it. You have my word.", fit: 1.8, pro: true },
    });
    if (dep.martial) beats.push({
      line: "I know there are soldiers on your streets tonight. I sent them.",
      a: { label: "Keep troops", say: "They're staying until the job's done.", fit: recentAttack ? 1.0 : -1.8 },
      b: { label: "Recall troops", say: "They're going home soon. I promise.", fit: 1.6, pro: true },
    });
    if (broke || taxed) beats.push({
      line: "A lot of you have asked me where the money's going.",
      a: { label: "Promise jobs", say: "It's going to jobs. Your jobs, starting this month!", fit: broke ? -0.6 : 1.8 },
      b: { label: "Cut spending", say: "We're going to cut spending, starting with my own office.", fit: broke ? 1.4 : 0.2 },
    });
    if ((S.emergency || 0) >= 40) beats.push({
      line: "Some people say I've taken too much power.",
      a: { label: "Keep emergency", say: "This is an emergency, and I'm going to do whatever it takes.", fit: recentAttack ? 0.5 : -1.8 },
      b: { label: "Promise elections", say: "We're going to have an election, and I'll respect the result.", fit: 1.6, pro: true },
    });
    // the openers and the close always exist, so there are always three beats
    const open = {
      line: "Good evening, everybody! Thank you for coming out today.",
      a: { label: "Promise safety", say: "Nobody in this country should be afraid to walk home at night.", fit: threat || recentAttack ? 1.8 : 0.6 },
      b: { label: "Promise jobs", say: "Everybody who wants a job is going to get one!", fit: broke ? 0.2 : 1.6 },
    };
    const close = {
      line: "Before I go, there's one more thing I want to say.",
      a: { label: "Earn trust", say: "Trust me, and I promise I won't let you down.", fit: a >= 40 ? 1.2 : 0.3 },
      b: { label: "Attack rivals", say: "The people running against me want this country to fail!", fit: a >= 55 ? 1.5 : -1.6 },
    };
    const filler = {
      line: "People ask me what I'm trying to do as President.",
      a: { label: "Blame cell", say: "I'm going after the terrorists who want to hurt you!", fit: threat ? 1.6 : -0.4 },
      b: { label: "Look ahead", say: "I'm trying to make things better for your kids.", fit: 0.9 },
    };
    const first = beats.length ? beats.shift() : open;
    const second = beats.length ? beats.shift() : (first === open ? filler : open);
    return [first, second, close];
  }
  function beginPlayerSpeech(L) {
    if (!L || !L.sp || L.sp.started) return;
    L.sp.started = true;
    L.sp.beats = buildBeats();
    L.sp.i = 0;
    L.sp.phase = "beat";
    runBeat(L);
  }
  function runBeat(L) {
    const sp = L.sp, ui = CBZ.campaignUI;
    const b = sp.beats[sp.i];
    if (!b) { finishSpeech(L); return; }
    const c = current();
    const name = c.name || "The President";
    if (!ui || !ui.say) {
      // no dialogue surface: speak the stronger stance
      applyStance(L, b.a.fit >= b.b.fit ? b.a : b.b);
      return;
    }
    let pr = null;
    sp.awaiting = true;
    // HE SAYS IT TO THE CROWD: over his own head at the podium (a speech is
    // spoken aloud, not inner monologue), then the two stances as replies.
    if (CBZ.speech && CBZ.player) CBZ.speech.lines([{ by: CBZ.player, line: b.line, aloud: true }]);
    // the two stances ride on the lectern you stand at: E the first, hold E the second
    const at = L.stage ? { x: L.stage.x, y: (L.stage.y || 0) + 1.1, z: L.stage.z } : (CBZ.player && CBZ.player.pos ? { x: CBZ.player.pos.x, y: CBZ.player.pos.y + 1.1, z: CBZ.player.pos.z } : null);
    try { pr = ui.say(name, "", [{ id: "a", label: b.a.label }, { id: "b", label: b.b.label }], at ? { at: at } : null); } catch (e) { pr = null; }
    if (!pr || !pr.then) { sp.awaiting = false; applyStance(L, b.a); return; }
    const myI = sp.i;
    pr.then(function (choice) {
      if (APP.live !== L || L.sp !== sp || sp.i !== myI) return;
      sp.awaiting = false;
      if (choice !== "a" && choice !== "b") { cutShort(L); return; }
      applyStance(L, b[choice]);
    });
  }
  function applyStance(L, st) {
    const sp = L.sp;
    // the crowd does not hear a speech in a vacuum: a hostile crowd makes a
    // good line land softer and a bad one land harder
    const share = CROWD.protesters / Math.max(1, CROWD.protesters + CROWD.supporters);
    let d = st.fit >= 0 ? st.fit * (1 - share * 0.5) : st.fit * (1 + share * 0.5);
    d = clamp(d, -3, 3);
    if (sp.delta + d > 6) d = 6 - sp.delta;
    if (sp.delta + d < -6) d = -6 - sp.delta;
    sp.delta += d;
    shock(d);
    if (CBZ.speech && CBZ.player) CBZ.speech.lines([{ by: CBZ.player, line: st.say, aloud: true }]);
    react(d >= 0 ? "cheer" : "boo", !!st.pro);
    sp.phase = "react"; sp.t = 3.0;
  }
  function cutShort(L) {
    if (L.sp) { L.sp.phase = "done"; shock(-0.5); L.sp.delta -= 0.5; }
    news("The President walks out in the middle of his own speech.");
    finishSpeech(L, true);
  }
  function finishSpeech(L, short) {
    const sp = L.sp;
    if (!sp) return;
    sp.phase = "done";
    if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
    if (!short) react(sp.delta >= 0 ? "cheer" : "boo");
    emitSpeech(L);
    if (!short && L.who === "player") {
      const where = L.stage && L.stage.kind === "balcony" ? "from the White House balcony" : "at " + L.item.place.name;
      news(sp.delta >= 2 ? "The President speaks " + where + " and gets a warm welcome." : sp.delta <= -2 ? "The President gets booed " + where + "." : "The President speaks " + where + ".");
    }
    // the crowd stays a moment, then goes
    L.endAt = now() + sec(9);
  }
  // THE NPC PRESIDENT speaks by himself: three lines over the appearance
  const NPC_LINES = [
    ["Hello everybody! Thank you for coming.", "Thank you! Thank you all for coming out today."],
    ["I'm going to keep this country safe.", "We've got a lot of work to do, and we're going to do it together.", "Nobody's above the law in this country.", "Groceries cost less than they did last year. Remember that!"],
    ["God bless you, and God bless America!", "Get home safe, everybody. Thank you!"],
  ];
  function tickNpcSpeech(L, dt) {
    const sp = L.sp;
    if (!L.npcPlaced || sp.i >= 3) return;
    sp.t -= dt;
    if (sp.t > 0) return;
    const ped = L.ped;
    const lines = NPC_LINES[sp.i];
    say(ped, lines[Math.floor(Math.random() * lines.length)], "#ffe6a8", 3.4);
    const a = approval();
    const good = Math.random() < clamp(a / 100 + 0.15, 0.2, 0.9);
    setTimeout(function () { if (APP.live === L) react(good ? "cheer" : "boo"); }, 1400);
    sp.i++;
    sp.t = Math.max(8, ((L.item.t1 - L.item.t0) * CBZ.dayCycleSeconds() - 12) / 3);
  }

  // ---- the per-tick run of the diary -------------------------------------
  function tickDiary(dt) {
    const T = now();
    const D = Math.floor(T);
    const list = baseSchedule(D).concat(APP.extra);
    const c = current();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const s = stateOf(it);
      if (s.phase === "cancelled" || s.phase === "done" || s.phase === "skipped" || s.phase === "missed") continue;
      if ((s.phase === "pending" || s.phase === "prep") && isCancelled(it)) { cancelItem(it, lockdown().active ? "lockdown" : "vacant"); continue; }
      if (s.phase === "live") continue;
      if (T >= it.t1) {
        clearAppearancePin(s);
        s.phase = "missed"; if (RALLY && RALLY.stage === s.stage) dropRally();
        if (CROWD.stage && CROWD.stage.itemId === it.id) { crowdRelease(true); }
        continue;
      }
      // the Chief of Staff comes to find you
      if (c.kind === "player" && !s.reminded && T >= it.t0 - sec(22)) { s.reminded = true; remind(it); }
      // his stage in the street stands some minutes before that
      if (s.phase === "pending" && it.kind === "speech" && !s.stage && !RALLY && T >= it.t0 - sec(240)) { s.stage = stageOf(it.place); if (s.stage && s.stage.kind === "rally") buildRally(s.stage); }
      // the crowd starts arriving ~25 s early for a speech near the player
      if (s.phase === "pending" && T >= it.t0 - sec(25) && !APP.live) {
        s.phase = "prep";
        if (it.kind === "speech") {
          const st = s.stage && s.stage.kind === "rally" ? s.stage : stageOf(it.place);
          if (st) { s.stage = st; st.itemId = it.id; if (st.kind === "rally") buildRally(st); crowdGather(st, false); }
        }
      }
      // an NPC President steps out before the crowd is fully in
      if (s.phase === "prep" && it.kind === "speech" && it.place.stage === "balcony" && c.kind === "npc" && c.ped && !s.npcOut && T >= it.t0 - sec(12)) {
        const P = playerPos();
        const watching = distXZ(P, B.stand.x, B.stand.z) < 25 || (c.ped.pos && distXZ(P, c.ped.pos.x, c.ped.pos.z) < 25);
        if (!watching || T >= it.t0 - sec(2)) { if (B.group) { npcTo(c.ped, B.stand.x, B.deckY, B.stand.z, 0); s.npcOut = true; } }
      }
      if (T >= it.t0 && !APP.live) {
        startLive(it, false);
        if (APP.live && s.npcOut) APP.live.npcPlaced = true;
      }
    }
  }
  function tickLive(dt) {
    const L = APP.live;
    if (!L) return;
    const T = now(), it = L.item;
    L.t += dt;
    const c = current();
    // the President changed under us (death, succession): that ends it
    if ((L.who === "player" && c.kind !== "player") || (L.who === "npc" && (c.kind !== "npc" || (L.ped && L.ped.dead)))) { endLive("cancel", "president"); return; }
    if (it.kind === "speech") {
      const sp = L.sp;
      if (L.who === "npc") {
        if (!L.ped && c.ped) L.ped = c.ped;
        if (!L.npcPlaced && L.ped && !L.mc) npcToStage(L, false);
        tickNpcSpeech(L, dt);
      } else if (sp.phase === "wait") {
        if (T >= L.waitUntil) { skip(L, "no-show"); return; }
      } else if (sp.phase === "react") {
        sp.t -= dt;
        if (sp.t <= 0) {
          if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
          sp.i++;
          if (sp.i >= sp.beats.length) finishSpeech(L);
          else { sp.phase = "beat"; runBeat(L); }
        }
      } else if (sp.phase === "beat" && sp.awaiting) {
        // walking away from the lectern ends it
        const P = playerPos(), st = L.stage;
        if (st && distXZ(P, st.x, st.z) > 3.2) { if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} } }
      }
      if (L.endAt && T >= L.endAt) { endLive("end"); return; }
      if (T >= it.t1) {
        if (L.who === "player" && !sp.started) { skip(L, "no-show"); return; }
        if (L.who === "npc" || sp.phase === "done" || T >= it.t1 + sec(30)) endLive("end");
      }
      return;
    }
    // motorcade / visit
    if (L.who === "player" && L.phase === "board") {
      const M = CBZ.motorcade;
      // a ride the President already took (he picked a place himself) is his:
      // the appointment never re-routes it. It waits for the column to be free
      // and, if he is still away when the window closes, it is a no-show.
      // (This used to call run() over the top of his ride: motorcade.run
      // replaces a boarding player run, so the car he sat in for a 700 m hop
      // to the Capitol silently re-planned a 13 km trip to the appointment.)
      const busy = M && typeof M.active === "function" ? M.active() : null;
      if (busy) { if (T >= L.waitUntil) { skip(L, "no-show"); return; } }
      else if (playerNearCourt()) {
        L.phase = "on";
        if (M && typeof M.run === "function") {
          try {
            L.mc = M.run({ principal: "player", from: { x: playerPos().x, z: playerPos().z }, to: { x: it.place.x, z: it.place.z }, route: it.route,
              onArrive: function () { if (APP.live === L) L.arrivedT = now(); } }) || true;
          } catch (e) { L.mc = null; }
        }
      } else if (T >= L.waitUntil) { skip(L, "no-show"); return; }
    }
    if (it.kind === "visit" && L.arrivedT != null && !L.returning && T - L.arrivedT > sec(20)) {
      if (L.who === "npc") goHome(L);
      else L.returning = true;
    }
    if (T >= it.t1) endLive("end");
  }

  // ---- the door zones ------------------------------------------------------
  function wireZones() {
    if (B.zonesWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    B.zonesWired = true;
    const I = CBZ.interactions;
    I.registerZone({
      id: "prespub-balcony-out", kind: "presbalcony", radius: 2.2, prio: 16, thumb: true,
      find: function (px, pz) {
        if (!inCity() || !B.group) return null;
        const P = playerPos();
        if (!P || Math.abs(P.y - B.floorY) > 1.1) return null;
        const q = B.inside; if (notHis()) return null;
        return Math.hypot(q.x - px, q.z - pz) < 2.2 ? { x: q.x, y: q.y, z: q.z, kind: "presbalcony" } : null;
      },
      options: [{ id: "prespub-step-out", slot: "e", label: "Step out",
        onSelect: function () { movePlayer(B.cx + 2.4, B.deckY + 0.02, B.facadeZ + 1.6, 0); } }],
    });
    I.registerZone({
      id: "prespub-balcony-in", kind: "presbalcony", radius: 1.8, prio: 16, thumb: true,
      find: function (px, pz) {
        if (!inCity() || !B.group) return null;
        const P = playerPos();
        if (!P || !onBalcony(P)) return null;
        const q = B.door;
        return Math.hypot(q.x - px, q.z - pz) < 1.8 && !(APP.live && APP.live.sp && APP.live.sp.awaiting) ? { x: q.x, y: q.y, z: q.z, kind: "presbalcony" } : null;
      },
      options: [{ id: "prespub-go-in", slot: "e", label: "Go in",
        onSelect: function () { const q = B.inside; movePlayer(q.x, q.y + 0.02, q.z, Math.PI); } }],
    });
    I.registerZone({
      id: "prespub-lectern", kind: "preslectern", radius: 1.4, prio: 18, thumb: true,
      find: function (px, pz) {
        const L = APP.live;
        if (!inCity() || !L || L.who !== "player" || !playerPres() || !L.sp || L.sp.started || !L.stage) return null;
        const P = playerPos();
        if (!P || Math.abs(P.y - L.stage.y) > 1.0) return null;
        return Math.hypot(L.stage.x - px, L.stage.z - pz) < 1.4 ? { x: L.stage.x, y: L.stage.y, z: L.stage.z, kind: "preslectern" } : null;
      },
      options: [{ id: "prespub-speak", slot: "e", label: "Speak",
        onSelect: function () {
          const L = APP.live; if (!L) return;
          const P = CBZ.player;
          if (P && P.pos && L.stage) { P.pos.x = L.stage.x; P.pos.z = L.stage.z; if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = L.stage.face; }
          beginPlayerSpeech(L);
        } }],
    });
    // FRONT-GATE PA MICROPHONE: walk straight up behind the bollards and
    // confront the 12,000-person mob face-to-face on the live controversy
    I.registerZone({
      id: "prespub-gate-mic", kind: "presgatemicrophone", radius: 2.2, prio: 22, thumb: true,
      find: function (px, pz) {
        if (!inCity() || !PROT.active || !PROT.micAt || !playerPres() || PROT.speech) return null;
        const P = playerPos();
        if (!P || Math.abs((P.y || 0) - (PROT.micAt.y || 0)) > 1.6) return null;
        return Math.hypot(PROT.micAt.x - px, PROT.micAt.z - pz) < 2.2 ? { x: PROT.micAt.x, y: PROT.micAt.y, z: PROT.micAt.z, kind: "presgatemicrophone" } : null;
      },
      options: [{ id: "prespub-gate-speak", slot: "e", label: "Speak",
        onSelect: function () { beginGateSpeech(); } }],
    });
  }

  // ============================================================
  //  §7b  FRONT-GATE CONFRONTATION: PA MIC + RIOT CAPTAIN + ROADBLOCK
  // ============================================================
  // the microphone stands there already (GEAR); two marked cars close the avenue to both sides, well clear of the crowd
  function buildGateCommand(pen) {
    dropGateCommand();
    const o = pen.out, t = pen.along, face = Math.atan2(o.x, o.z), m = gearAt(pen, PA[0].u, PA[0].v, face), T = now();
    PROT.micAt = { x: m.x, y: floorY(m.x, m.z), z: m.z, face: face };
    PROT.cars = [-1, 1].map(function (s) {
      const x = pen.at.x + t.x * 42 * s + o.x * 6, z = pen.at.z + t.z * 42 * s + o.z * 6;
      return CBZ.unseen({ x: x, z: z, r: 3, h: 1.6 }, function () { const c = now() - T < sec(90) && makeCruiser(x, z, face + 0.55 * s); if (c) PROT.cruisers.push(c); });      // (later the crowd stands there)
    });
  }
  function dropGateCommand(nowFlag) {
    PROT.micAt = null;
    if (PROT.captain) { dropBody(PROT.captain, nowFlag); PROT.captain = null; }
    for (const J of PROT.cars) J.off();
    for (const c of PROT.cruisers) dropCar(c, nowFlag);
    PROT.cars.length = PROT.cruisers.length = 0;
    PROT.lineAdv = false; PROT.lineFiring = false; PROT.speech = null;
  }
  function hasLiveLine() {
    if (!PROT.mob || !PROT.mobLine || !CBZ.mob || !CBZ.mob.lineOf) return false;
    const lo = CBZ.mob.lineOf(PROT.mob);
    return !!(lo && !lo.broken);
  }
  /* WHERE OFFICERS COME UP FROM: along the fence, on the strip the racks keep
     clear, from as far off as you cannot see. They used to be sent in by the
     road the crowd stands on and had to wade through it: half of them never
     reached their place in the line. */
  function flankFor(side) {             // (side: 1 or -1, the end he belongs to)
    const gp = gatePoint(), pen = PROT.pen || penPlan(); if (!gp || !pen) return null;
    const o = pen.out, t = pen.along;
    for (let r = 70; r <= 190; r += 12) for (const sg of side ? [side] : [1, -1]) {
      const x = gp.x + t.x * r * sg + o.x * 3.4, z = gp.z + t.z * r * sg + o.z * 3.4;
      if (CBZ.cityVehicleBlockedAt && CBZ.cityVehicleBlockedAt(x, z, 0.8)) continue;
      if (spawnSafe(x, z, false)) return { x: x, z: z };
    }
    return null;
  }
  // a line sent out to a crowd that has already won some of the strip forms up on what is left of it
  function lineAt(x, z, o) { const d = PROT.mob && CBZ.mob.give ? CBZ.mob.give(PROT.mob) : 0; return { x: x - o.x * d, z: z - o.z * d }; }
  function ensureShieldLine(n) {
    if (!PROT.active || PROT.breached || !PROT.mob || !CBZ.mob || !CBZ.mob.line) return null;
    if (hasLiveLine()) return PROT.mobLine;
    const gp = gatePoint(), pen = PROT.pen || penPlan();
    if (!gp || !pen) return null;
    const o = pen.out, d = (pen.barricadeD || 6.5) - 0.9;
    const lx = gp.x + o.x * d, lz = gp.z + o.z * d;
    let spawnAt = null;
    if (!spawnSafe(lx, lz, false)) {
      spawnAt = flankFor() || entryFor(lx, lz, false);
      if (!spawnAt) return null;          // defer until an unseen staging spot exists
    }
    PROT.mobLine = CBZ.mob.line(PROT.mob, {
      at: lineAt(lx, lz, o),
      spawnAt: spawnAt,
      face: Math.atan2(o.x, o.z),
      width: 18, n: n || 12, kind: "police", shields: true, gas: n ? 0 : 6,
      retreat: { x: gp.x - o.x * 6, z: gp.z - o.z * 6 },
    });
    return PROT.mobLine;
  }
  // the line between two crowds, if there is one: how many of them are left in it, and what is against them
  function wallNow() { return PROT.mob && CBZ.mob && CBZ.mob.wall ? CBZ.mob.wall(PROT.mob) : null; }
  /* HOW MANY POLICE THERE ARE. A city has only so many it can send to one street: MORE times ten of them, and then nobody. */
  const MORE = 3;
  function gateOrder(cmd, cap) {
    cap = cap || PROT.captain;
    if (!PROT.active || !PROT.mob || !CBZ.mob) return { ok: false, why: "There's no crowd at the gate right now, sir." };
    if (PROT.breached && cmd !== "standdown") return { ok: false, why: "We lost the gate, sir. Everybody's fallen back to the house." };
    const gp = gatePoint(), pen = PROT.pen || penPlan();
    const o = pen ? pen.out : gateOutN(), t = pen ? pen.along : { x: o.z, z: -o.x };
    if (cmd === "shield") {
      if (!ensureShieldLine()) return { ok: false, why: "We don't have a shield squad yet." };
      if (cap) say(cap, "Shield wall! Move up to the barricades!", "#cfe0ff", 3.0);
      news("Riot police line up outside the White House");
      return { ok: true, cmd: "shield", line: PROT.mobLine };
    }
    if (cmd === "gas") {
      ensureShieldLine();
      const base = gp && pen ? { x: gp.x + o.x * ((pen.barricadeD || 6.5) - 0.6), z: gp.z + o.z * ((pen.barricadeD || 6.5) - 0.6) } : PROT.at;
      const y0 = (CBZ.floorAt ? CBZ.floorAt(base.x, base.z) : 0) + 1.65;
      // arc three live tear-gas canisters straight into the front rows of the crowd
      for (const lat of [-5.5, 0, 5.5]) {
        const x0 = base.x + t.x * (lat * 0.45), z0 = base.z + t.z * (lat * 0.45);
        const x1 = base.x + o.x * (9 + Math.abs(lat) * 0.4) + t.x * lat;
        const z1 = base.z + o.z * (9 + Math.abs(lat) * 0.4) + t.z * lat;
        try { CBZ.mob.lob(x0, y0, z0, x1, z1, "gas"); } catch (e) {}
      }
      ORD.gategas = now(); why("gas", "the tear gas at the gate", 0.45);
      { const n = CBZ.mob.gassed ? CBZ.mob.gassed(PROT.mob) : 1; PROT.told["ran" + n] = false; setTimeout(function () { gateSays("ran" + n, n === 1 ? "They're running, sir. The front's clear for now." : n === 2 ? "Some of them are running, sir, but a lot of them brought masks this time." : "The gas isn't scaring them anymore, sir."); }, 5200); }
      if (cap) say(cap, "Gas masks on! Fire tear gas!", "#ffd6b0", 3.2);
      if (!polAct("clear-protest", null)) { shock(-1.2); scandalUp(3); }
      else { scandalUp(3); }
      try { CBZ.mob.provoke(PROT.mob, 0.14, 6); } catch (e) {}
      news("Police fire tear gas on protesters outside the White House");
      return { ok: true, cmd: "gas" };
    }
    if (cmd === "more") {
      // they come up the road at a run, half a minute or more: they are not standing there because he said so
      const wall = wallNow(), have = !!wall || hasLiveLine();
      let came = 0;
      if (have && (PROT.moreN | 0) >= MORE) return { ok: false, why: "That's everybody, sir. There's nobody left to send." };
      if (!have) came = ensureShieldLine(12) ? 12 : 0;
      else {
        const d1 = ((pen && pen.barricadeD) || 6.5) - 0.9, sp = flankFor() || entryFor(gp.x + o.x * d1, gp.z + o.z * d1, false);
        if (sp) came = CBZ.mob.reinforce(PROT.mob, 10, sp, !!wall);
        if (came) PROT.moreN = (PROT.moreN | 0) + 1;
      }
      if (!came) return { ok: false, why: have ? "They don't have anyone else to send, sir." : "We can't get anybody here yet, sir." };
      if (cap) say(cap, came + " more officers on the way. Hold on!", "#cfe0ff", 3.0);
      news("More police head to the White House gate");
      return { ok: true, cmd: "more", came: came };
    }
    if (cmd === "between") {
      const at = PROT.rival && CBZ.mob.get(PROT.rival) ? flankFor() || entryFor(gp.x + o.x * 9, gp.z + o.z * 9, false) : null, lid = at && CBZ.mob.between ? CBZ.mob.between(PROT.mob, { n: 16, spawnAt: at }) : null;
      if (!lid) return { ok: false, why: PROT.rival ? "We can't get anybody between them yet, sir." : "There's only one crowd out there, sir." };
      if (cap) say(cap, "Two lines, back to back! Get between them!", "#cfe0ff", 3.0);
      news("Police move in between rival crowds outside the White House");
      return { ok: true, cmd: "between", line: lid };
    }
    if (cmd === "back") {
      // his officers come away: from between the two crowds, or in behind the gate
      const wall = wallNow(), lid = wall ? wall.id : hasLiveLine() ? PROT.mobLine : null;
      if (!lid || !CBZ.mob.withdraw || !CBZ.mob.withdraw(lid)) return { ok: false, why: "There's nobody out there to pull back, sir." };
      if (wall) PROT.split = true; else PROT.told.shields = true; PROT.lineAdv = PROT.lineFiring = false;
      if (cap) say(cap, "Fall back! Everybody back! Bring the shields!", "#cfe0ff", 3.0);
      news(wall ? "Police pull out from between rival crowds outside the White House" : "Riot police pull back behind the White House gate");
      return { ok: true, cmd: "back" };
    }
    if (cmd === "push") {
      const lid = ensureShieldLine();
      if (lid && CBZ.mob.advanceLine) CBZ.mob.advanceLine(lid, 1.35);
      PROT.lineAdv = !!lid; PROT.told.stall = false;
      if (cap) say(cap, "Shields up! Advance and clear the street!", "#dfe7ff", 3.0);
      if (!polAct("clear-protest", null)) { shock(-0.8); scandalUp(2); }
      news("Riot police advance on protesters outside the White House");
      return { ok: true, cmd: "push" };
    }
    if (cmd === "fire") {
      // police loyalty check: disloyal officers refuse an order to shoot unarmed citizens
      const PS = CBZ.presidentStaff;
      const loy = PS && PS.loyalty ? (function () { try { return PS.loyalty("police"); } catch (e) { return 60; } })() : 60;
      if (loy < 25) {
        if (cap) say(cap, "No, sir. I'm not going to order my officers to shoot unarmed people.", "#ffb4a8", 3.8);
        news("Police commander refuses President's order to fire on protesters");
        return { ok: false, why: "refused" };
      }
      ensureShieldLine();
      PROT.lineFiring = true;
      ORD.gatefire = now(); why("fire", "the shooting at the gate", 1);
      try { CBZ.mob.provoke(PROT.mob, 0.3, 0); } catch (e) {}
      try { CBZ.mob.openFire(PROT.mob, 6.5, true); } catch (e) {}
      try {
        const bloodSigns = ["BLOOD ON YOUR HANDS", "MURDERER IN CHIEF", "ARREST THE PRESIDENT", "STOP KILLING US"];
        CBZ.mob.setSlogans(PROT.mob, bloodSigns, bloodSigns.map(chantOf));
      } catch (e) {}
      if (cap) say(cap, "The President gave the order! Open fire!", "#ff8e7a", 3.4);
      scandalUp(18); shock(-7);
      if (CBZ.gov && CBZ.gov.forceUsed) { try { CBZ.gov.forceUsed(25, "ordered police to open fire on protesters"); } catch (e) {} }
      const N = CBZ.news;
      if (N && N.push) {
        try { N.push("President orders police to fire on protesters outside the White House", { kind: "breaking", cat: "NATION", tag: "pres:order", at: gp, phone: true }); } catch (e) {}
      }
      return { ok: true, cmd: "fire" };
    }
    if (cmd === "standdown") {
      if (CBZ.mob.ceaseFire) CBZ.mob.ceaseFire(PROT.mob);
      PROT.lineAdv = false; PROT.lineFiring = false;
      if (cap) say(cap, "Hold your fire! Everybody stand down!", "#d9f2c8", 3.0);
      news("President orders riot police to stand down");
      return { ok: true, cmd: "standdown" };
    }
    return { ok: false, why: "unknown" };
  }
  function wireCaptain(cap) {
    const I = CBZ.interactions;
    if (!I || !I.registerFor || !cap) return;
    I.registerFor(cap, {
      id: "pv-cap-shield", slot: "e", prio: 34, campaignSafe: true, forceYes: true,
      label: "Deploy shields",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && !hasLiveLine(); },
      onSelect: function () { gateOrder("shield", cap); },
    });
    I.registerFor(cap, {
      id: "pv-cap-gas", slot: "e", prio: 33, campaignSafe: true, forceYes: true,
      label: "Fire tear gas",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && hasLiveLine(); },
      onSelect: function () { gateOrder("gas", cap); },
    });
    I.registerFor(cap, {
      id: "pv-cap-push", hold: true, prio: 31, campaignSafe: true, forceYes: true,
      label: "Push back",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && hasLiveLine() && !PROT.lineAdv; },
      onSelect: function () { gateOrder("push", cap); },
    });
    I.registerFor(cap, {
      id: "pv-cap-more", prio: 30, campaignSafe: true, forceYes: true,
      label: "Add guards",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && (hasLiveLine() || !!wallNow()); },
      onSelect: function () { const r = gateOrder("more", cap); if (!r.ok) say(cap, r.why, "#ffd6b0", 2.6); },
    });
    I.registerFor(cap, {
      id: "pv-cap-back", prio: 28.5, campaignSafe: true, forceYes: true,
      label: "Pull police back",
      canShow: function () { return !cap.dead && PROT.active && !PROT.breached && playerPres() && (hasLiveLine() || !!wallNow()); },
      onSelect: function () { const r = gateOrder("back", cap); if (!r.ok) say(cap, r.why, "#ffd6b0", 2.6); },
    });
    I.registerFor(cap, {
      id: "pv-cap-between", slot: "e", prio: 35, campaignSafe: true, forceYes: true,
      label: "Split crowds",
      canShow: function () { const q = PROT.rival && CBZ.mob ? CBZ.mob.get(PROT.mob) : null; return !cap.dead && PROT.active && playerPres() && !!(q && q.foe && !q.apart); },
      onSelect: function () { const r = gateOrder("between", cap); if (!r.ok) say(cap, r.why, "#ffd6b0", 2.6); },
    });
    // TWO NAMED CROWDS (city/standoff.js): either of them can be cleared, and the other left where it is
    ["gate", "across"].forEach(function (side, i) {
      const on = function () { const S = CBZ.standoff, s = S && S.on() ? S.state() : null; return s && !s.turned && !s.clearing && s.left && s.right && s.left.stage !== "disperse" && s.right.stage !== "disperse" ? S.side(side) : null; };
      I.registerFor(cap, { id: "pv-cap-clear-" + side, prio: 32.5 - i * 0.1, campaignSafe: true, forceYes: true, say: true,      // (say: the whole of it on the card, or there are two that read "Clear")
        label: function () { const A = on(); return "Clear " + (A ? A.short : "them"); },
        canShow: function () { return !cap.dead && PROT.active && playerPres() && !!on(); },
        onSelect: function () { const r = CBZ.standoff.clear(side); if (!r.ok) say(cap, r.why, "#ffd6b0", 2.6); } });
    });
    I.registerFor(cap, {
      id: "pv-cap-leader", prio: 29, campaignSafe: true, forceYes: true,
      label: "Ask for leader",
      canShow: function () { const T = CBZ.presidentMeet; return !cap.dead && PROT.active && playerPres() && !!crowdLeader() && !!(T && T.who && pz(function () { return T.who("crowd"); }) && !pz(function () { return T.expected("crowd"); })); },
      onSelect: function () { say(cap, "I'll ask them, sir.", "#cfe0ff", 2); askLeader(); },
    });
    I.registerFor(cap, {
      id: "pv-cap-gas-wheel", prio: 28, campaignSafe: true, forceYes: true,
      label: "Fire tear gas",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && !hasLiveLine(); },
      onSelect: function () { gateOrder("gas", cap); },
    });
    I.registerFor(cap, {
      id: "pv-cap-fire", prio: 26, campaignSafe: true, forceYes: true,
      label: "Open fire",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && !PROT.lineFiring; },
      onSelect: function () { gateOrder("fire", cap); },
    });
    I.registerFor(cap, {
      id: "pv-cap-standdown", prio: 25, campaignSafe: true, forceYes: true,
      label: "Stand down",
      canShow: function () { return !cap.dead && PROT.active && playerPres() && (PROT.lineAdv || PROT.lineFiring); },
      onSelect: function () { gateOrder("standdown", cap); },
    });
  }
  // what he says to them is about what they came for; the inherited
  // controversy has its own words, anything he did since has its answer (UNDO)
  function gateBeatsNow() {
    const two = PROT.duel && CBZ.standoff ? CBZ.standoff.beats() : null; if (two) return two;
    const L = gateBeats0(), his = PROT.rival && CBZ.mob ? CBZ.mob.get(PROT.rival) : null;
    // TWO CROWDS HEAR HIM: what he says to his own decides whether they stand there, and how
    return his && his.stage !== "disperse" ? [{ line: "I see all of you out there!",
      a: { label: "Thank them", say: "To everybody who came out to support me: thank you! Stay right there!", hearten: 0.35, anger: 0.06, shock: -0.4, react: "roar", news: "The President thanks his supporters while protesters look on." },
      b: { label: "Send them home", say: "To everybody who came out to support me: please go home. I don't want anyone getting hurt.", sendHome: true, anger: -0.06, shock: 0.8, react: "cheer", news: "The President asks his supporters to go home." } }].concat(L) : L;
  }
  function gateBeats0() {
    const R = PROT.why || whyNow(), C = crisis();
    if (!R || R.key === "crisis") return (C && Array.isArray(C.gateBeats) && C.gateBeats.length) ? C.gateBeats : [];
    const U = undoOf(R);
    return [
      { line: "I know you're here about " + R.what + ".",
        a: { label: U.label, say: U.say, give: true, react: "cheer" },
        b: { label: "Refuse", say: U.keep, anger: 0.18, pressure: 14, shock: -1, news: "The President tells protesters he won't back down on " + R.what + ".", react: "boo" } },
      { line: "I can't hear all of you at once.",
        a: { label: "Ask for envoy", say: "Pick one person to come in and talk to me. I'll listen, and nobody's going to get arrested.", action: "leader", anger: -0.06, react: "roar" },
        b: { label: "Send them home", say: "I heard you. You can go home now.", home: true } },
    ];
  }
  function beginGateSpeech() {
    if (!PROT.active || !PROT.micAt || PROT.speech) return false;
    const beats = gateBeatsNow();
    if (!beats.length) return false;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = PROT.micAt.face;
    PROT.speech = { beats: beats, i: 0 };
    runGateBeat();
    return true;
  }
  function runGateBeat() {
    const gs = PROT.speech;
    if (!gs || !PROT.active) { PROT.speech = null; return; }
    const b = gs.beats[gs.i];
    if (!b) { PROT.speech = null; return; }
    const ui = CBZ.campaignUI;
    if (CBZ.speech && CBZ.player) { try { CBZ.speech.lines([{ by: CBZ.player, line: b.line, aloud: true }]); } catch (e) {} }
    if (!ui || !ui.say) { applyGateChoice(b.a); return; }
    const at = PROT.micAt ? { x: PROT.micAt.x, y: (PROT.micAt.y || 0) + 1.3, z: PROT.micAt.z } : null;
    const myI = gs.i;
    let pr = null;
    try { pr = ui.say(current().name || "The President", "", b.c ? [{ id: "a", label: b.a.label, dir: "left" }, { id: "c", label: b.c.label, dir: "up" }, { id: "b", label: b.b.label, dir: "right" }] : [{ id: "a", label: b.a.label }, { id: "b", label: b.b.label }], at ? { at: at } : null); } catch (e) { pr = null; }
    if (!pr || !pr.then) { applyGateChoice(b.a); return; }
    pr.then(function (pick) {
      if (PROT.speech !== gs || gs.i !== myI) return;
      if (!b[pick] || !/^[abc]$/.test(pick)) { PROT.speech = null; return; }
      applyGateChoice(b[pick]);
    });
  }
  function applyGateChoice(ch) {
    const gs = PROT.speech;
    if (!gs || !ch) { PROT.speech = null; return; }
    answered(0);                                     // (whatever he said, he came out and said it)
    if (PROT.mob && CBZ.mob && CBZ.mob.lull) { const q = CBZ.mob.get(PROT.mob); if (q && !PROT.told.hush) { PROT.told.hush = true; if (q.stage === "confront" || q.mood === "angry" || q.mood === "furious") gateSays("listen", "They've stopped, sir. They're listening to you."); } CBZ.mob.lull(PROT.mob, gs.i ? 60 : 170, { hush: 26 }); }
    // his own people are down the avenue, and they hear him too
    const his = PROT.rival && CBZ.mob && CBZ.mob.get(PROT.rival);
    if (his && ch.hearten && CBZ.mob.hearten) { CBZ.mob.hearten(PROT.rival, ch.hearten); try { CBZ.mob.react("cheer", PROT.rival); } catch (e) {} }
    if (his && ch.sendHome) { try { CBZ.mob.disperse(PROT.rival, false); } catch (e) {} PROT.told.rivalEnd = true; gateSays("hisgo", "Your supporters are going home, sir. That helps."); }
    if (CBZ.speech && CBZ.player) { try { CBZ.speech.lines([{ by: CBZ.player, line: ch.say, aloud: true }]); } catch (e) {} }
    if (ch.shock) shock(ch.shock);
    if (ch.scandal) scandalUp(ch.scandal);
    if (ch.news) news(ch.news);
    if (ch.run) pz(ch.run);
    if (ch.next) { const n = pz(ch.next); if (n) gs.beats.splice(gs.i + 1, 0, n); }
    const onCrisis = !PROT.duel && (!PROT.why || PROT.why.key === "crisis") && !ch.hearten && !ch.sendHome, first = gs.beats[0].a.hearten ? 1 : 0;
    if (ch.give) giveIn(true);
    else if (onCrisis && gs.i === first && ch.anger < -0.25) { const C0 = crisis(); CRIS.id = C0.id; CRIS.how = "given"; whyNot("crisis"); PROT.heard = true; PROT.eased = 0.7; if (boils() < 0.56) PROT.until = Math.min(PROT.until, now() + sec(90)); }
    else if (onCrisis && gs.i === first && ch.anger > 0.15) { const C0 = crisis(); CRIS.id = C0.id; CRIS.how = "defied"; why("crisis", C0.title, 0.6); }
    if (ch.home && PROT.mob && CBZ.mob) { try { CBZ.mob.provoke(PROT.mob, PROT.heard ? -0.1 : 0.08, 0); } catch (e) {} if (PROT.heard) PROT.until = Math.min(PROT.until, now() + sec(40)); }
    if (PROT.mob && CBZ.mob) {
      if (ch.anger || ch.pressure) { try { CBZ.mob.provoke(PROT.mob, ch.anger || 0, ch.pressure || 0); } catch (e) {} }
      try { CBZ.mob.react(ch.react || "roar"); } catch (e) {}
    }
    if (PROT.at && CBZ.crowdVoiceAt) {
      const cheer = ch.react === "cheer" ? 0.85 : 0.15;
      const boo = ch.react === "cheer" ? 0.25 : 0.95;
      try { CBZ.crowdVoiceAt(PROT.at.x, PROT.at.z, { y: 1.8, cheer: cheer, boo: boo, size: 60, force: true }); } catch (e) {}
    }
    if (ch.action === "rally" && CBZ.address && CBZ.address.rally) {
      try { CBZ.address.rally("mansion", {}); } catch (e) {}
    } else if (ch.action === "gas") {
      gateOrder("gas");
    } else if (ch.action === "leader") askLeader();
    gs.i++;
    setTimeout(function () {
      if (PROT.speech !== gs) return;
      if (gs.i >= gs.beats.length) {
        PROT.speech = null;
        if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
      } else runGateBeat();
    }, 2800);
  }
  /* HIS OWN PEOPLE IN THE SAME STREET. He calls them (the microphone at the gate, an
     address), or they come by themselves when the gate has been under siege for a
     while and enough of the country is still his. They stand down the avenue from the
     others (city/mob.js beside); what the two do then is theirs (TWO CROWDS THAT WANT
     THE OPPOSITE). Whoever is driven off the street remembers whose people did it. */
  function acrossFrom(size) {
    if (!PROT.active || !PROT.mob || PROT.breached || !CBZ.mob || !CBZ.mob.beside || (PROT.rival && CBZ.mob.get(PROT.rival))) return null;
    const pen = PROT.pen || penPlan(); return pen ? CBZ.mob.beside(PROT.mob, size, pen.along) : null;
  }
  function theirsAndHis(id, size, called, A, what) {
    PROT.rival = id; PROT.called = !!called; PROT.rivalN = size; PROT.rivalWho = A || null;
    gateSays("rivals", (A ? "There's a crowd of " + A.low + " coming up the avenue, sir. They're " + (what ? "for " + what : "on your side") + ". " : called ? "Your supporters are coming up the avenue, sir. " : "There's another crowd coming up the avenue, sir. I think they're on your side. ") + "If they run into the protesters, I don't have enough people to keep them apart.");
    news(A ? A.name + " are heading to the White House to support " + (what || "the President") + "." : called ? "The President's supporters are heading to the White House." : "Supporters of the President are heading to the White House.");
    emit("protest", { phase: "rivals", size: size, called: !!called });
  }
  /* THE POLICE DO THEIR JOB, asked or not (owner: "the police are supposed to keep the rioters apart and from overwhelming and
     storming the White House"). Two crowds who hate each other stand in one street: a line goes in between them before anybody
     has thrown a punch, and officers with shields stand at the gate before anybody has touched a rack (gateGuard). Whether that
     is enough is a matter of how many of them there are and how many people (city/mob.js struggle), and that much the captain
     tells his President, with what he can do about it. a, b: what the two crowds are called, when they are somebody. */
  const words = function (n) { return ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] || String(n); };
  function keepPeace(ms, rs, dt, a, b) {
    if (PROT.breached || !rs || ms.stage === "disperse" || rs.stage === "disperse") return;
    const w = wallNow(), them = a ? The_(a) + " and the " + b.low : "They";
    if (!w && PROT.wallOn && ms.foe) { PROT.wallOn = false; if (!PROT.split) { PROT.wallLost = PROT.split = true; shock(-1.5); gateSays("wallgone", "They went right through us, sir! There's nobody between them anymore!"); } }
    if (!w && !PROT.split && ms.foe && !ms.fighting && (PROT.faceT = (PROT.faceT || 0) + dt) > 6) {
      PROT.faceT = 0;
      if (gateOrder("between").ok) { PROT.split = true; gateSays("split", (a ? The_(a) + " and the " + b.low : "The two crowds") + " are getting too close to each other, sir. I'm putting officers in between them."); }
    }
    if (!w) return; PROT.wallOn = true; PROT.split = false;
    if (w.formed && !PROT.told.apart) { PROT.told.apart = true; if (w.few < 0.9) gateSays("wall", "We're between them, sir. It's holding for now."); }
    if (w.formed && (w.few > 1 || w.odds > 0.5) && (PROT.fewT = (PROT.fewT || 0) + dt) > 5) thin(w, them + (a ? " are both pushing on us" : "'re pushing on us from both sides") + ", sir. I've got " + words(w.officers) + " officers in the middle of thousands of people. ", "Pull them out");
  }
  const The_ = function (A) { return "The " + A.low; };
  // not enough of them: he says so once for every squad that has come, and he has two things he can do
  function thin(w, line, back) {
    const n = PROT.moreN | 0; if (n >= MORE || w.officers < 3) return;
    // (standing next to him he says it to his face, and the orders are on him)
    if (!gateAsks("thin" + n, line + (n ? "I need another squad." : "It's not enough. I can bring in another squad, or I can pull them out."), "Send more", back, function (yes) { const r = gateOrder(yes ? "more" : "back"); if (!r.ok) gateSays("nomore" + n, r.why); })) gateSays("thin" + n, line + "I need more people.");
  }
  /* AT THE GATE: shields as soon as a crowd has turned ugly, a second squad when they are losing ground, and what it costs them */
  function gateGuard(ms, dt) {
    if (PROT.breached || ms.stage === "disperse" || ms.fighting) return;
    if (ms.mood === "angry" || ms.mood === "furious") {
      if ((PROT.uglyT = (PROT.uglyT || 0) + dt) > 4 && !PROT.told.shields && !hasLiveLine() && ensureShieldLine(10)) { PROT.told.shields = true; gateSays("bringing", "I'm bringing up more officers with shields."); }
    } else PROT.uglyT = 0;
    if (PROT.copsOf !== PROT.mob) { PROT.copsOf = PROT.mob; PROT.copsDown = 0; PROT.cops0 = ms.copsDown | 0; }      // (what happened to them between two crowds is told already)
    const down = (ms.copsDown | 0) - PROT.cops0, L = PROT.told.shields && CBZ.mob.lineOf ? CBZ.mob.lineOf(PROT.mob) : null;
    if (down > (PROT.copsDown | 0)) { shock(-0.25 * (down - (PROT.copsDown | 0))); PROT.copsDown = down; }
    if (down) gateSays("down1", "They pulled one of my officers down! They've got him on the ground!");
    if (ms.arms) gateSays("guns", ms.arms > 1 ? "They've got our guns, sir. They took them off my officers. Stay away from the windows." : "One of them's got a gun, sir. He took it off my officer. Stay away from the windows.");
    if (L && !L.broken && L.there && down > 1 && ms.odds > 0.7 && ms.stage === "confront") thin(L, "I've got " + words(down) + " officers down" + (ms.arms ? " and they're taking our guns" : "") + ", sir. ", "Fall back");
    if (L && L.broken && !L.away && PROT.mobLine) gateSays("shieldsgone", "The shield line's gone, sir! All I've got left is the men on the gate!");
  }
  function tickRivals(ms, dt) {
    const M = CBZ.mob;
    if (!PROT.rival) {
      /* BY THEMSELVES, because they see the others on the news: a crowd that has been loud for four minutes, or angry for a
         few seconds, and nobody has quieted it. It was a roll of the dice after a crowd had been angry for half a minute, and
         most crowds never were: nobody ever saw the two of them in one street. How many come is how many he still has. */
      if (ms.mood !== "calm") PROT.loudT = (PROT.loudT || 0) + dt * (ms.mood === "loud" ? 1 : 4);
      if (PROT.loudT > 240 && !PROT.told.rivalRoll && ms.size > 2500 && approval() >= 18 && !(PROT.eased > 0.5) && CBZ.address && CBZ.address.rally && (PROT.rivalT = (PROT.rivalT || 0) - dt) <= 0) {
        PROT.rivalT = 20; let id = CBZ.standoff ? pz(CBZ.standoff.keep) : null; if (!id) try { id = CBZ.address.rally("mansion", { own: true }); } catch (e) { console.warn("[pub] rivals", e); } if (id) PROT.told.rivalRoll = true;
      }
      return;
    }
    const rs = M.get(PROT.rival), side = PROT.rivalWho ? "The " + PROT.rivalWho.low : "Your supporters";
    keepPeace(ms, rs, dt, null, null);
    if (rs && ms.fighting && !PROT.told.clash) { PROT.told.clash = true; if (!gateAsks("between", PROT.wallLost ? "They're fighting each other, sir! I can send another squad in between them." : "They're fighting each other, sir! Do you want us to get in between them?", "Split them", "Let them fight", function (yes) { if (yes && !gateOrder("between").ok) gateSays("nomen", "I can't get anybody in there, sir. There's no way through."); })) gateSays("clash", "They're fighting each other, sir! It's all over the avenue!"); shock(-0.8); if (PROT.called) why("clash", "the people you set on us", 0.45); }
    if (!rs || rs.stage === "disperse") {
      if (PROT.told.clash && !PROT.told.rivalEnd) { PROT.told.rivalEnd = true; if (ms.stage !== "disperse") gateSays("rivalsran", side + " ran, sir. The protesters have the street now."); shock(-0.6); }
      if (!rs) PROT.rival = null;
    } else if (ms.stage === "disperse" && PROT.told.clash && !PROT.told.rivalEnd) {
      PROT.told.rivalEnd = true; gateSays("rivalswon", side + " chased them off, sir. There are a lot of people hurt out here.");
      why("beaten", PROT.called ? "the people your supporters beat up" : "the beatings in the avenue", PROT.called ? 0.6 : 0.4); shock(-1.4);
    }
  }
  /* WHO SPEAKS FOR THEM. One of the people with a bullhorn, by name. Rung or
     asked for at the gate, that person steps out of the crowd in his own body
     and walks in through the arch (city/president_meet.js has the answer and
     the talk, president_office.js the walk), and walks back into the crowd
     with what he was told: that is what the crowd does next. */
  function crowdLeader() {
    if (!PROT.active || !PROT.mob || PROT.breached || !CBZ.mob || (PROT.duel && !PROT.duel.turned)) return null;
    const ms = CBZ.mob.get(PROT.mob);
    if (!ms || (ms.stage !== "rally" && ms.stage !== "confront") || ms.size < 200) return null;
    if (!PROT.lead) {
      const k = Math.floor(PROT.startT * 1000), f = h01(k, PROT.size, 0x5c7) < 0.45 ? "f" : "m", S = CBZ.presidentStaff;
      let r = S && S.mint ? pz(function () { return S.mint("crowd:" + k, f, "activist"); }) : null;
      if ((!r || !r.name) && CBZ.cityMintName) { let n = 0; r = { name: pz(function () { return CBZ.cityMintName(function () { return h01(k, ++n, 0x5c8); }, f); }), gender: f }; }
      if (!r || !r.name) return null;
      PROT.lead = { name: r.name, gender: r.gender || f, sid: r.sid || null };
    }
    const R = PROT.why || whyNow(), U = undoOf(R);
    return { name: PROT.lead.name, gender: PROT.lead.gender, sid: PROT.lead.sid, what: R ? R.what : "you", ask: U.ask + " That's all we want.", give: U.label, mood: ms.mood, souls: ms.size };
  }
  function crowdLeaderBody() {
    const L = crowdLeader(); if (!L || !CBZ.mob.stepOut) return null;
    const ped = pz(function () { return CBZ.mob.stepOut(PROT.mob, L.gender); });
    if (!ped) return null;
    ped.name = L.name; ped.nameKnown = true; if (L.sid) ped._sid = L.sid;
    ped._pubRole = null; ped.armed = false; ped.state = "idle"; ped.rage = null;
    PROT.leadPed = ped;
    return ped;
  }
  // back out through the arch: he goes in among them again. false when there is
  // no crowd to go back to (he leaves like any visitor)
  function crowdLeaderBack(ped) {
    if (PROT.leadPed === ped) PROT.leadPed = null;
    return !!(ped && !ped.dead && PROT.active && PROT.mob && CBZ.mob && CBZ.mob.stepIn && pz(function () { return CBZ.mob.stepIn(PROT.mob, ped); }));
  }
  function askLeader() {
    const T = CBZ.presidentMeet, L = crowdLeader();
    if (!L || !T || !T.who || !T.ask || !pz(function () { return T.who("crowd"); })) return false;
    const a = pz(function () { return T.ask("crowd"); });
    if (a && a.line) gateSays("lead:" + (a.verdict || ""), a.verdict === "now" ? L.name + " is coming in to see you, sir." : surname(L.name) + " says: \"" + a.line + "\"");
    return !!(a && a.verdict === "now");
  }
  // what the crowd hears from him
  function crowdLeaderTold(how) {
    if (!PROT.mob || !CBZ.mob) return;
    const d = { heard: -0.06, refused: 0.08, threat: 0.15, kept: 0.08, walkedout: 0.08, detained: 0.3, died: 0.35 }[how];
    if (d == null) return;
    try { CBZ.mob.provoke(PROT.mob, d, 0); } catch (e) {}
    answered(how === "heard" ? 0 : how === "refused" ? 0.4 : 1);
    if (how === "detained" || how === "died") { why("leader", (how === "died" ? "the killing of " : "the arrest of ") + (PROT.lead ? PROT.lead.name : "the one they sent in"), 0.8); PROT.lead = null; PROT.leadPed = null; }
  }

  // ============================================================
  //  §7  PROTESTS AT THE GATE
  // ============================================================
  function gatePoint() { const s = site(); return s && s.gate ? { x: s.gate.x, z: s.gate.z } : (s ? { x: s.cx, z: s.rect.maxZ } : null); }
  // THE PROTEST PEN (city/perimeter.js): the gate's outward normal is READ
  // from the fence the gate sits on, never assumed to be +z, and the crowd's
  // front row is the pen's, behind the bike racks across from the gate.
  function gateOutN() {
    const s = site();
    if (s && CBZ.perimeter) return CBZ.perimeter.gateOut(s);
    return { x: 0, z: 1 };
  }
  function penPlan() {
    if (CBZ.perimeter) { const p = CBZ.perimeter.pen("execmansion"); if (p) return p; }
    const gp = gatePoint(); if (!gp) return null;
    const o = gateOutN();
    return { gate: gp, out: o, along: { x: o.z, z: -o.x }, at: { x: gp.x + o.x * 8.2, z: gp.z + o.z * 8.2 }, face: Math.atan2(-o.x, -o.z), half: 17, barricadeD: 6.5, frontD: 8.2, officers: [] };
  }
  /* THE GATE, AS THE CROWD MEETS IT: the men who are standing there now
     (protection.js counts bodies on their feet at their posts, and only
     those), asked at most twice a second. */
  function gateMen() {
    const T = CBZ.now || 0;
    if (!PROT.gate || T - PROT.gateT > 500 || T < PROT.gateT) {
      PROT.gateT = T;
      let g0 = null;
      const Pr = CBZ.protection;
      if (Pr && Pr.gateDefenseCount) { try { g0 = Pr.gateDefenseCount(); } catch (e) { g0 = null; } }
      const G = g0 && Array.isArray(g0.guards) ? g0.guards.filter(function (q) { return q && !q.dead && !(q.ko > 0); }) : [];
      if (PROT.captain && !PROT.captain.dead && !(PROT.captain.ko > 0)) G.push(PROT.captain);
      PROT.gate = { on: (g0 ? (g0.onPost != null ? g0.onPost : g0.alive) | 0 : 4), total: g0 ? g0.total | 0 : 4, men: G };
    }
    return PROT.gate;
  }
  // A rack pushed flat stays down even if the crowd gives ground. The
  // returns at the ends of the pen cannot hold the vehicle lane by themselves.
  function rackBrace() {
    const pen = PROT.pen || PEN.plan;
    if (!pen || !pen.gate) return 3;
    let total = 0, down = 0;
    for (const r of PEN.recs) {
      if (!r) continue;
      const across = ((r.ux ?? r.x) - pen.gate.x) * pen.along.x + ((r.uz ?? r.z) - pen.gate.z) * pen.along.z;
      if (Math.abs(across) > 7) continue;
      total++;
      if (r._over || r.flat || (r.b && r.b.flat)) down++;
    }
    return total ? 3 - 2.55 * down / total : 3;
  }
  function gateBar() {
    const gp = gatePoint(), o = gateOutN();
    // the opening they would come in by: the 12 m vehicle lane, whose boom and bollards stop a car and nobody else
    const s = site(), G = s && s.security ? s.security.gate : null, V = G && G.vehicle;
    const mid = V ? { x: (V.minX + V.maxX) / 2, z: gp.z } : gp, half = V ? (V.maxX - V.minX) / 2 : 6;
    return { men: function () { return gateMen().on; }, guards: function () { return gateMen().men; }, width: 24, depth: 5.6, iron: 3, brace: rackBrace, gap: { x: mid.x, z: mid.z, out: o, half: half }, rock: rackRock };
  }
  /* THE STREET IS CLOSED. While a crowd stands at the gate no car turns into the road in front of it (city/roadrules.js roadOpen);
     whoever is driving down it turns round and is gone (city/traffic.js trafficLeave). The President's own cars, and the police, go where they are sent. */
  let _shut = null;
  function streetShut(on, here) {
    if (_shut) { _shut.r.noTraffic = false; _shut = null; }
    const pen = on ? penPlan() : null; if (!pen || !CBZ.roadsNear) return;
    const x = pen.at.x + pen.out.x * 14, z = pen.at.z + pen.out.z * 14, r = CBZ.roadsNear(x, z, 4, []).filter(function (q) { return q && !q.noTraffic && !q.access && (q.len || 0) < 260 && !!q.vertical === Math.abs(pen.out.z) > 0.7; })[0];
    if (r) { r.noTraffic = true; _shut = { r: r, out: pen.out, t: 0 }; streetClear(0, here); }
  }
  // (and again every two seconds: somebody was in the corner when it was closed)
  function streetClear(dt, here) { if (_shut && CBZ.trafficLeave && (_shut.t -= dt) <= 0) { _shut.t = 2; CBZ.trafficLeave(_shut.r, _shut.out, here); } }
  /* o.here: they were standing there before the picture came up (a term that
     opens on a crowd). Otherwise they come: a few dozen first, the rest over
     two to four minutes, and calm: what they feel when they get here is that
     something has to be said (city/mob.js). */
  function startProtest(size, force, o) {
    o = o || {};
    const gp = gatePoint(); if (!gp) return false;
    const pen = penUse("protest", true) || penPlan();
    if (!pen) return false;
    const a = anger();
    const R = o.why || whyNow();
    PROT.active = true; streetShut(true, !!o.here);
    PROT.anger = a;
    PROT.why = R;
    PROT.told = {}; PROT.moreN = PROT.copsDown = PROT.faceT = PROT.uglyT = PROT.fewT = PROT.angryT = 0; PROT.wallOn = PROT.split = PROT.wallLost = false; PROT.copsOf = null; PROT.rifles = 0; PROT.rifleT = 0; PROT.coup = o.coup || null; PROT.arms = o.arms | 0;      // (coup: whose, when it is you who sends them: city/movement.js)
    PROT.breached = false;
    PROT.storm = false; PROT.stormHow = null; PROT.fleeAfter = false;
    PROT.rival = null; PROT.rivalT = 0; PROT.called = false; PROT.loudT = 0; PROT.rivalWho = null; PROT.duel = o.duel || null;
    PROT.mute = 0; PROT.bled = 0; PROT.swelled = 0; PROT.promised = null; PROT.vpOut = 0; PROT.angryT = 0;
    PROT.lead = null; PROT.leadPed = null; PROT.heard = false; PROT.eased = 0;
    PROT.reserveT = 0; PROT.pressT = 0; PROT.reserve = 0; PROT.gateAlert = 0;
    PROT.dead = 0; PROT.furyT = 0; PROT.tempT = 0; PROT.racks = 0; PROT.gate = null;
    PROT.size = clamp(Math.round(size != null ? size : 6 + a * 14), 4, 22);
    PROT.pen = pen;
    PROT.at = { x: pen.at.x, z: pen.at.z };          // the pen's front row: the public side of the racks
    PROT.startT = now();
    PROT.until = now() + pace(2.4 + 1.4 * h01(Math.floor(now()), PROT.size, 0x5c1));
    PROT.slogans = slogansNow();
    PROT.slots = null;
    PROT.chantT = 3;
    PROT.tries = 0;
    const angriest = CBZ.politics && CBZ.politics.angriest ? CBZ.politics.angriest() : null;
    PROT.group = angriest && angriest.anger >= 55 ? angriest.id : null;
    // THE PROTEST IS A CROWD (city/mob.js): the people the street's anger puts
    // at the gate — tens on a sour day, a road packed for a hundred metres when
    // the country is furious — dressed by the groups that are angry, the
    // nearest of them ordinary people you can walk up to.
    PROT.mob = null;
    const words = R ? " over " + R.what : "", owed = !o.form && R && /^owed:/.test(R.key) && CBZ.standoff ? causeOf(R) : null;
    // (people he made a promise to come back by themselves, as who they are)
    if (owed) { const n = CBZ.causes.souls(owed); o.form = CBZ.standoff.spec(owed, { at: { x: pen.at.x, z: pen.at.z, face: pen.face }, side: "opposition", size: n, aspect: 1.35, here: o.here, bar: gateBar(), bow: penBow(pen), top: 0.55, secs: 90 }); }
    if (o.form && CBZ.mob) { PROT.slogans = o.form.slogans; PROT.souls = PROT.came = o.form.size; PROT.mob = CBZ.mob.form(o.form); if (o.duel) PROT.until = now() + pace(4); }
    else if (CBZ.mob && CBZ.mob.form) {
      const a1 = clamp(a, 0, 1), souls = Math.round(1500 + a1 * 22000 + a1 * a1 * 40000 + (size != null ? size * 400 : 0));
      let G = null;
      const A = CBZ.address;
      if (A && A.groups) { try { G = A.groups().filter(function (q) { return q.loyalty < 45; }).map(function (q) { return { id: q.id, name: q.name, share: q.share, color: q.color, cap: 0.2, shirt: 0.35 }; }); } catch (e) { G = null; } }
      PROT.souls = souls; PROT.came = souls;
      PROT.mob = CBZ.mob.form({ full: Math.round(souls * SWELL[SWELL.length - 1][1]),
        at: { x: pen.at.x, z: pen.at.z }, face: pen.face, size: souls, side: "opposition", kind: "protest", place: "the White House", hold: true, quiet: true,
        slogans: PROT.slogans, chants: PROT.slogans.map(chantOf),
        groups: G && G.length ? G : null, violent: 0.04 + clamp(a, 0, 1) * 0.18, width: 34, aspect: 1.35, throng: true, bow: penBow(pen),
        anger: 0.2 + clamp(a, 0, 1) * 0.12, temper: { top: boils(), rise: boilsAt() }, bar: gateBar(),
        arrive: o.here ? null : { secs: 130 + clamp(a, 0, 1) * 90, first: 40 },
      });
    }
    emit("protest", { phase: "start", duel: !!o.duel, size: PROT.mob ? PROT.souls : PROT.size, at: { x: PROT.at.x, z: PROT.at.z }, why: R ? R.key : null, what: R ? R.what : null, group: PROT.group, groupName: PROT.group ? angriest.name : null });
    if (!o.duel) { const by = owed ? CBZ.causes.get(owed) : null; news(by ? by.name + " are back outside the White House" + words + "." : o.here ? "A large crowd of protesters has gathered outside the White House" + words + "." : "Protesters gather at the White House gate" + words + "."); }
    buildGateCommand(pen);
    fillProtest(force);
    return true;
  }
  function penBow(pen) { return { half: pen.half + 5, d: (pen.frontD || 8.2) - 1.5 }; }
  function protestSlots() {
    if (PROT.slots) return PROT.slots;
    const gp = gatePoint(), out = [];
    const pen = PROT.pen || penPlan(), o = pen.out, t = pen.along;
    let r = 0;
    while (out.length < PROT.size && r < 6) {
      const cnt = 6 + r;
      for (let i = 0; i < cnt && out.length < PROT.size; i++) {
        const k = i === 0 ? 0 : (i % 2 ? (i + 1) / 2 : -i / 2);
        const lat = k * 1.4 + (r % 2 ? 0.7 : 0) + (h01(r, i, 0x5c2) - 0.5) * 0.5;
        const dep = r * 1.7 + (h01(i, r, 0x5c3) - 0.5) * 0.5 + 0.3;
        const q = publicPoint(pen.at.x + t.x * lat + o.x * dep, pen.at.z + t.z * lat + o.z * dep);
        out.push({ x: q.x, z: q.z, face: faceTo(q.x, q.z, gp.x, gp.z) });
      }
      r++;
    }
    PROT.slots = out;
    return out;
  }
  function policeLineWanted() {
    const d = deployments();
    return { want: !!(d.surge || d.martial || curfewLive() || lockdown().active), soldiers: !!(d.martial || lockdown().active) };
  }
  function fillProtest(force) {
    if (!PROT.active) return;
    const gp = gatePoint(), P = playerPos();
    if (!gp) return;
    if (!PROT.captain && PROT.pen) {
      const o = PROT.pen.out, t = PROT.pen.along, dApron = Math.max(2.0, (PROT.pen.barricadeD || 6.5) - 2.0);
      const cx = gp.x + o.x * (dApron - 0.5) + t.x * 1.8, cz = gp.z + o.z * (dApron - 0.5) + t.z * 1.8;
      const cap = postCop(cx, cz, o.x, o.z, "prespublic:riotcaptain", function () { return flankFor(); });
      if (cap) { cap._rankWord = "Captain"; cap.name = CBZ.cityBadgeName ? CBZ.cityBadgeName(cap) : "Riot Captain"; cap.nameKnown = true; cap._protRole = "captain"; PROT.captain = cap; wireCaptain(cap); }
    }
    if (PROT.mob) {
      // the crowd owns its bodies; this file only decides whether a line stands at the gate
      const LW = policeLineWanted();
      if (LW.want && !PROT.breached && !PROT.mobLine && CBZ.mob.line) {
        // the shield line stands on the apron, against the racks, facing the pen
        const pen = PROT.pen || penPlan(), o = pen.out, d = pen.barricadeD - 0.9;
        const lx = gp.x + o.x * d, lz = gp.z + o.z * d;
        let spawnAt = null;
        if (!spawnSafe(lx, lz, false)) {
          spawnAt = flankFor() || entryFor(lx, lz, false);
          if (!spawnAt) return;
        }
        PROT.mobLine = CBZ.mob.line(PROT.mob, { at: lineAt(lx, lz, o), spawnAt: spawnAt, face: Math.atan2(o.x, o.z), width: 16, n: 10, kind: LW.soldiers ? "army" : "police", gas: 2, retreat: { x: gp.x - o.x * 6, z: gp.z - o.z * 6 } });
      }
      return;
    }
    const near = force || distXZ(P, gp.x, gp.z) < 170;
    if (!near) { releaseProtestBodies(); return; }
    const slots = protestSlots();
    let made = 0, coming = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.ped) continue;
      if (!force && made >= 3) break;
      const ped = postMember(s.x, s.z, s.face, "pro", i, force || PROT.tries > 20 && "late", false);
      if (!ped) { if (owned() >= BUDGET || CBZ.cityPostBeat.making("prespublic:pro" + i) && ++coming >= 3) break; continue; }
      s.ped = ped; made++;
      PROT.members.push({ ped: ped, slot: s });
      giveSign(ped, PROT.slogans[i % PROT.slogans.length], false);
    }
    if (!coming) PROT.tries = (PROT.tries || 0) + 1;
    // the line between them and the gate
    const LW = policeLineWanted();
    if (LW.want && !PROT.lineUp) {
      const pen = PROT.pen || penPlan(), o = pen.out, t = pen.along, Hs = PROT.lineH || (PROT.lineH = [{}, {}, {}, {}]);
      for (let i = PROT.lineN | 0; i < 4 && owned() < BUDGET; i++) {
        const x = gp.x + t.x * (i - 1.5) * 2.6 + o.x * (pen.barricadeD - 1.2), z = gp.z + t.z * (i - 1.5) * 2.6 + o.z * (pen.barricadeD - 1.2);
        const b = LW.soldiers ? postSoldier(x, z, Math.atan2(o.x, o.z), "prespublic:protestline", Hs[i]) : postCop(x, z, o.x, o.z, "prespublic:protestline");
        if (b === undefined) return;                   // (one after the other, each made ready first)
        PROT.lineN = i + 1; if (b) PROT.police.push(b);
      }
      PROT.lineUp = PROT.police.length > 0; PROT.lineN = 0;
    } else if (!LW.want && PROT.police.length) {
      for (let i = 0; i < PROT.police.length; i++) dropBody(PROT.police[i]);
      PROT.police.length = PROT.lineN = 0; PROT.lineUp = false;
    }
  }
  // now: the world is going (resetAll); else the President went far: they
  // walk off and leave the world unseen (systems/leave.js)
  function releaseProtestBodies(now) {
    dropGateCommand(now);
    if (PROT.mob && CBZ.mob) { CBZ.mob.disperse(PROT.mob, false); PROT.mob = null; PROT.mobLine = null; }
    for (let i = 0; i < PROT.members.length; i++) {
      const ped = PROT.members[i].ped;
      if (now || !CBZ.leave) unpost(ped); else walkOff(ped);
    }
    PROT.members.length = 0;
    if (PROT.slots) for (let i = 0; i < PROT.slots.length; i++) PROT.slots[i].ped = null;
    for (let i = 0; i < PROT.police.length; i++) dropBody(PROT.police[i], now);
    PROT.police.length = PROT.lineN = 0; PROT.lineUp = false;
  }
  function endProtest(phase) {
    if (!PROT.active) return;
    PROT.active = false;
    if (!PROT.storm) yours("lost");
    dropGateCommand(false);
    const flee = phase === "dispersed";
    PROT.storm = false; PROT.fleeAfter = false; PROT.endedAt = now();
    if (CBZ.protection && CBZ.protection.fallBack && PROT.breached) { try { CBZ.protection.fallBack(null); } catch (e) {} }
    if (CBZ.protection && CBZ.protection.giveGround) { try { CBZ.protection.giveGround(0); } catch (e) {} }
    if (CBZ.protection && CBZ.protection.setGateOverrun) { try { CBZ.protection.setGateOverrun(false); } catch (e) {} }
    if (PROT.mob && CBZ.mob) { CBZ.mob.disperse(PROT.mob, flee); PROT.mob = null; PROT.mobLine = null; }
    if (PROT.rival && CBZ.mob && (PROT.duel || PROT.rivalWho)) { CBZ.mob.disperse(PROT.rival, false); PROT.rival = null; }
    PROT.duel = null; streetShut(false);
    // home is AWAY from the gate: the flee point is on the gate side of them
    const o = gateOutN();
    for (let i = 0; i < PROT.members.length; i++) startDrift(PROT.members[i].ped, PROT.drifting, flee ? { x: PROT.at.x - o.x * 6, z: PROT.at.z - o.z * 6 } : gatePoint(), flee);
    penUse("protest", false);
    PROT.pen = null; PROT.breached = false;
    PROT.members.length = 0;
    for (let i = 0; i < PROT.police.length; i++) dropBody(PROT.police[i]);
    PROT.police.length = PROT.lineN = 0; PROT.lineUp = false;
    PROT.slots = null;
    PROT.cooldownUntil = now() + pace(0.8);
    emit("protest", { phase: phase || "end", size: PROT.size, at: PROT.at ? { x: PROT.at.x, z: PROT.at.z } : null });
    if (flee && !PROT.stormHow) news("Police break up the protest outside the White House.");
  }
  function disperseProtest() { endProtest("dispersed"); }
  /* THE GATE IS LOST. The crowd runs for the house, the guards who can still run
     are in front of its doors, and who goes in, what they look for and what they
     do with him is city/president_storm.js's (THE CROWD COMES IN). This file says
     what they came over, and what the country thinks of it afterwards. */
  // people died of what he did: how much of their anger is that
  function bloodNow() {
    const T = now(); let b = 0;
    for (let i = 0; i < WHY.length; i++) { const q = WHY[i]; if (/^dead$|^kill/.test(q.key) || /\b(killing|killed|dead|death|shot|bombing)\b/.test(q.what || "")) b += weighs(q, T); }
    return clamp(b, 0, 1);
  }
  function overHim() {
    const R = PROT.why || whyNow(), w = R ? R.what : "";
    if (R && R.key === "curfew") return "You locked us in our own homes! It's our turn now!";
    if (/war|bomb/.test(w)) return "Our kids are dying over there and you were sitting in here having dinner! You're done!";
    if (/arrest|raid|deport/.test(w)) return "You had people dragged out of their homes! Now it's your turn!";
    return w ? "This is about " + w + ". You wouldn't come out and talk to us, so we came in. You're done!" : "Here he is! He's not the President anymore!";
  }
  function breachGate() {
    if (PROT.breached) return;
    PROT.breached = true;
    PROT.lineAdv = false; PROT.lineFiring = false;
    const Pr = CBZ.protection, s = site(), gp = gatePoint(), ms = CBZ.mob ? CBZ.mob.get(PROT.mob) : null;
    if (Pr && Pr.setGateOverrun) { try { Pr.setGateOverrun(true); } catch (e) {} }
    if (CBZ.perimeter && CBZ.perimeter.breachPen) { try { CBZ.perimeter.breachPen("execmansion"); } catch (e) {} }
    if (!s || !gp || !CBZ.mob) return;
    const o = gateOutN(), sec = s.security || null, D = sec && sec.doors ? sec.doors : {}, F = (sec && sec.footprints) || [], R = PROT.why || whyNow();
    // the ground between the wall and the house, and the two doors they run for
    const doors = ["mansion", "wing"].filter(function (n) { return D[n]; }).map(function (n) { return { x: D[n].x, z: D[n].z, ox: -D[n].nx, oz: -D[n].nz, share: n === "mansion" ? 0.6 : 0.4, w: 0.4 }; });
    const r = s.rect, pad = 34; let x0 = gp.x - 30, x1 = gp.x + 30, z0 = gp.z - 4, z1 = gp.z + 4;
    for (let i = 0; i < F.length; i++) { x0 = Math.min(x0, F[i].minX - 4); x1 = Math.max(x1, F[i].maxX + 4); z0 = Math.min(z0, F[i].minZ); z1 = Math.max(z1, F[i].maxZ); }
    x0 = Math.max(r.minX, x0 - pad); x1 = Math.min(r.maxX, x1 + pad); z0 = Math.max(r.minZ, z0); z1 = Math.min(r.maxZ - 1.5, z1);
    if (doors.length) CBZ.mob.yard(PROT.mob, { x0: x0, x1: x1, z0: z0, z1: z1, doors: doors });
    if (Pr && Pr.fallBack && doors.length) { try { Pr.fallBack(doors, PROT.souls || PROT.size || 0); } catch (e) { console.error("[pub] fall back", e); } }
    const blood = bloodNow(), on = CBZ.presStorm && CBZ.presStorm.crowd && CBZ.presStorm.crowd({
      mob: PROT.mob, gate: { x: gp.x, z: gp.z, ox: o.x, oz: o.z }, what: R ? R.what : "you", blood: blood, arms: PROT.rifles | 0, taken: ms ? ms.arms | 0 : 0, anger: ms ? ms.anger : 0.9, line: overHim(), heard: PROT.heard, ended: stormEnds });
    // (his own people did not come to stand between a mob and a house)
    if (PROT.rival && CBZ.mob.get(PROT.rival)) { CBZ.mob.disperse(PROT.rival, true, { x: gp.x + o.x * 20, z: gp.z + o.z * 20 }); PROT.told.rivalEnd = true; }
    PROT.storm = !!on; if (!on && PROT.coup) setTimeout(function () { if (PROT.coup) stormEnds("empty", { killed: 0 }); }, 12000);      // (nobody in there to look for: the house is theirs)
    PROT.until = Math.max(PROT.until, now() + pace(0.8));
    if (Pr && Pr.alarm) { try { Pr.alarm(gp.x, gp.z, "breach: the crowd is through the gate"); } catch (e) {} }
    shock(-2); scandalUp(3);
    news("Protesters break through the police line and overrun the White House gate!");
    emit("protest", { phase: "breach", size: PROT.souls || PROT.size, at: { x: gp.x, z: gp.z } });
  }
  // what it leaves behind, whichever way it went
  function stormEnds(how, q) {
    PROT.storm = false; PROT.stormHow = how;
    if (how === "driven") { if (q.killed) why("stormdead", q.killed === 1 ? "a death in the White House" : "the dead in the White House", clamp(0.4 + q.killed * 0.06, 0, 1)); shock(-3); }
    else if (how === "empty") { shock(-4); why("ran", "the night you ran", 0.3); }
    else if (how === "hidden") shock(-2.5);
    // those who broke in and were shot at run; the others have had what they came for, or not, and walk home
    PROT.until = now() + sec(how === "driven" ? 1 : how === "killed" || how === "ousted" ? 45 : 14); PROT.fleeAfter = how === "driven";
    yours(how);
  }
  // it was yours: the one who sent them hears what came of it, once
  function yours(how) { const id = PROT.coup; if (!id) return; PROT.coup = null; if (CBZ.movement) pz(function () { CBZ.movement.over(how); }); }
  const CHANTS = {
    "NO CURFEW": "No curfew! No curfew!", "SOLDIERS OUT": "Soldiers out! Soldiers out!", "RESIGN": "Resign! Resign!",
    "WHERE IS THE MONEY": "Where's the money?", "NO DICTATOR": "No dictator! No dictator!", "BRING THEM HOME": "Bring them home!",
    "STOP THE CRACKDOWN": "Stop the crackdown!", "PROTECT US": "Protect us!", "ENOUGH": "Enough! Enough!",
    "LIFT THE CURFEW": "Lift the curfew!", "TROOPS OFF OUR STREETS": "Troops out! Troops out!", "FREE THEM ALL": "Free them all!",
    "NO KINGS": "No kings! No kings!", "END THE EMERGENCY": "End it now!", "NO NEW TAXES": "No new taxes!",
    "NO WAR": "No war! No war!", "NOT IN OUR NAME": "Not in our name!", "ENOUGH IS ENOUGH": "Enough is enough!",
    "NEVER AGAIN": "Never again!", "FOUR MORE YEARS": "Four more years!", "LAW AND ORDER": "Law and order!",
    "RELEASE THE FILES": "Release the files! Release the files!", "WHO ARE YOU HIDING?": "Who are you hiding?!",
    "NAME EVERY NAME": "Name every name!", "STOP THE COVER-UP": "Stop the cover-up!", "LOCK THEM ALL UP": "Lock them all up!",
    "STOP THE RAIDS": "Stop the raids! Stop the raids!", "SHUT THE CAMPS": "Shut down the camps!",
    "NO HUMAN IS ILLEGAL": "No human is illegal!", "DEPORT THEM ALL": "Deport them all!", "SEAL THE BORDER": "Seal the border!",
    "NO MORE BAILOUTS": "No more bailouts!", "TAX THE BILLIONAIRES": "Tax the billionaires!", "EAT THE RICH": "Eat the rich!",
    "JAIL WALL STREET": "Jail Wall Street!", "RENT IS ROBBERY": "Rent is robbery!",
    "COME AND TAKE IT": "Come and take it!", "HANDS OFF OUR GUNS": "Hands off our guns!", "DONT TREAD ON US": "Don't tread on us!",
    "NO POLICE STATE": "No police state!", "DELETE THE DATABASE": "Delete the database!", "FREE THE LEAKER": "Free the whistleblower!",
    "NO DRAFT": "No draft! Hell no, we won't go!", "END THE FOREVER WAR": "End the forever war!", "HELL NO WE WONT GO": "Hell no, we won't go!",
    "NO BLOOD FOR OIL": "No blood for oil!", "BLOOD ON YOUR HANDS": "Blood on your hands! Blood on your hands!",
    "MURDERER IN CHIEF": "Murderer in chief!", "STOP GASSING US": "Stop gassing us!", "TANKS OFF OUR STREETS": "Tanks off our streets!",
  };
  // the chant for a board: its own line, or the words said out loud with
  // the names still capitalised ("VOSS OUT" -> "Voss out!")
  function chantOf(sl) {
    sl = String(sl || "");
    if (CHANTS[sl]) return CHANTS[sl];
    const names = [presSurname(), landName()].filter(Boolean);
    const words = sl.toLowerCase().split(" ").map(function (w, i) {
      const up = w.toUpperCase();
      return i === 0 || names.indexOf(up) >= 0 || w === "i" ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    });
    return words.join(" ") + "!";
  }
  // THE MAN AT THE GATE, to his President: in person when he is standing
  // there, on the radio otherwise. Each thing once a crowd.
  function gateSays(key, line) {
    if (PROT.told[key] || !playerPres()) return;
    // (somebody is speaking to him: what is not a matter of seconds is said after that)
    if (!/^(furious|push|losing|leave|clash|bringing|stall|wallgone|down1|guns|shieldsgone)$/.test(key) && CBZ.presidentOffice && CBZ.presidentOffice.talking && (CBZ.presidentOffice.talking() || CBZ.presidentRings && CBZ.presidentRings.state().on)) return;
    PROT.told[key] = true;
    const c = PROT.captain, P = playerPos();
    if (c && !c.dead && !(c.ko > 0) && P && distXZ(P, c.pos.x, c.pos.z) < 26 && Math.abs((P.y || 0) - (c.pos.y || 0)) < 3) { say(c, line, "#cfe0ff", 3.6); return; }
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 4 }); } catch (e) {} }
  }
  /* THE CHIEF OF STAFF BRINGS IT TO HIM, once a crowd, when it turns ugly: with
     what would send them home and what would hold them. In the office he walks
     in with it; elsewhere on the grounds it is the telephone. */
  function people(n) { return n >= 20000 ? "tens of thousands of people" : n >= 2000 ? "about " + Math.round(n / 1000) + ",000 people" : n >= 200 ? "hundreds of people" : "people"; }
  function threeOf() {
    const two = PROT.duel && CBZ.standoff ? CBZ.standoff.ways() : null; if (two) return two;
    const S = CBZ.presidentStaff, give = { id: "give", label: undoOf(PROT.why || whyNow()).label, run: function () { giveIn(false); } }, out = { id: "out", label: "Go out", run: goOut };
    return [out, S && S.vpTask && !pz(function () { return S.vacant("vp"); }) ? { id: "vp", label: "Send VP", run: sendVp } : null, give].filter(Boolean);
  }
  function chiefSays(ms) {
    if (!playerPres() || PROT.told.chief || (PROT.duel && !PROT.duel.turned) || (CBZ.presidentShow && CBZ.presidentShow.state().ph) || ms.stage === "disperse" || PROT.speech || PROT.promised || (ms.mood !== "angry" && ms.mood !== "furious" && heavy() < 0.42)) return;
    const O = CBZ.presidentOffice, S = CBZ.presidentStaff, s = site(), P = playerPos();
    if (!O || !O.offer || !s || !s.rect || !P || P.x < s.rect.minX || P.x > s.rect.maxX || P.z < s.rect.minZ || P.z > s.rect.maxZ) return;
    PROT.told.chief = true;
    if (S && S.vacant && pz(function () { return S.vacant("chief"); })) return;             // nobody in that chair, nobody comes
    const R = PROT.why || whyNow(), a = O.audit ? pz(function () { return O.audit(); }) : null, who = S && S.person ? pz(function () { return S.person("chief"); }) : null;
    /* THREE THINGS HE CAN DO, and each costs him something: his own face at the racks, his deputy's (the country sees who did
       not come out), or what they came for, which somebody else wanted. More men is the captain's to ask for. */
    const turned = ms.mood === "angry" || ms.mood === "furious", line = "Sir, there are " + people(ms.size) + " at the gate protesting " + (R && R.what !== "you" ? R.what : "against you") + (turned ? ", and it's getting ugly." : ".") + (heavy() > 0.3 ? " Nobody's talked to them." : "") + " Somebody needs to.";
    const L3 = threeOf(), give = L3[L3.length - 1], out = L3[0];
    pz(function () {
      O.offer({ id: "crowd:" + Math.floor(PROT.startT * 1000), topic: "crowd", kind: "security", via: a && a.inOffice ? "aide" : "phone", urgent: true, expires: 90, who: { name: (who && who.name) || "Chief of Staff", role: "chief" },
        line: line, yes: give, no: out, speak: a && a.inOffice ? function (ped, done) { threeWays(ped, line, L3, done); } : undefined });
    });
  }
  // somebody in front of him asks, and there are three answers
  function threeWays(ped, line, L, done) {
    const UI = CBZ.campaignUI, D = ["left", "up", "right"]; let over = false; const fin = function (x) { if (!over) { over = true; done(x); } };
    const show = function (last) {
      if (!UI || !UI.say || !ped || ped.dead || !PROT.active) { fin(null); return; }
      let pr = null; try { pr = UI.say(ped.name, last || "", L.map(function (c, i) { return { id: c.id, label: c.label, dir: D[i] }; }), { actor: ped, cinematic: true, timeout: 20 }); } catch (e) { pr = null; }
      if (!pr || !pr.then) { fin(null); return; }
      pr.then(function (c) { const q = L.filter(function (o) { return o.id === c; })[0]; if (q && PROT.active) { pz(q.run); say(ped, q.reply ? q.reply : q.id === "out" ? "Then you should go now, sir. They're not going to wait long." : q.id === "vp" ? "Yes, sir. I'll tell him." : "Yes, sir. I'll put out a statement right now.", "#e8ecf4", 2.8); } fin(q ? q.id : null); });
    };
    if (CBZ.sayThen) CBZ.sayThen(ped, line, show); else show(line);
  }
  /* HE SAYS HE WILL COME OUT. They are told, and two of his men go down ahead of him and stand by the microphone. Three
     minutes: a President who was announced and does not come is worse than one who said nothing. */
  function goOut() {
    if (!PROT.active || !PROT.mob) return; PROT.promised = now() + sec(180); PROT.told.noshow = false;
    try { CBZ.mob.provoke(PROT.mob, -0.05, 0); } catch (e) {} gateSays("out", "I'll tell them you're coming, sir. Two of your agents are on their way down."); ahead();
  }
  // (he goes out without having said so: the moment he is on the drive they are on their way too)
  function onHisWay() {
    if (AHEAD.men.length || AHEAD.of === PROT.startT || !PROT.micAt) return; const s = site(), P = playerPos(), F = s && s.security && s.security.footprints; if (!F || !P || (P.y || 0) > 2 || CBZ.player.driving) return;
    const d = distXZ(P, PROT.micAt.x, PROT.micAt.z); if (d < 22 || d > 150 || P.x < s.rect.minX || P.x > s.rect.maxX || P.z < s.rect.minZ || F.some(function (f) { return P.x > f.minX - 1 && P.x < f.maxX + 1 && P.z > f.minZ - 1 && P.z < f.maxZ + 1; })) return;
    ahead();
  }
  const AHEAD = { men: [], at: 0, of: null };
  function gateSpot(side, back) { const m = PROT.micAt; if (!m) return null; const o = gateOutN(), t = { x: o.z, z: -o.x }; return { x: m.x - o.x * back + t.x * side, y: m.y || 0, z: m.z - o.z * back + t.z * side, face: m.face }; }
  function ahead() {
    const Pr = CBZ.protection, O = CBZ.presidentOffice, d = Pr && Pr.get ? pz(function () { return Pr.get("off_" + seatId()); }) : null, P = playerPos(); if (!d || !O || !O.toGate || !P || AHEAD.men.length) return;
    const L = d.memberPedRefs.filter(function (q) { return q && !q.dead && q.pos && !q._order && !q.rage && !(q.ko > 0) && q._protRole !== "shift-leader" && !q._secCar; });
    if (L.length < 4) return;                        // (never the last two beside him)
    L.sort(function (a, b) { return distXZ(P, a.pos.x, a.pos.z) - distXZ(P, b.pos.x, b.pos.z); });
    [L[L.length - 1], L[L.length - 2]].forEach(function (q, i) {
      const at = gateSpot(i ? 2.4 : -2.4, 0.9); if (!at) return; q._order = { kind: "ahead", t: 0 };
      if (O.toGate(q, at, { tag: "detail:ahead", speed: 2.6, done: function (ok) { if (ok && q.group) q.group.rotation.y = at.face; } })) AHEAD.men.push(q); else q._order = null;
    });
    AHEAD.at = now(); if (AHEAD.men.length) AHEAD.of = PROT.startT;
  }
  // back to him when he has been and gone, when it gets hot, or when he never came
  function tickAhead() {
    if (!AHEAD.men.length) return; const P = playerPos(), gp = gatePoint(), T = now(), ps = CBZ.protection && CBZ.protection.posture ? pz(function () { return CBZ.protection.posture("president"); }) : null;
    const been = gp && P && distXZ(P, gp.x, gp.z) < 16; if (been) AHEAD.was = true;
    if (PROT.active && !PROT.breached && !(ps && ps !== "normal" && ps.posture !== "normal") && T - AHEAD.at < sec(300) && !(AHEAD.was && !been && !PROT.speech)) return;
    for (const q of AHEAD.men) if (q && q._order && q._order.kind === "ahead") { q._order = null; if (CBZ.presidentOffice && CBZ.presidentOffice.walkCancel) CBZ.presidentOffice.walkCancel(q); }
    AHEAD.men.length = 0; AHEAD.was = false;
  }
  /* THE VICE PRESIDENT GOES OUT TO THEM: down the stairs, through the arch, to the microphone (president_staff.js walks him
     there and back). What he says is what he thinks of the man who sent him, and everybody on the avenue hears it. */
  function sendVp() { const S = CBZ.presidentStaff, r = S && S.vpTask ? pz(function () { return S.vpTask("street"); }) : null; if (r && r.ok) { PROT.vpOut = now() + sec(240); gateSays("vp", "The Vice President's on the way down to talk to them, sir."); } return r; }
  function vpSpot() { return PROT.active && PROT.mob && !PROT.breached && !PROT.speech ? gateSpot(0, 0.75) : null; }
  function vpSpeaks(p, mine, done) {
    PROT.vpOut = 0; if (!PROT.active || !PROT.mob || !CBZ.mob) { done(false); return; }
    const n = surname(p.name || "") || "the Vice President", L = mine ? ["Hi everybody. I'm the Vice President. The President asked me to come out here and listen to you.", "I hear you, and I'm going to go tell him exactly what you told me."] : ["Hi everybody. I'm the Vice President, and I'm on your side.", "You're right about this, and I've told him so myself."];
    const voice = function (l) { if (CBZ.speech && CBZ.speech.say) pz(function () { return CBZ.speech.say(p, l, { secs: 4.6, force: true, important: true, ear: 220, loud: true }); }); };
    voice(L[0]); setTimeout(function () {
      if (p.dead || !PROT.active || !PROT.mob) { done(false); return; } voice(L[1]);
      answered(0); if (CBZ.mob.lull) CBZ.mob.lull(PROT.mob, 120, { hush: 14 }); try { CBZ.mob.provoke(PROT.mob, mine ? -0.14 : -0.06, 0); CBZ.mob.react(mine ? "roar" : "cheer", PROT.mob); } catch (e) {}
      shock(mine ? -0.6 : -2.4); news(mine ? "Vice President " + n + " meets with protesters outside the White House in the President's place." : "Vice President " + n + " sides with protesters outside the White House.");
      setTimeout(function () { done(true, mine); }, 5200);
    }, 5400);
  }
  /* THE CAPTAIN ASKS, and there is a yes and a no to it: over the telephone, or to his face when he is standing there */
  function gateAsks(key, line, yes, no, fn) {
    if (PROT.told["q:" + key] || !playerPres()) return false;
    const O = CBZ.presidentOffice, c = PROT.captain, P = playerPos(); if (!O || !O.offer || !P) return false;
    if (c && !c.dead && distXZ(P, c.pos.x, c.pos.z) < 26) return false;         // (his verbs are on him)
    PROT.told["q:" + key] = true;
    return !!pz(function () { return O.offer({ id: "gate:" + key + ":" + Math.floor(PROT.startT * 1000), via: "phone", urgent: true, now: true, topic: "gate", kind: "security", expires: 45, who: { name: "The riot captain", role: "gate" }, line: line,
      yes: { label: yes, reply: "Yes, sir.", run: function () { fn(true); } }, no: { label: no, reply: "Understood.", run: function () { fn(false); } } }); });
  }
  // who is with them now, or on his way: while somebody speaks to them, nobody is keeping them waiting
  function theyHaveSomebody() { const T = CBZ.presidentMeet; return !!(PROT.speech || PROT.vpOut > now() || PROT.leadPed || T && T.expected && pz(function () { return T.expected("crowd"); })); }
  function tickUnheard(ms, T, dt) {
    if (!playerPres() || (ms.stage !== "rally" && ms.stage !== "confront")) return;
    onHisWay();
    if (PROT.promised) {
      if (T > PROT.promised) { PROT.promised = null; PROT.mute = Math.max(PROT.mute || 0, 400); try { CBZ.mob.provoke(PROT.mob, 0.12, 0); } catch (e) {} gateSays("noshow", "I told them you were coming, sir. They're still waiting for you."); news("Protesters were told the President would speak, but he never came out."); shock(-1); AHEAD.at = -1; AHEAD.of = null; }
      return;
    }
    if (theyHaveSomebody()) return;
    PROT.mute = (PROT.mute || 0) + dt; const h = heavy();
    // more of them, and you see them come
    for (let i = PROT.swelled || 0; i < SWELL.length && h >= SWELL[i][0]; i++) { PROT.swelled = i + 1; CBZ.mob.swell(PROT.mob, PROT.came * SWELL[i][1], 70); }
    if (h > 0) gateSays("asked", "They want to know if you're coming out, sir. There's a microphone set up at the gate.");
    if (h > 0.2) gateSays("more", "There are more of them every minute, sir. The whole road's full.");
    if (h > 0.62) gateSays("noword", "Nobody's told them anything, sir, and they're getting angry down here.");
    if (h > 0.3 && !PROT.told.newsMute) { PROT.told.newsMute = true; news("The President hasn't responded to protesters outside the White House."); }
    if (h > 0.75 && !PROT.told.newsMute2) { PROT.told.newsMute2 = true; news("Still no word from the President as the crowd outside the White House grows."); }
    if (h > 0.1 && (PROT.bled = (PROT.bled || 0) + dt) > 60) { PROT.bled = 0; shock(h > 0.5 ? -0.8 : -0.5); }
    if ((ms.mood === "angry" || ms.mood === "furious") && (PROT.angryT = (PROT.angryT || 0) + dt) > 14) gateAsks("gas", "They're throwing bottles at my officers, sir. Should we use tear gas?", "Use gas", "Hold the line", function (yes) { if (yes) gateOrder("gas"); });
  }
  /* THEY LEAN ON THEM: with the front rows pressed against it a rack rocks on its feet, toward the gate and back, with the
     weight that comes and goes behind it (city/mob.js tells it so: press 0..1, t its clock), the middle ones most. */
  function rackRock(press, t) {
    const PU = CBZ.pushables, pen = PROT.pen; if (!PU || !PU.lean || !pen) return; const gp = gatePoint();
    for (let i = 0; i < PEN.recs.length; i++) {
      const r = PEN.recs[i]; if (!r || r._over) continue; const u = (r.x - gp.x) * pen.along.x + (r.z - gp.z) * pen.along.z, mid = Math.max(0.25, 1 - Math.abs(u) / 18);
      const w = Math.sin(t * 1.9 + u * 0.35) * 0.5 + Math.sin(t * 3.7 + i * 2.1) * 0.3 + Math.sin(t * 9.1 + i * 1.3) * 0.12, a = press < 0.05 ? 0 : Math.max(0, press * mid * (0.13 + 0.17 * w));
      if (Math.abs(a - (r._rock || 0)) > 0.004) { r._rock = a; PU.lean(r, a, -pen.out.x, -pen.out.z); }
    }
  }
  // THE RACKS GO OVER as the ground behind them is lost, from the middle out
  function racksGo(lost) {
    const PU = CBZ.pushables, pen = PROT.pen || PEN.plan;
    if (!PU || !PU.tip || !pen || !PEN.recs.length) return;
    const gp = gatePoint();
    if (!gp) return;
    let nearest = lost * 7, pick = null;
    for (let i = 0; i < PEN.recs.length; i++) {
      const r = PEN.recs[i];
      if (!r || r._over) continue;
      const offset = Math.abs(((r.ux ?? r.x) - gp.x) * pen.along.x + ((r.uz ?? r.z) - gp.z) * pen.along.z);
      if (offset <= nearest) { pick = r; nearest = offset; }
    }
    if (pick) {
      const r = pick;
      r._over = true; r.flat = true; PROT.racks++; if (CBZ.mobNet && CBZ.mobNet.say) CBZ.mobNet.say(["racks", lost]);
      try { PU.tip(r, -pen.out.x, -pen.out.z); } catch (e) {}
      if (CBZ.sfxAt) { try { CBZ.sfxAt("metal_hit", r.x, r.z, { volume: 0.6 }); } catch (e) {} }
      return;                                             // one at a time: you see each of them go
    }
  }
  // Do not let the night clock clear an active assault. Once the front
  // steps back, the normal dispersal rules apply again.
  function holdingGate(ms) {
    return !!(ms && (ms.stage === "breach" || ms.stage === "inside" ||
      (ms.stage === "confront" && (ms.push > 0 || ms.give > 0)) ||
      (ms.stage === "rally" && ms.mood === "furious")));
  }
  // Respond to contact, never just attendance. The small reserve actually
  // has to cross the avenue. It cannot be called twice or after the rout.
  function gateResponse(ms, dt) {
    if (PROT.breached) return;
    const pushing = ms.stage === "confront" && ms.push > 0 && !ms.fighting;
    PROT.pressT = pushing ? PROT.pressT + dt : Math.max(0, PROT.pressT - dt * 3);
    PROT.reserveT = Math.max(0, PROT.reserveT - dt);
    if (!pushing || PROT.pressT < 2) return;
    const gp = gatePoint();
    if (!gp) return;
    const rank = ms.give >= 3.8 ? 2 : 1;
    if (rank > PROT.gateAlert) {
      PROT.gateAlert = rank;
      // Posture escalates only on a new event. No individual in the
      // crowd is marked as a target by an alarm.
      if (CBZ.protection && CBZ.protection.alarm) CBZ.protection.alarm(gp.x, gp.z,
        rank === 2 ? "attack at the White House gate" : "pressure on the White House barriers");
      emit("protest", { phase: rank === 2 ? "last-stand" : "contact", size: ms.size, at: gp });
    }
    if (PROT.reserve || PROT.reserveT > 0 || ms.give < 1.2 || ms.give >= 3.8 ||
        ms.push <= ms.hold || !PROT.mobLine || !CBZ.mob.reinforce || !CBZ.mob.lineOf) return;
    PROT.reserveT = 5;
    const line = CBZ.mob.lineOf(PROT.mob);
    if (!line || line.broken || line.officers >= 18 || line.there < line.officers / 2) return;
    const from = flankFor();
    if (!from) return;
    PROT.reserve = CBZ.mob.reinforce(PROT.mob, Math.min(8, 18 - line.officers), from);
    if (PROT.reserve) gateSays("reserve", "Last squad, go around the side! Close that gap in the middle!");
  }
  function tickCrowd(ms, T, dt) {
    const M = CBZ.mob, id = PROT.mob;
    // what they are heading for: the country's anger and the weight of the reason, read once a second
    PROT.tempT -= dt;
    if (PROT.tempT <= 0 && ms.stage !== "disperse") {
      PROT.tempT = 1;
      if (!PROT.duel) M.temper(id, PROT.coup ? { top: 1, rise: 0.012 } : { top: boils(), rise: boilsAt() });
      const R = whyNow();
      if (R && !PROT.duel && !causeOf(PROT.why) && PROT.why && R.key !== PROT.why.key && R.key !== "crisis") {
        // something new has happened while they stood here: it is on the boards within the minute
        PROT.why = R; PROT.slogans = slogansNow();
        M.setSlogans(id, PROT.slogans, PROT.slogans.map(chantOf));
        news("Protesters outside the White House are getting angrier over " + R.what + ".");
      }
      if (!PROT.duel && !PROT.why || (R && PROT.why && !causeOf(PROT.why) && PROT.why.key !== R.key && !WHY.some(function (q) { return q.key === PROT.why.key; }))) PROT.why = R;
      // the dead among them who were killed by his people, or by him (somebody
      // run over by a car on the way here is a sad thing, not a reason)
      const dead = ms.slain | 0;
      if (dead > PROT.dead) {
        const n = dead - PROT.dead; PROT.dead = dead; ORD.gatedead = T;
        why("dead", dead === 1 ? "a death at the gate" : "the dead at the gate", clamp(0.45 + dead * 0.08, 0, 1));
        M.provoke(id, Math.min(0.2, n * 0.05), 0);
      }
    }
    const what = PROT.why ? PROT.why.what : "you", lost = M.ground(id);
    PROT.souls = ms.size;
    gateResponse(ms, dt);
    for (const n of [1500, 20000]) if (!PROT.duel && ms.size >= n && ms.total > n && !PROT.told["n" + n] && ms.total !== ms.size) {
      PROT.told["n" + n] = true;
      news(n === 1500 ? "Thousands protest outside the White House" + (what === "you" ? "" : " over " + what) : "Tens of thousands protest outside the White House");
    }
    const facing = PROT.duel && !PROT.duel.turned;                 // (it is each other they are looking at: city/standoff.js)
    if (!facing) gateGuard(ms, dt);
    if (!facing && (ms.stage === "rally" || ms.stage === "confront")) {
      if (ms.mood === "angry" || ms.mood === "furious") {
        gateSays("angry", "Sir, it's the gate. They're pushing on the barricades and throwing things. They're angry about " + what + ".");
        if (!PROT.told.newsAngry) { PROT.told.newsAngry = true; news("Protesters throw bottles at officers outside the White House."); }
      } else if (PROT.told.angry && ms.mood === "calm") gateSays("ease", "They're calming down, sir. They're backing away from the barricades.");
      if (ms.mood === "furious") {
        PROT.furyT += dt; if (CBZ.presStorm && CBZ.presStorm.ready) CBZ.presStorm.ready();
        { const lo = M.lineOf ? M.lineOf(id) : null, n = gateMen().on + (lo && !lo.broken ? lo.officers : 0); gateSays("furious", "Sir, they've stopped listening to us. If they rush the gate, I've got " + words(n) + " officers here to stop them."); }
      } else PROT.furyT = Math.max(0, PROT.furyT - dt);
      if (ms.stage === "confront" && ms.push > 0 && !ms.fighting) {
        if (!PROT.told.pushNews) { PROT.told.pushNews = true; news("Protesters are pushing on the barricades outside the White House."); }
        gateSays("push", "They're on the barricades! They're pushing through!");
        if (ms.give > 2.2) gateSays("losing", "We're getting pushed back! I need more people on this gate, now!");
        if (ms.give > 3.8) gateSays("leave", "Get the President out! The car's out front and the helicopter's on the pad. Go!");
      }
    }
    const lo = PROT.lineAdv && M.lineOf ? M.lineOf(id) : null;
    if (lo && lo.stalled) { PROT.lineAdv = false; gateSays("stall", "We can't move them, sir. There are too many of them, and they're not scared of us."); }
    if (ms.cleared && !PROT.told.cleared) {
      PROT.told.cleared = true; PROT.lineAdv = false;
      // the street is empty tonight. They remember who emptied it
      why("cleared", "the people beaten off the street", 0.55); shock(-1.2);
      news("Police clear protesters from outside the White House.");
    }
    if (facing) { onHisWay(); if (!PROT.duel.pick && !theyHaveSomebody()) PROT.mute = (PROT.mute || 0) + dt; }
    else { tickUnheard(ms, T, dt); chiefSays(ms); }
    if (PROT.duel) { CBZ.standoff.tick(ms, T, dt); if (!PROT.active) return; } else tickRivals(ms, dt);
    if (lost > 0.3 && ms.stage === "confront" && ms.push > 0) racksGo(lost);
    if (CBZ.perimeter && CBZ.perimeter.yieldPen) CBZ.perimeter.yieldPen("execmansion", lost);
    if (CBZ.protection && CBZ.protection.giveGround) CBZ.protection.giveGround(lost);
    /* THEY HAVE RIFLES. What was carried out of the army's own magazine, or sold to them off a lorry (src/frontier/rising.js),
       comes up under the coats: a minute at the racks like any other crowd, and then the front of it shoots. A line of police
       with shields does not stand against that. They go through the gate armed, and room by room (president_storm.js). */
    const RI = CBZ.frontier && CBZ.frontier.rising, guns = PROT.breached ? 0 : Math.max(PROT.arms | 0, RI ? RI.armed(0) : 0);
    if (guns >= 24 && !PROT.rifles && ms.stage !== "disperse" && !(PROT.arms && ms.size < ms.total * 0.7) && (PROT.rifleT += dt) > (ms.stage === "confront" ? 14 : 34)) {
      PROT.rifles = Math.min(40, guns); const gp = gatePoint(), line = M.lineOf ? M.lineOf(id) : null;
      news("Shots fired outside the White House. Some protesters have military rifles."); gateSays("rifles", "They've got rifles! Get him downstairs!"); shock(-3);
      if (gp && CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(gp.x, gp.z, 1.6); } catch (e) {} }
      const front = M.promoteStormers ? M.promoteStormers(id, 6, gp ? { x: gp.x, z: gp.z, r: 40 } : null) : [], cop = PROT.captain && !PROT.captain.dead ? PROT.captain : null;
      front.forEach(function (p, k) { p.armed = true; p.weapon = k % 2 ? "AK-47" : "Rifle"; p.ammo = 240; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} } if (cop) { p.controlled = false; p.rage = cop; p.state = "fight"; } });
      if (line && line.id != null && M.breakLine) M.breakLine(line.id); if (!PROT.arms) RI.spent(0, 0.6);
    }
    if (!PROT.breached && (ms.stage === "breach" || ms.stage === "inside")) breachGate();
  }
  /* IT IS STILL THERE WHEN HE COMES BACK. All of this lived in this page's memory: after every Continue the same President was a
     new one to his own gate, whoever stood there was gone, and two others, drawn by lot, stood in their place. What is at the
     gate is kept with the life: who they are (city/mob.js save: the same people on the same spots), what they have been told,
     which of them he chose, how long it is till they go home, and everything the street holds against him. */
  const PLAIN = { told: 1, why: 1, slogans: 1, lead: 1, at: 1, duel: 1 };
  function gateSave() {
    if (PEND) return PEND;
    const p = {}, M = CBZ.mob;
    for (const k in PROT) { const v = PROT[k], t = typeof v; if (v === null || t === "number" && isFinite(v) || t === "string" || t === "boolean" || PLAIN[k] && v) p[k] = v; }
    p.rivalWho = PROT.rivalWho ? PROT.rivalWho.id : null;
    const on = PROT.active && !!M && !!PROT.mob, a = on ? M.save(PROT.mob) : null, b = on && PROT.rival ? M.save(PROT.rival) : null, K = PROT.captain;
    return JSON.parse(JSON.stringify({ v: 1, p: p, a: a, b: b, captain: K && !K.dead ? K.name : null, why: WHY, crisis: CRIS, orders: ORD, next: CBZ.standoff ? CBZ.standoff.keepNext() : null,
      diary: Object.keys(APP.state).slice(-40).map(function (id) { const s = APP.state[id]; return [id, s.phase === "live" ? "done" : s.phase, s.reminded ? 1 : 0]; }), extra: APP.extra.filter(function (q) { return q.t1 > now(); }) }));
  }
  let PEND = null, pendN = 0, seenByCard = false;
  function gateLoad(v) {
    resetAll(); if (CBZ.mob) CBZ.mob.dropAll();
    Object.assign(PROT, { mob: null, mobLine: null, rival: null, duel: null, why: null, told: {}, tookT: null, cooldownUntil: -1, lastEval: 0, crisisFor: null });
    for (const k in ORD) delete ORD[k];
    PEND = v && v.v === 1 ? v : null; pendN = 0;
  }
  // (false: whose house it is, is not read yet)
  function gatePut(who) {
    const v = PEND; if (who !== v.p.pres && ++pendN < 12) return false;
    PEND = null; if (who !== v.p.pres) return true;
    Object.assign(ORD, v.orders); CRIS.id = v.crisis.id; CRIS.how = v.crisis.how; WHY.length = 0; v.why.forEach(function (q) { WHY.push(q); });
    if (CBZ.standoff) CBZ.standoff.keepNext(v.next, who);
    v.diary.forEach(function (q) { APP.state[q[0]] = { phase: q[1] === "prep" ? "pending" : q[1], reminded: !!q[2] }; }); APP.extra = v.extra || [];
    const p = v.p, on = p.active && v.a; Object.assign(PROT, p, { active: false, mob: null, mobLine: null, rival: null, breached: false, storm: false, lineAdv: false, lineFiring: false, rivalWho: p.rivalWho && CBZ.causes ? CBZ.causes.get(p.rivalWho) : null, lastEval: 0 });
    const pen = on && CBZ.mob && gatePoint() ? penUse("protest", true) || penPlan() : null; if (!pen) { if (p.active) PROT.endedAt = now(); return true; }
    PROT.pen = pen; PROT.slots = null; PROT.mob = CBZ.mob.restore(v.a, { bar: gateBar() }); PROT.rival = v.b ? CBZ.mob.restore(v.b) : null;
    if (!PROT.mob) { penUse("protest", false); PROT.duel = null; PROT.endedAt = now(); return true; }
    PROT.active = true; PROT.copsOf = PROT.mob; PROT.mobLine = CBZ.mob.lineOf(PROT.mob) ? p.mobLine : null;
    streetShut(true, true); buildGateCommand(pen); if (PROT.captain && v.captain) PROT.captain.name = v.captain;
    return true;
  }
  const kept = CBZ.cityKeep ? CBZ.cityKeep("gate", gateSave) : function () {};
  // (the card stays up till it is known whether anybody stands out there, and they stand there)
  (CBZ.cardWaits = CBZ.cardWaits || []).push(function () { return inCity() && !seenByCard && !!site() && !(CBZ.net && CBZ.net.noSim && CBZ.net.noSim()); });
  function tickProtest(dt) {
    const T = now(), C = current();
    streetClear(dt);
    // (carpenters: the doors of the house hang straight again half a day after it was stormed)
    if (CBZ.mob && CBZ.mob.broken && CBZ.mob.broken()) { if (PROT.breached || PROT.storm || !PROT.mendT) PROT.mendT = T + pace(0.5); else if (T > PROT.mendT) { CBZ.mob.mendDoors(); PROT.mendT = 0; } }
    // a new President starts with nobody dead at his gate and one open controversy
    const who = C.kind === "vacant" ? null : C.kind + ":" + (C.sid || C.name || "");
    if (PEND && !gatePut(who)) return;
    seenByCard = true;
    if (who !== PROT.pres) {
      const was = PROT.pres; PROT.pres = who; PROT.tookT = T;
      if (was) WHY.length = 0;
      CRIS.id = null; CRIS.how = null; PROT.endedAt = null;
    }
    if (PROT.active) {
      if (C.kind === "vacant" && !PROT.storm && !PROT.breached) { endProtest("end"); return; }
      tickAhead();
      const ms = PROT.mob && CBZ.mob ? CBZ.mob.get(PROT.mob) : null;
      const holding = !PROT.breached && holdingGate(ms);
      if (PROT.storm) PROT.until = Math.max(PROT.until, T + sec(5));                  // they are in the house: nobody looks at the time
      if (!holding && !PROT.breached && curfewLive() && isNight() && policeLineWanted().want) { endProtest("dispersed"); return; }
      if (PROT.mob && !ms) { if (PROT.duel && CBZ.standoff.heir()) return; PROT.mob = null; endProtest("end"); return; }
      // people go home when they have said it. Angry people do not look at the time
      // (nor do people who are still waiting for somebody to come out)
      if (!holding && T >= PROT.until && !(ms && (ms.mood === "angry" || ms.mood === "furious" || heavy() > 0.12) && !PROT.breached)) { endProtest(PROT.fleeAfter ? "dispersed" : "end"); return; }
      if (!holding && isNight() && ms && !PROT.breached) { endProtest("end"); return; }      // it is late, and they are not that angry
      if (!PROT.breached && !(ms && (ms.stage === "breach" || ms.stage === "inside"))) fillProtest(false);
      if (ms) { tickCrowd(ms, T, dt); return; }            // the crowd chants for itself
      PROT.chantT -= dt;
      if (PROT.chantT <= 0 && PROT.members.length) {
        PROT.chantT = 5 + Math.random() * 3;
        const m = PROT.members[(Math.random() * PROT.members.length) | 0];
        const sl = PROT.slogans[(Math.random() * PROT.slogans.length) | 0];
        say(m.ped, chantOf(sl), "#ffb4a8", 2.8);
        for (let i = 0; i < PROT.members.length; i++) if (Math.random() < 0.5) hype(PROT.members[i].ped, 2.4);
      }
      return;
    }
    // does one form?
    if (!CBZ.cardUp && T - PROT.lastEval < sec(2)) return;
    PROT.lastEval = T;
    if (C.kind === "vacant") return;
    const a = anger(), h = clockHour(T);
    // two crowds who want the opposite of each other, whether or not anybody is angry at him (city/standoff.js)
    if (CBZ.standoff && (playerPres() || nearGate(520)) && CBZ.standoff.due(T, h)) return;
    if (T < PROT.cooldownUntil) return;
    const R = whyNow(), first = PROT.endedAt == null, owed = R && /^owed:/.test(R.key) ? WHY.filter(function (q) { return q.key === R.key; })[0] : null;
    if ((a < 0.3 && !owed) || h <= 7 || h >= 22) return;      // (people he made a promise to come however well the rest of the country likes him)
    if (!R) return;                                        // nobody comes about nothing
    if (first && R.key === "crisis" && playerPres() && CBZ.standoff && CBZ.standoff.soon(T, h)) return;
    // they came, they were heard or they were not: the same people do not come
    // back for the same thing the same hour, unless the country is past patience
    const waited = R.key === "crisis" && PROT.crisisFor !== PROT.tookT;      // (what he inherited: those people have not been here yet, two others had the street)
    const fresh = R.t != null && (first || R.t > PROT.endedAt - pace(0.4) || !!(owed && !owed.came)) || waited;
    if (owed) owed.came = true;
    if (!first && !fresh && a < 0.6 && T - PROT.endedAt < pace(3)) return;
    if (R.key === "crisis") PROT.crisisFor = PROT.tookT;
    startProtest(null, false, { why: R, here: first && T - PROT.tookT < sec(12) });
  }
  const nearGate = function (r) { const p = playerPos(), q = gatePoint(); return !!(p && q) && distXZ(p, q.x, q.z) < r; };
  /* WHAT HIS CHIEF OF STAFF TELLS HIM ON THE FIRST MORNING: the news, whoever is really outside his gate, and the press. */
  function firstBrief() {
    const B = (crisis() || {}).chiefBrief, SO = CBZ.standoff; if (!B) return "";
    const two = PROT.active && PROT.duel && SO && SO.on() ? SO.names() : null;
    const out = two && two[0] && two[1] ? "And you've got two crowds at the gate already, the " + two[0].low + " and the " + two[1].low + ". They can't stand each other, and the police are trying to keep them apart." : PROT.active ? PROT.duel ? "" : B.crowd : SO && SO.soon(now(), clockHour(now())) ? "And we've got two crowds getting together downtown. They can't stand each other, and it looks like they're both coming here." : "";
    return [B.news, out, B.press].filter(Boolean).join(" ");
  }

  // ============================================================
  //  §8  THE STATE ON THE STREET — checkpoints, corner pairs, roadblocks
  // ============================================================
  function postCop(x, z, fx, fz, tag, from) {      // (from: where he comes out of sight from, if whoever asks knows a better place than the street behind)
    if (!CBZ.citySpawnCop || owned() >= BUDGET) return null;
    let sx = x, sz = z;
    if (!spawnSafe(x, z, false)) {
      const stg = from && from() || entryFor(x, z, false);
      if (!stg) return null;              // never pop a cop visibly in camera view
      sx = stg.x; sz = stg.z;
    }
    let c = null;
    if (CBZ.citySpawnCop.ready && !CBZ.citySpawnCop.ready(false)) return undefined;      // (one is being got ready: ask again)
    try { c = CBZ.citySpawnCop(sx, sz, false); } catch (e) { c = null; }
    if (!c) return null;
    if (c.pos && c.pos.set) c.pos.set(sx, CBZ.floorAt ? CBZ.floorAt(sx, sz) : 0, sz);
    const spec = { x: x, z: z, fx: fx, fz: fz, relaxed: true, kind: "checkpoint", tag: tag, job: "police officer" };
    if (CBZ.cityPostStand) { try { c._post = CBZ.cityPostStand(c, spec) || c._post; } catch (e) {} }
    if (!c._post) c._post = { x: x, z: z, fx: fx, fz: fz, mount: null, mountT: 0, relaxed: true };
    if (c.group) c.group.rotation.y = Math.atan2(fx, fz);
    c._presPublic = true; c._isCop = true; c._iOnly = true;
    return c;
  }
  function postSoldier(x, z, face, tag, H) {      // (H: whoever asks again keeps it with the post: city/occupy.js cityPostSoon. undefined: he is being made)
    if (!CBZ.cityPostNpc || owned() >= BUDGET) return null;
    let sx = x, sz = z, walk = false;
    if (!spawnSafe(x, z, false)) {
      const stg = entryFor(x, z, false);
      if (!stg) return null;              // never pop a soldier visibly in camera view
      sx = stg.x; sz = stg.z; walk = true;
    }
    let p = null;
    try {
      const o = {
        job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Rifle",
        aggr: 0.35, pin: !walk, face: face, src: tag, pose: walk ? null : "foldarms", allowVisibleSpawn: true,
      };
      p = H && CBZ.cityPostSoon ? CBZ.cityPostSoon(H, sx, sz, o) : CBZ.cityPostNpc(sx, sz, o);
      if (!p && H && H.J) return undefined;
    } catch (e) { p = null; }
    if (p) {
      p.organization = "military"; p._presPublic = true; p._iOnly = true;
      if (walk) { p._pubWalk = { x: x, z: z, face: face, t: 0, prop: null }; WALKING.push(p); }
    }
    return p;
  }
  /* A BODY STANDS DOWN, it does not blink out. A cop is stood down into
     police.js's own walk off duty (giveUp: back to the precinct, off the
     world under CBZ.bodyMayLeave); anybody else walks off through
     systems/leave.js. `now` only when the world itself is going. */
  function dropBody(b, now) {
    if (!b || b.dead) return;
    if (b._isCop) {
      if (CBZ.cityPostRelease) { try { CBZ.cityPostRelease(b, "stand-down"); } catch (e) {} }
      b._post = null;
      if (!now) { b.giveUp = true; b._presPublic = false; return; }
      if (b.group && b.group.parent) b.group.parent.remove(b.group);
      const L = CBZ.cityCops; if (L) { const i = L.indexOf(b); if (i >= 0) L.splice(i, 1); }
      return;
    }
    if (now || !CBZ.leave) unpost(b); else walkOff(b);
  }
  function walkOff(b) {
    if (!b || b.dead) return;
    b._pubWalk = null;
    if (b._pubProp) lowerProp(b); else setPose(b, null);
    CBZ.leave.go(b, { tag: "prespublic", remove: unpost });
  }
  function makeCruiser(x, z, heading) {
    if (!CBZ.cityMakeCar || !CBZ.cityCruiserModel) return null;
    let c = null;
    try { c = CBZ.cityMakeCar(x, z, heading, false, CBZ.cityCruiserModel(), 0); } catch (e) { c = null; }
    if (!c) return null;
    if (CBZ.cityMarkCruiser) { try { CBZ.cityMarkCruiser(c); } catch (e) {} }
    c.ai = false; c.v = 0; c.baseV = 0; c.road = null; c.parked = true; c._presPublic = true;
    return c;
  }
  // a patrol car that is done here stands where it is until nobody can see it go
  function dropCar(c, now) {
    if (!c) return;
    const P = CBZ.player;
    if (c.stolen || c.wrecked || c.dead || (P && P._vehicle === c)) return;       // it is somebody's now
    if (!now) { CBZ.unseen(c.group, function () { dropCar(c, true); }); return; }
    const L = CBZ.cityCars; if (L) { const i = L.indexOf(c); if (i >= 0) L.splice(i, 1); }
    if (c.group && c.group.parent) c.group.parent.remove(c.group);
  }
  function cones(grp, pts) {
    for (let i = 0; i < pts.length; i++) {
      const m = new THREE.Mesh(CBZ.propModel("cone"), CBZ.propMaterial());
      m.position.set(pts[i][0], CBZ.floorAt ? CBZ.floorAt(pts[i][0], pts[i][1]) : 0, pts[i][1]);
      grp.add(m);
    }
  }
  function roads() {
    const A = CBZ.city && CBZ.city.arena;
    return (A && A.roads) || (CBZ.city && CBZ.city.roads) || [];
  }
  function segEnds(r) {
    const h = (r.len || 0) / 2;
    return r.vertical ? [{ x: r.x, z: r.z - h }, { x: r.x, z: r.z + h }] : [{ x: r.x - h, z: r.z }, { x: r.x + h, z: r.z }];
  }
  function nearestOnSeg(r, px, pz) {
    const h = (r.len || 0) / 2;
    if (r.vertical) return { x: r.x, z: clamp(pz, r.z - h, r.z + h) };
    return { x: clamp(px, r.x - h, r.x + h), z: r.z };
  }
  // Keep arrivals on the deployment itself. Dropping the checkpoint or
  // resetting the world cancels unfilled posts. postCop/postSoldier check
  // visibility again at arrival and walk in from cover when necessary.
  function staffPost(it, make) {
    if (CBZ.isMobileDevice && !CBZ.cardUp) {
      (it.arrivals || (it.arrivals = [])).push(make);
    } else {
      const body = make();
      if (body) it.bodies.push(body);
    }
  }
  function staffNext() {
    if (CBZ.cityImpactAt != null && CBZ.cityImpactAt === CBZ.now) return;
    for (const it of CONS.items) {
      if (!it.arrivals || !it.arrivals.length) continue;
      const make = it.arrivals[0], body = make(make.H || (make.H = {}));
      if (body === undefined) return;                  // (he is being made)
      it.arrivals.shift();
      if (body) it.bodies.push(body);
      return;
    }
  }
  // a checkpoint across a road near the player
  function buildCheckpoint(r, pt, tag) {
    const root = arenaRoot(); if (!root) return null;
    const grp = new THREE.Group(); root.add(grp);
    const ax = r.vertical ? 0 : 1, az = r.vertical ? 1 : 0;          // along the road
    const nx = r.vertical ? 1 : 0, nz = r.vertical ? 0 : 1;          // across it
    const hw = ((r.w != null ? r.w : 18) / 2);
    const pts = [];
    for (let i = 0; i < 5; i++) { const off = -hw * 0.6 + i * (hw * 1.2 / 4); pts.push([pt.x + nx * off - ax * 6, pt.z + nz * off - az * 6]); }
    cones(grp, pts);
    const it = { kind: tag, x: pt.x, z: pt.z, group: grp, bodies: [], cars: [] };
    const car = makeCruiser(pt.x + nx * (hw - 2.5) + ax * 3, pt.z + nz * (hw - 2.5) + az * 3, Math.atan2(nx, nz) + 0.5);
    if (car) it.cars.push(car);
    staffPost(it, () => postCop(pt.x + nx * 1.5 - ax * 3.5, pt.z + nz * 1.5 - az * 3.5, -ax, -az, "prespublic:" + tag));
    staffPost(it, () => postCop(pt.x - nx * 1.8 - ax * 3.0, pt.z - nz * 1.8 - az * 3.0, -ax, -az, "prespublic:" + tag));
    return it;
  }
  function dropItem(it, now) {
    const cols = it.cols || [], gone = function () {
      if (it.group && it.group.parent) it.group.parent.remove(it.group);
      for (const c of cols) uncol(c); if (cols.length) dirtyCols();
    };
    if (now || !it.group) gone(); else CBZ.unseen(it.group, gone);
    for (let i = 0; i < it.bodies.length; i++) dropBody(it.bodies[i], now);
    for (let i = 0; i < (it.cars || []).length; i++) dropCar(it.cars[i], now);
    it.bodies = []; it.cars = []; it.cols = [];
  }
  function roadPoints(P, minD, maxD, max, sep, salt) {
    const R = roads(), out = [];
    const cand = [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      if (!r || !isFinite(r.x) || !isFinite(r.z) || !(r.len > 20)) continue;
      if (Math.abs(r.x - P.x) > maxD + r.len && Math.abs(r.z - P.z) > maxD + r.len) continue;
      const q = nearestOnSeg(r, P.x, P.z);
      const d = Math.hypot(q.x - P.x, q.z - P.z);
      // step along the road so the point is not right under his feet
      if (d < minD) {
        const h = (r.len || 0) / 2, along = minD + 10;
        if (r.vertical) { const z = q.z + (q.z >= P.z ? along : -along); if (Math.abs(z - r.z) > h) continue; q.z = z; }
        else { const x = q.x + (q.x >= P.x ? along : -along); if (Math.abs(x - r.x) > h) continue; q.x = x; }
      }
      const d2 = Math.hypot(q.x - P.x, q.z - P.z);
      if (d2 < minD || d2 > maxD) continue;
      cand.push({ r: r, p: q, k: h01(Math.round(q.x / 10), Math.round(q.z / 10), salt) });
    }
    cand.sort(function (a, b) { return a.k - b.k; });
    for (let i = 0; i < cand.length && out.length < max; i++) {
      let ok = true;
      for (let j = 0; j < out.length; j++) if (Math.hypot(out[j].p.x - cand[i].p.x, out[j].p.z - cand[i].p.z) < sep) { ok = false; break; }
      if (ok) out.push(cand[i]);
    }
    return out;
  }
  function cornerPoints(P, max, salt) {
    const R = roads(), cand = [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      if (!r || !(r.len > 20)) continue;
      const E = segEnds(r), hw = (r.w != null ? r.w : 18) / 2 + 2.2;
      for (let e = 0; e < 2; e++) {
        const d = Math.hypot(E[e].x - P.x, E[e].z - P.z);
        if (d < 35 || d > 130) continue;
        const sx = h01(E[e].x, E[e].z, salt) < 0.5 ? -1 : 1, sz = h01(E[e].z, E[e].x, salt + 1) < 0.5 ? -1 : 1;
        cand.push({ x: E[e].x + sx * hw, z: E[e].z + sz * hw, road: E[e], k: h01(Math.round(E[e].x), Math.round(E[e].z), salt + 2) });
      }
    }
    cand.sort(function (a, b) { return a.k - b.k; });
    const out = [];
    for (let i = 0; i < cand.length && out.length < max; i++) {
      let ok = true;
      for (let j = 0; j < out.length; j++) if (Math.hypot(out[j].x - cand[i].x, out[j].z - cand[i].z) < 40) { ok = false; break; }
      if (ok) out.push(cand[i]);
    }
    return out;
  }
  function pairAt(pt, soldiers, tag) {
    const it = { kind: tag, x: pt.x, z: pt.z, group: null, bodies: [], cars: [] };
    const fx = pt.road.x - pt.x, fz = pt.road.z - pt.z, L = Math.hypot(fx, fz) || 1;
    const face = Math.atan2(fx / L, fz / L);
    for (let i = 0; i < 2; i++) {
      const ox = Math.cos(face) * (i ? 0.7 : -0.7), oz = -Math.sin(face) * (i ? 0.7 : -0.7);
      staffPost(it, (H) => soldiers ? postSoldier(pt.x + ox, pt.z + oz, face, "prespublic:" + tag, H) : postCop(pt.x + ox, pt.z + oz, fx / L, fz / L, "prespublic:" + tag));
    }
    return it;
  }
  function approachRoadblock() {
    const s = site(); if (!s) return null;
    const gp = gatePoint();
    let pt = { x: gp.x, z: gp.z + 40 }, rr = { vertical: true, x: gp.x, z: gp.z + 40, w: 18, len: 80 };
    const R = s.roads || [];
    let best = null, bd = Infinity;
    for (let i = 0; i < R.length; i++) {
      const r = R[i]; if (!r || !isFinite(r.x)) continue;
      const q = nearestOnSeg(r, gp.x, gp.z), d = Math.hypot(q.x - gp.x, q.z - gp.z);
      if (d < bd) { bd = d; best = r; }
    }
    if (best && bd < 20) {
      if (best.vertical) { const sg = best.z >= gp.z ? 1 : -1; pt = { x: best.x, z: gp.z + sg * 40 }; }
      else { const sg = best.x >= gp.x ? 1 : -1; pt = { x: gp.x + sg * 40, z: best.z }; }
      rr = best;
    }
    return { pt: pt, road: rr };
  }
  function buildLockdown() {
    const gp = gatePoint(); if (!gp) return null;
    const rb = approachRoadblock();
    if (!spawnSafe(rb.pt.x, rb.pt.z, false)) return null;   // never pop a roadblock in view
    const it = buildCheckpoint(rb.road, rb.pt, "lockdown");
    if (!it) return null;
    // two cruisers nose to nose across the lane: a roadblock, not a watch post
    const r = rb.road, nx = r.vertical ? 1 : 0, nz = r.vertical ? 0 : 1;
    const car2 = makeCruiser(rb.pt.x - nx * 3, rb.pt.z - nz * 3, Math.atan2(nx, nz) - 0.5);
    if (car2) it.cars.push(car2);
    for (const sx of [-1, 1]) for (const k of [0, 1]) {
      staffPost(it, (H) => postSoldier(gp.x + sx * (13.4 + k * 1.6), gp.z + 1.6, 0, "prespublic:lockdown-gate", H));
    }
    return it;
  }
  function tickConsequences(dt) {
    CONS.t -= dt;
    if (CONS.t > 0) return;
    CONS.t = 3;
    const P = playerPos();
    const Pl = CBZ.player;
    const want = {};
    const hasSeat = current().kind === "player";
    if (P && !(Pl && Pl._aircraft)) {
      if (hasSeat && curfewLive() && isNight()) want.curfew = true;
      const d = deployments();
      if (hasSeat && d.surge) want.surge = true;
      if (hasSeat && d.martial && Math.hypot(d.martial.at.x - P.x, d.martial.at.z - P.z) > 120) want.martial = true;
      const gp = gatePoint();
      if (lockdown().active && gp && distXZ(P, gp.x, gp.z) < 300) want.lockdown = true;
    }
    // drop what is no longer wanted, or what he has left behind
    for (let i = CONS.items.length - 1; i >= 0; i--) {
      const it = CONS.items[i];
      const far = P ? distXZ(P, it.x, it.z) > (it.kind === "lockdown" ? 360 : 230) : true;
      if (!want[it.kind] || far) { dropItem(it); CONS.items.splice(i, 1); }
    }
    function count(kind) { let n = 0; for (let i = 0; i < CONS.items.length; i++) if (CONS.items[i].kind === kind) n++; return n; }
    if (want.lockdown && !count("lockdown")) { const it = buildLockdown(); if (it) CONS.items.push(it); }
    if (want.curfew && count("curfew") < 2 && owned() < BUDGET - 3) {
      const pts = roadPoints(P, 55, 150, 2 - count("curfew"), 70, 0x5d1);
      for (let i = 0; i < pts.length; i++) {
        let clash = false;
        for (let j = 0; j < CONS.items.length; j++) if (Math.hypot(CONS.items[j].x - pts[i].p.x, CONS.items[j].z - pts[i].p.z) < 60) clash = true;
        if (clash || !spawnSafe(pts[i].p.x, pts[i].p.z, false)) continue;
        const it = buildCheckpoint(pts[i].r, pts[i].p, "curfew");
        if (it) CONS.items.push(it);
      }
    }
    for (const kind of ["surge", "martial"]) {
      if (!want[kind] || count(kind) >= 2 || owned() > BUDGET - 2) continue;
      const pts = cornerPoints(P, 2 - count(kind), kind === "surge" ? 0x5d2 : 0x5d3);
      for (let i = 0; i < pts.length; i++) {
        let clash = false;
        for (let j = 0; j < CONS.items.length; j++) if (Math.hypot(CONS.items[j].x - pts[i].x, CONS.items[j].z - pts[i].z) < 30) clash = true;
        if (clash || !spawnSafe(pts[i].x, pts[i].z, false)) continue;
        CONS.items.push(pairAt(pts[i], kind === "martial", kind));
      }
    }
  }

  // ============================================================
  //  §9  DEATH, PANIC, EVACUATION
  // ============================================================
  /* OFF THE STAGE ON HIS OWN LEGS. An NPC President under fire is got out of there by
     his people (city/brain_protection.js has the body man's hands on him, the rest
     round the two of them): away from the shot, over ground that is open, and back
     behind his desk once he is out of everybody's sight. */
  const OUT = { ped: null, x: 0, z: 0, t: 0 };
  function getOut(ped, at) {
    const PR = CBZ.protection, p = ped && ped.pos;
    if (!p || ped.dead || !PR || !PR.order || (p.y || 0) > 1.2 || !CBZ.queryCollidersInto) return false;
    const base = at && (at.x || at.z) ? Math.atan2(p.x - at.x, p.z - at.z) : (ped.group ? ped.group.rotation.y : 0) + Math.PI, hit = [];
    let best = null, bs = 0;
    for (let i = 0; i < 9; i++) {
      const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35, sx = Math.sin(a), sz = Math.cos(a);
      let d = 2;
      for (; d < 46; d += 2.5) {
        const x = p.x + sx * d, z = p.z + sz * d;
        hit.length = 0;
        if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) break;
        CBZ.queryCollidersInto(x, z, 1.4, hit);
        if (hit.some(function (c) { return x > c.minX - 0.6 && x < c.maxX + 0.6 && z > c.minZ - 0.6 && z < c.maxZ + 0.6 && (c.y0 == null || (c.y0 < 1.6 && c.y1 > 0.35)); })) break;
      }
      const s = d - Math.abs(i) * 1.2;
      if (s > bs) { bs = s; best = { x: p.x + sx * Math.max(1, d - 3), z: p.z + sz * Math.max(1, d - 3) }; }
    }
    if (!best || bs < 9) return false;
    OUT.ped = ped; OUT.x = best.x; OUT.z = best.z; OUT.t = 0;
    ped.staffPost = null; ped.controlled = true; ped.state = "walk"; ped.path = null;
    return true;
  }
  function tickOut(dt) {
    const q = OUT.ped, PR = CBZ.protection;
    OUT.t += dt;
    if (!q || q.dead || !NPCP.away || !PR) { OUT.ped = null; return; }
    if (OUT.t > 16 || (OUT.t > 3 && PR.offstage && PR.offstage(q.pos.x, q.pos.z, q.pos.y || 0, false))) { OUT.ped = null; PR.release(q); q.speed = 0; npcHome(); return; }
    // (down where he stands for a second first, with a man over him)
    if (OUT.t < 1.1) { PR.order(q, q.pos.x, q.pos.z, 0.4, null); return; }
    q.state = "walk";
    PR.order(q, OUT.x, OUT.z, distXZ(q.pos, OUT.x, OUT.z) > 1.5 ? 3.9 : 1.2, null);
  }
  function evacuate(why, from) {
    const L = APP.live;
    const P = CBZ.player;
    if (L) {
      const st = L.stage;
      if (L.item.kind === "speech") {
        if (st) panicAll(st.x, st.z);
        if (L.who === "player" && P && P.pos && onBalcony(P.pos)) movePlayer(B.inside.x, B.inside.y + 0.02, B.inside.z, Math.PI);
        if (L.who === "npc" && L.npcPlaced) { L.npcPlaced = false; if (!getOut(L.ped || NPCP.ped, from)) npcHome(); }
      }
      endLive("panic", "evacuate");
      return true;
    }
    if (P && P.pos && onBalcony(P.pos) && playerPres()) { movePlayer(B.inside.x, B.inside.y + 0.02, B.inside.z, Math.PI); return true; }
    return false;
  }
  function onPresidentDown(ev) {
    const at = ev && ev.at ? ev.at : null;
    const L = APP.live;
    if (L && L.item.kind === "speech") {
      const st = L.stage;
      panicAll(at ? at.x : st.x, at ? at.z : st.z);
      NPCP.away = false;                      // the body stays where it fell
      endLive("panic", "assassinated");
    } else if (L) {
      endLive("cancel", "assassinated");
    }
    if (PROT.active && at && !PROT.breached && distXZ(at, PROT.at.x, PROT.at.z) < 200) endProtest("dispersed");      // (the people who did it do not run from it)
  }

  // ============================================================
  //  §10  THE TICK
  // ============================================================
  let T4 = 0, builtArena = null;
  function resetAll() {
    if (APP.live) { try { endLive("cancel", "reset"); } catch (e) {} }
    crowdRelease(false);
    for (let i = 0; i < PANIC.length; i++) unpost(PANIC[i].ped);
    PANIC.length = 0;
    for (let i = 0; i < CROWD.drifting.length; i++) unpost(CROWD.drifting[i].ped);
    CROWD.drifting.length = 0;
    releaseProtestBodies(true);
    for (let i = 0; i < PROT.drifting.length; i++) unpost(PROT.drifting[i].ped);
    PROT.drifting.length = 0;
    if (CBZ.presStorm && CBZ.presStorm.stop && CBZ.presStorm.crowdOn()) CBZ.presStorm.stop();
    PROT.active = false; PROT.pen = null; PROT.breached = false; PROT.storm = false; PROT.stormHow = null; PROT.fleeAfter = false; PROT.endedAt = null; PROT.pres = null;
    WHY.length = 0; CRIS.id = null; CRIS.how = null;
    if (CBZ.protection && CBZ.protection.setGateOverrun) { try { CBZ.protection.setGateOverrun(false); } catch (e) {} }
    if (CBZ.protection && CBZ.protection.giveGround) { try { CBZ.protection.giveGround(0); } catch (e) {} }
    penReset();
    for (let i = 0; i < CONS.items.length; i++) dropItem(CONS.items[i], true);
    CONS.items.length = 0;
    dropRally(true);
    for (const s of Object.values(APP.state)) if (s.pin) clearAppearancePin(s);
    APP.state = {}; APP.extra = []; APP.live = null;
    NPCP.away = false; NPCP.ped = null;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.788, function (dt) {
    if (!inCity()) return;
    { const v = kept(); if (v !== undefined) { gateLoad(v); seenByCard = false; T4 = 0; } }
    if (CBZ.cardUp === 1) { seenByCard = false; T4 = 0; }
    // a rebuilt world: everything we held pointed into the old one
    if (builtArena !== CBZ.govComplexes) {
      if (builtArena) { resetAll(); teardownBalcony(); }
      builtArena = CBZ.govComplexes;
    }
    staffNext();
    T4 -= dt;
    tickCrowdPoses(dt);
    if (WALKING.length) tickWalkIn(dt);
    if (PANIC.length) tickPanic(dt);
    if (OUT.ped) tickOut(dt);
    if (APP.live) tickLive(dt);
    if (T4 > 0) return;
    const step = 0.25 - T4;
    T4 = 0.25;
    if (!site()) return;
    buildBalcony();
    wireZones();
    wireBus();
    wireGate();
    tickGear(step);
    tickCallOut();
    tickDiary(step);
    if (CROWD.stage) crowdFill(false);
    tickProtest(step);
    if (CBZ.presidentShow && playerPres()) CBZ.presidentShow.tick(step, PROT.active && PROT.mob && CBZ.mob ? CBZ.mob.get(PROT.mob) : null);
    tickDrift(CROWD.drifting, step);
    tickDrift(PROT.drifting, step);
    if (CBZ.cityImpactAt == null || CBZ.cityImpactAt !== CBZ.now) tickConsequences(step);
    else CONS.t -= step;
  });

  // ============================================================
  //  §11  PUBLIC
  // ============================================================
  function nowAppearance() {
    const L = APP.live;
    if (!L) return null;
    const it = L.item;
    return { id: it.id, kind: it.kind, place: Object.assign({}, it.place), t0: it.t0, t1: it.t1, who: L.who,
      speaking: !!(L.sp && (L.sp.started || L.who === "npc") && L.sp.phase !== "done") };
  }
  function crowdRead() {
    let s = 0, p = 0;
    for (let i = 0; i < CROWD.members.length; i++) { const m = CROWD.members[i]; if (m.ped.dead) continue; if (m.role === "pro") p++; else s++; }
    if (!CROWD.members.length && CROWD.stage) { s = CROWD.supporters; p = CROWD.protesters; }
    return { size: s + p, supporters: s, protesters: p };
  }
  function balconyRead() {
    if (!B.group) buildBalcony();
    if (!B.group) return null;
    return { x: B.stand.x, y: B.deckY, z: B.stand.z, inside: { x: B.inside.x, y: B.inside.y, z: B.inside.z } };
  }
  function protestsRead() {
    return PROT.active && PROT.at ? [{ x: PROT.at.x, z: PROT.at.z, size: PROT.mob ? PROT.souls : PROT.size, mob: PROT.mob || null }] : [];
  }

  CBZ.presidentPublic = {
    pen: penUse, racks: racksGo,             // (another player's crowd at the gate: net/netcrowd.js)
    schedule: schedule,
    now: nowAppearance,
    crowd: crowdRead,
    balcony: balconyRead,
    // what the Chief needs who brings him out to look at them (city/president_show.js)
    // what city/standoff.js works with: this file's gate, its ledger, its clock and the voices round it
    _gate: { prot: PROT, gear: GEAR, now: now, sec: sec, home: playerPres, peace: keepPeace, curfew: curfewLive, crisis: crisis, nation: nation, chantOf: chantOf, pen: penPlan, start: function (o) { return startProtest(null, false, o); }, end: endProtest, across: acrossFrom, came: function (id, n, A, what) { theirsAndHis(id, n, false, A, what); },
      gateTurn: function () { const p = PROT.pen || penPlan(); return { at: { x: p.at.x, z: p.at.z }, face: p.face, aspect: 1.35, bow: penBow(p), bar: gateBar() }; }, heavy: heavy, answered: function () { answered(0); }, order: gateOrder, says: gateSays, asks: gateAsks, say: say,
      act: function (kind) { return polAct(kind, null); }, scandal: scandalUp, shock: shock, why: why, gassed: function () { ORD.gategas = now(); why("gas", "the tear gas at the gate", 0.35); } },
    _show: { prot: PROT, move: movePlayer, onBalcony: onBalcony, heavy: heavy, threeWays: threeWays, ways: threeOf, step: function () { const O = CBZ.presidentOffice; return O && O.frontStep ? O.frontStep("mansion") : null; } },
    protests: protestsRead, places: buildPlaces,
    evacuate: evacuate,
    crisis: crisis, firstBrief: firstBrief,
    onCrisisAct: onCrisisAct,
    recentGateForce: recentGateForce,
    gateOrder: gateOrder, acrossFrom: acrossFrom, theirsAndHis: theirsAndHis,
    // giving them what they came for; the one who speaks for them (city/president_meet.js)
    crowdGive: function () { return PROT.active ? giveIn(false) : { ok: false, line: "" }; },
    askLeader: askLeader, vpSpot: vpSpot, vpSpeaks: vpSpeaks, crowdLeader: crowdLeader, crowdLeaderBody: crowdLeaderBody, crowdLeaderBack: crowdLeaderBack, crowdLeaderTold: crowdLeaderTold,
    crisisAnswered: function () { const C = crisis(); return !!(C && C.id === CRIS.id && CRIS.how); },
    // THE PROPS AND THE ROAR ARE SHARED (city/mob.js, city/address.js): a
    // marcher's sign, a supporter's flag, the placard and cheer poses, the
    // card the sign is lettered on, and the speech crowd's answer.
    props: { sign: giveSign, flag: giveFlag, bigFlag: bigFlag, BIG: BIG, torch: giveTorch, torchParts: torchParts, bullhorn: giveBullhorn, lower: lowerProp, hype: hype, pose: setPose, signMats: signMats, signTex: signTex, placard: PLACARD, placardGeo: placardGeo },
    react: function (kind) { if (CROWD.members.length) react(kind === "boo" ? "boo" : "cheer", false); return CROWD.members.length; },
    _setCrisis: function (id) { _crisisOverride = id || null; return crisis(); },
    _startGateSpeech: beginGateSpeech,
    _chooseGate: function (idx) {
      const gs = PROT.speech;
      if (!gs || !gs.beats || !gs.beats[gs.i]) return false;
      const b = gs.beats[gs.i];
      if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
      applyGateChoice(b[["a", "b", "c"][idx | 0]] || b.a);
      return true;
    },
    // harness/test hooks only, not part of the public contract
    _startNow: function (kind) {
      if (!site()) return null;
      buildBalcony();
      if (APP.live) endLive("cancel", "harness");
      kind = kind || "speech";
      const T = now();
      let place = null;
      if (kind === "speech") place = balconyPlace();
      else { const PL = buildPlaces(); place = PL.visits[0] || PL.rallies[0] || null; }
      if (!place) return null;
      const it = { id: "pa:hook:" + (++APP.seq), kind: kind, place: place, t0: T, t1: T + sec(80), hour0: +clockHour(T).toFixed(2) };
      if (kind !== "speech") { const r = routeTo(place); if (r) it.route = r; }
      APP.extra.push(it);
      stateOf(it).reminded = true;
      startLive(it, true);
      const L = APP.live;
      if (L && kind === "speech") {
        if (L.who === "player") movePlayer(B.stand.x, B.deckY + 0.02, B.stand.z, 0, true);
        else if (L.ped) { npcTo(L.ped, B.stand.x, B.deckY, B.stand.z, 0); L.npcPlaced = true; }
      }
      return it.id;
    },
    _speechBeat: function (choiceIndex) {
      const L = APP.live;
      if (!L || !L.sp) return false;
      if (L.who === "npc") { L.sp.t = 0; tickNpcSpeech(L, 0); return true; }
      if (!L.sp.started) { beginPlayerSpeech(L); return true; }
      if (L.sp.awaiting && CBZ.campaignUI && CBZ.campaignUI.choose) { CBZ.campaignUI.choose((choiceIndex | 0) ? "b" : "a"); return true; }
      if (L.sp.phase === "react") { L.sp.t = 0; return true; }
      return false;
    },
    // a crowd at the gate now, for a reason another file owns (the President
    // game's own unrest, city/president_game.js); the cooldown still holds
    protest: function (size, what, key, w) {
      if (PROT.active || (PROT.cooldownUntil != null && now() < PROT.cooldownUntil)) return false;
      if (key && what) why(key, what, w || 0.45);                  // (they remember it like anything else he did)
      return startProtest(size != null ? size : null, true, what ? { why: { key: key || "game", what: what, w: w || 0.4, t: now() } } : null);
    },
    // what the street holds against him, heaviest first: [{key, what, w}]
    why: function () { const T = now(); return WHY.map(function (q) { return { key: q.key, what: q.what, w: +weighs(q, T).toFixed(2) }; }).filter(function (q) { return q.w > 0; }).sort(function (a, b) { return b.w - a.w; }); },
    because: function (key, what, w) { return !!why(key, what, w); },
    _protestNow: function (size) {
      if (PROT.active) endProtest("end");
      PROT.cooldownUntil = -1;
      return startProtest(size != null ? size : 14, true, { here: true });
    },
    _stormGate: function () {
      if (!site()) return false;
      if (!PROT.active) {
        PROT.cooldownUntil = -1;
        startProtest(14, true, { here: true });
      }
      if (!PROT.active) return false;
      if (PROT.mob && CBZ.mob) {
        try { if (CBZ.mob.setAnger) CBZ.mob.setAnger(PROT.mob, Math.max(0.85, PROT.anger || 0.85)); } catch (e) {}
        try { if (CBZ.mob.confront) CBZ.mob.confront(PROT.mob); } catch (e) {}
      }
      breachGate();
      return true;
    },
    _state: function () { return { app: APP, crowd: CROWD, prot: PROT, cons: CONS, balcony: B, owned: owned() }; },
    _reset: resetAll,
  };
})();
