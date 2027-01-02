/* ============================================================
   city/holler_told.js: WHAT IS WRITTEN ABOUT WHAT HAS HAPPENED. (city/holler.js is the feed it is written on)

   A story comes from the news desk (city/newsroom.js CBZ.news.on). The first to tell it is somebody who was standing there: a real ped,
   his face, his clothes, a picture from where he stood. The next have a door in that town and are awake (city/folks.js), the nearest
   first; the shop across the street speaks as the shop, if it was not itself the one that was hit; then the crews, the police of the
   town, News One, whoever rules a country. Where nobody stood, nobody was there.

   WHAT HE DID is on it within half a minute (deed): a killing, a robbery, a car with somebody in it, a crash, a bomb. It is told by those
   who could see him, awake and with no wall between; by what he had on, mask or no mask, and by his name only when one of them knows him
   and he showed his face. Whoever does it where nobody stands reads nothing about it.
   LOAD: after holler.js, newsroom.js, aerial.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, H = CBZ && CBZ.holler; if (!H || CBZ.hollerTold) return;
  const g = CBZ.game || (CBZ.game = {}), hyp = Math.hypot, F = CBZ.folks, I = H._, by = F.of, add = H.add, later = I.later, crewNear = I.crewNear, post = I.post;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, h01 = function (s) { return (F.h32(s) % 9973) / 9973; }, cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  const N = function () { return CBZ.news; }, L = function () { return CBZ.phoneApps && CBZ.phoneApps.land; }, P = function () { return CBZ.player; }, FQ = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : CBZ.presLand || null; }, clock = I.clock, B = I.B, ruler = function () { return F.rules(); }, mine = function () { return CBZ.worldIsMine ? CBZ.worldIsMine() !== false : true; };
  let SEQ = 0; const under = function (p, a, x, o) { return p && post(p.id) ? add(a, x, Object.assign({ re: p.id, at: p.at }, o)) : null; };
  const said = []; function line(a, s) { let q = a.filter(function (x) { return said.indexOf(x) < 0; }); if (!q.length) q = a; const x = q[Math.floor(h01(s + "|" + ++SEQ) * q.length) % q.length]; said.push(x); if (said.length > 60) said.shift(); return x; }
  const yourName = function () { const n = by("you").name; return n === "You" ? by("you").handle : n; };

  // ---- somebody who was there
  const sees = function (p) { return I.fit(p) && p.name.indexOf(" ") > 0 && (p.band == null || p.band === "adult") && !p._protUnit && !(CBZ.isProtectedActor && CBZ.isProtectedActor(p)) && !B().bl[F.id(p)]; };
  function witness(at, r, not) { let b = null, bd = r || 65; if (!at) return null; for (const p of CBZ.cityPeds || []) { if (!sees(p) || not && not.indexOf(F.id(p)) >= 0) continue; const d = hyp(p.pos.x - at.x, p.pos.z - at.z); if (d < bd) { bd = d; b = p; } } return b ? F.id(b) : null; }
  function shopBy(at, not) { const A = CBZ.city && CBZ.city.arena; let b = null, bd = 90; if (at) for (const l of A && A.shopLots || []) { const q = l && l.building, v = q && q.vendor; if (!q || !q.name || l.demolished || q.collapsed || v && v.dead) continue; const d = hyp(l.cx - at.x, l.cz - at.z); if (d < bd) { bd = d; b = l; } } return b && F.open(by(F.shop(b))) ? F.shop(b) : null; }
  // one of the town who is up, the nearest of a handful; where no town is, anybody who is; no people at all: a name
  function resident(town, used, at) { const t = town ? townKey(town) : null; return F.someone(t, at, used) || F.someone(null, null, used) || (function () { for (const p of CBZ.cityPeds || []) if (sees(p) && !(used && used.indexOf(F.id(p)) >= 0) && Math.random() < 0.3) return F.id(p); const n = safe(function () { return CBZ.cityMintName(Math.random, Math.random() < 0.5 ? "f" : "m"); }, null); return "p:" + (n || "Rosa Lind"); })(); }
  function townKey(n) { if (F.pop(n)) return n; const f = FQ(); if (f && f.places) for (const p of f.places) if (F.town(p[0]) === n) return p[0]; return n; }

  /* ---- WHAT IS SAID. there: by who stood there. heard: by the town. {p} the place, {w} how he looked, {c} the car, {n} dead, {a}/{b} who against
     whom. A line with a hole nobody can fill is not used; and nobody has a brother in it whom the world does not have */
  const SAY = {
    robbery: { there: ["Somebody's robbing the store across the street right now.", "Somebody just ran out of the store {w}. The owner's still yelling.", "I was in line when he pointed a gun at the cashier. I'm still shaking.", "He came out {w} and just walked away. WALKED.", "All I wanted was a pack of gum. Now I have to talk to the cops."], heard: ["Another robbery in {p}. This is why I don't keep cash in the register.", "Does anybody know if everyone in there's okay?", "Third robbery around here lately. When is somebody going to do something?", "I just locked my door for the first time all year.", "In {p}? I was in that store yesterday!"], shop: ["That was right next door to us. We're fine and we're open.", "We heard it through the wall. We're closing for an hour."] },
    shots: { there: ["There's shooting in {p}. I'm on the floor.", "That was NOT a car backfiring.", "Somebody's lying in the road and nobody's helping them.", "He went right past me {w}. He wasn't even running.", "I heard at least six shots."], heard: ["They're saying {n} people are dead. I walk past there every day.", "Keep your kids inside.", "Who was it? Does anybody know?", "And tomorrow everybody's just going to act like nothing happened.", "I heard the shots from my bed. In {p}."], shop: ["We're closed today because of what's happening outside. Please stay away.", "Everybody in here's on the floor. We're all okay."] },
    chase: { there: ["Three cop cars just flew down my street.", "They're chasing a {c} car. It just took that corner on two wheels.", "He's driving better than all of the cops.", "I saw which way he went and I'm not saying anything."], heard: ["What's going on in {p}? I've been hearing sirens for ten minutes.", "My money's on the guy they're chasing.", "Somebody's going to get run over because of this."], shop: ["If you're the one they're chasing, we have a back door. Kidding. Please don't."] },
    away: { there: ["They lost him. The cops are just standing around now."], heard: ["They lost him?? This is what my taxes pay for?", "I can't decide if I'm mad he got away or impressed.", "So he's still out there. Great. Lock your doors, {p}."] },
    arrest: { there: ["They've got somebody in handcuffs on the ground in {p}."], heard: ["Wow, they actually caught somebody.", "He'll be out by Friday. Watch.", "Good. That's one less to worry about in {p}."] },
    escape: { heard: ["Somebody just escaped from prison. How does that even happen?", "There's an escaped prisoner out there and I'm home alone. Cool.", "Lock your car. Lock your house. Lock everything."] },
    fire: { there: ["There's a huge fire in {p}. I can feel the heat from across the street.", "The smoke's blowing right down my street."], heard: ["I can see the fire from here.", "Did everybody get out? Does anyone know?", "If anyone's near the fire, people need water and blankets."], shop: ["If you had to evacuate, come by. We've got free water."] },
    blast: { there: ["That was a bomb. My ears are still ringing.", "I was standing RIGHT there. I don't know how I'm okay."], heard: ["Did anyone else hear that? Stuff fell off my shelves.", "What was that in {p}??", "{n} dead. I had to turn the news off."] },
    strike: { there: ["Those jets were so low I could read the numbers on them."], heard: ["They're bombing {p}. Who would order that?", "If you've got a basement, sleep in it tonight.", "I know people there. I KNOW people there."] },
    nuke: { heard: ["The sky looks wrong. Everybody get inside.", "Is this really happening?", "I've been calling everybody I know. Only six picked up."] },
    war: { heard: ["So {a} and {b} are at war now. Did anybody ask us?", "Fill up your car today. Gas is going to be insane tomorrow.", "It's about time somebody stood up to {b}.", "{a} and {b} are at war and I don't even know what it's about.", "The people who start these wars never have to fight in them."] },
    peace: { heard: ["The war's over!!", "The war's over. So what was the point of it?", "The war's over and drinks are on me tonight."] },
    pact: { heard: ["{a} and {b} are friends now. Give it a week.", "Good. Maybe now they can spend that money on us."] },
    cold: { heard: ["So {a} isn't even talking to {b} anymore. Great.", "And guess who's going to pay for it. Us, at the store."] },
    threat: { heard: ["{a} wants {b} to pay them off. We had a kid like that at school.", "If you pay them once they'll never stop asking.", "They fight and we're the ones who pay for it."] },
    turf: { there: ["There's a new gang hanging around in {p}. I don't like it."], heard: ["A different gang took over {p} last night. Be careful out there.", "Same protection money, just a different guy collecting it.", "There's new gang graffiti all over the neighborhood."], shop: ["The new guys are already going around asking shops for money."] },
    politics: { heard: ["Wait, did anybody even vote for that?", "I'd like to see one of them live on my paycheck for a week.", "At least they're being honest about it, I guess.", "New guy, same garbage."] },
    quake: { there: ["Did anybody else feel that earthquake?"], heard: ["Whoa. Did everybody feel that?", "My lamp's still swinging."] },
    wave: { there: ["The ocean just pulled way out. RUN."], heard: ["Get to high ground. Do NOT stop to take pictures."] },
    cars: { heard: ["This is why I don't own a car.", "Lock your doors at red lights. I keep telling people."] },
    crash: { there: ["Two cars just smashed into each other in {p}, right on the corner.", "I've been saying for years that somebody's going to get killed at that intersection."], heard: ["That intersection AGAIN.", "How do you even hit a tree? It wasn't moving."] },
    sport: { heard: ["I had money on the other guy.", "That was the best fight I've seen all year.", "That fight was rigged. Look at his face."] },
    death: { heard: ["Wait, he's DEAD? He was on the news yesterday.", "Can the next one please just be boring?"] },
  };
  // whoever rules says his piece: who began it, and who has it done to him
  const RULER = { war: [["{b} had plenty of chances to fix this. They didn't.", "We expect this to be over quickly."], ["{a} has made the worst mistake in its history.", "We didn't start this, but we're going to finish it."]], peace: [["Our troops are coming home. Enough people have died."], ["We've signed a peace agreement. Now let's bring everyone home."]], pact: [["We trust {b} to keep its word, and we'll keep ours."], ["Today {a} became our friend."]], cold: [["{b} knows exactly why we did this."], ["We'll be fine without {a}."]], threat: [["{b} knows what it needs to do to fix this."], ["We heard what {a} said. We'll respond soon."]] };
  const KNOWS = ["That was {y}. I'm 100% sure.", "{y} again.", "Say what you want about {y}, at least he doesn't hide.", "I follow {y} and I'm not proud of it.", "Can somebody please arrest {y} already?"];
  const POLICE = ["If you were in {p} and saw what happened, please call us.", "Officers are on the scene in {p}. Please avoid the area.", "We're looking for one man{v}. If you see him, don't approach him. Call us."];
  function kindOf(s) {
    const t = (s.h + " " + (s.sub || "")).toLowerCase(), k = s.look;
    if (s.casualties) return /explosion|blast|bomb/.test(t) ? "blast" : /crash/.test(t) ? "crash" : /^fire| fire\b/.test(t) ? "fire" : "shots";
    if (/nuclear|nuke/.test(t)) return "nuke"; if (/airstrike|missile|bombs|air raid/.test(t)) return "strike"; if (/declares war|at war with|go to war with|goes to war/.test(t)) return /salt|crew|district|gang/.test(t) && k === "turf" || k === "turf" ? "turf" : "war";
    if (/ceasefire|wins the war|stop fighting|war .* is over|make peace/.test(t)) return "peace"; if (/ends its pact|stops its trade/.test(t)) return "cold"; if (/ threatens |to be left alone/.test(t)) return "threat"; if (/pact|allies|allied|trade with|trades with|trade from today/.test(t)) return "pact";
    if (/gets away|lost him/.test(t)) return "away"; if (/chase|manhunt|looking for|on the run/.test(t)) return "chase"; if (/robbed|held up|smash and grab|cracked open|robbery/.test(t)) return "robbery"; if (/breaks out|broken out|escape/.test(t)) return "escape"; if (/arrested|convicted/.test(t)) return "arrest";
    if (/explosion|blast|bombing/.test(t)) return "blast"; if (/^fire| fire |burning/.test(t) || k === "fire") return "fire"; if (/collapse|buildings down/.test(t)) return "blast"; if (/quake/.test(t)) return "quake"; if (/tsunami/.test(t)) return "wave";
    if (/crash|killed on the roads/.test(t)) return "crash"; if (/shooting|gunfight|shots|killing|murder|\d+ dead|\b(?:one|two|three|four|five|six|seven|eight|nine|ten) dead|shot dead|beaten to death|open fire|opens fire/.test(t)) return "shots"; if (/ is dead$/.test(s.h.toLowerCase())) return "death"; if (/falls to|hold \d+ of/.test(t) || k === "turf") return "turf"; if (s.cat === "SPORT") return "sport";
    return /politic|nation|election|city hall|border|justice/i.test(s.cat || "") || k === "politics" ? "politics" : null;
  }
  /* ---- HIS OWN DEEDS, SEEN ---- {H} He, {h} he, {m} him, {i} his; {w} what he had on, {W} the same as a sentence; {g} shot or killed; {d} which way he went */
  const SAW = {
    kill: ["{H} just {g} somebody on the street in {p}. {H} was {w}.", "Somebody's dead in {p}. The person who did it was {w}.", "I saw {m} do it. {W}. {H} didn't even run.", "{H} {g} somebody and then just walked away like nothing happened. {W}."],
    robbery: ["{H} robbed the place while I was standing in line. {H} was {w}.", "I just got caught in the middle of a robbery. {W}.", "{H} took the money and said \"have a nice day.\" {W}, if anybody's looking.", "{H} made us all put our hands up. {H} was {w} and really calm about it."],
    carjack: ["{H} just dragged somebody out of their car in {p}. {W}.", "I just watched somebody get carjacked. {H} was {w}.", "People are getting carjacked in {p} now. {W}. Lock your doors."],
    runover: ["Somebody just got run over in {p}. The driver was {w}.", "{H} didn't even hit the brakes. {W}, I saw {m} through the windshield."],
    crash: ["{H} just crashed into everything on the street. {W}, and there's not a scratch on {m}.", "It was a {c} car, I'm positive. The driver was {w}.", "I heard the crash and ran outside. The driver was {w}."],
    blast: ["I saw {m} run away right before it blew up. {W}.", "All our windows are blown out. The person who did it was {w}."],
    fire: ["{H} set it on fire and just stood there watching. {W}.", "That fire wasn't an accident. I saw somebody. {H} was {w}."],
    cruiser: ["{H} just stole a POLICE CAR. With the lights on. {W}.", "Somebody in {p} just stole a cop car, lol. {H} was {w}."],
  };
  const ALSO = ["{H} went {d}.", "{H} went {d}. I'm not following.", "Now {h}'s in a {c} car.", "I made eye contact with {m} and immediately looked away.", "Everybody just froze. I called 911.", "I was standing right next to {m} like a minute before."];
  const KNOWN = ["That was {y}. I've met {m}.", "I know {m}. That was {y}.", "I know that face. That was {y}."];
  const HISWAR = ["{y} signs a piece of paper and other people have to go fight.", "Did {y} ask anybody before doing this?", "It's about time. I'm with {y} on this one.", "So who's going to fight it? Not {y}.", "{y} just started a war and I'm sitting here folding laundry."];
  const AS = { kill: "shots", robbery: "robbery", carjack: "cars", runover: "crash", crash: "crash", blast: "blast", fire: "fire", cruiser: "chase" }, WORSE = { kill: 6, blast: 7, robbery: 5, fire: 4, cruiser: 3, carjack: 3, runover: 5, crash: 1 };
  const DEEDS = [], RECENT = [];                                                 // RECENT: what he is accused of, for "that was not me"
  // does this one know who he is? He told him his name, or has had to do with him; and everybody has seen the President
  function knows(p) { const r = p.relPlayer; return ruler() || !!p.nameKnown || !!r && ((r.loyalty || 0) > 6 || (r.affection || 0) > 6 || (r.grudge || 0) > 6 || (r.respect || 0) > 18); }
  function saw(at, p) {
    const out = []; for (const q of CBZ.cityPeds || []) { if (!sees(q) || B().bl[F.id(q)]) continue; const d = Math.min(hyp(q.pos.x - p.x, q.pos.z - p.z), hyp(q.pos.x - at.x, q.pos.z - at.z) + 8); if (d > 48 || hyp(q.pos.x - p.x, q.pos.z - p.z) > 60) continue; out.push([d, q]); }
    out.sort(function (a, b) { return a[0] - b[0]; }); const L0 = []; for (const o of out) { if (L0.length > 3) break; const q = o[1], w = CBZ.wallBetween ? safe(function () { return CBZ.wallBetween(q.pos.x, q.pos.z, p.x, p.z, (p.y || 0) + 1.5); }, null) : null; if (!w || w.isGlass) L0.push(q); } return L0;
  }
  const wears = function () { const p = P(), w = CBZ.cityMugshotWearing ? safe(function () { return CBZ.cityMugshotWearing({ ped: CBZ.city && CBZ.city.playerActor || p, rig: CBZ.playerChar }); }, "") : ""; return w ? "in " + (/s$/i.test(w) ? "" : /^[aeiou]/i.test(w) ? "an " : "a ") + w.toLowerCase() : ""; };
  const inCar = function () { const p = P(); return p && p.driving && p._vehicle && typeof p._vehicle.color === "number" ? colour(p._vehicle.color) : ""; };
  /* o.by: a friend did it (net/netphone.js): { id, pos, w, c, m, fem }. What he had on he knows himself; who saw it is asked here */
  function deed(k, at, o) {
    const p = P(); if (g.mode !== "city" || !SAW[k] || !p || !p.pos) return null; o = o || {}; const f = o.by, pos = f ? f.pos : p.pos, me = f ? f.id : "you"; if (!pos) return null; at = { x: at && isFinite(at.x) ? at.x : pos.x, z: at && isFinite(at.z) ? at.z : pos.z };
    // a robbery with a shot in it is one story, and the worst of it is what is told
    const old = DEEDS.find(function (q) { return q.me === me && clock() - q.t < 45 && hyp(q.x - at.x, q.z - at.z) < 70; }); if (old) { if (k === "kill" || k === "runover") old.n++; if (WORSE[k] > WORSE[old.k]) { old.k = k; old.g = o.g || old.g; } return old; }
    const n = CBZ.netPhone, m = f ? !!f.m : !!g.cityMasked, w = f ? f.w : wears(), key = "d" + (++SEQ), fem = f ? !!f.fem : p.gender === "f" || g.playerGender === "f"; if (!mine() && !f && n && n.on()) n.op({ k: "deed", d: k, x: Math.round(at.x), z: Math.round(at.z), w: w, c: inCar(), m: m ? 1 : 0, f: fem ? 1 : 0, g: o.g || "" });
    const S = saw(at, pos), who = !m && S.find(function (q) { return f ? I.fansOf(me).has(F.id(q)) : knows(q); }) || null;
    const D = { key: key, p: F.place(at.x, at.z), w: (w || (m ? "" : "in dark clothes")) + (m ? (w ? ", " : "") + "with a mask on" : ""), H: fem ? "She" : "He", h: fem ? "she" : "he", m: fem ? "her" : "him", i: fem ? "her" : "his", c: f ? f.c || "" : inCar(), y: who ? f ? by(me).name : yourName() : "" }; D.W = cap(D.w);
    const d = { k: k, me: me, t: clock(), x: at.x, z: at.z, town: D.p || null, mask: m, D: D, n: k === "kill" || k === "runover" ? 1 : 0, g: o.g || "killed", saw: S.map(F.id), y: D.y, post: null };
    DEEDS.push(d); if (DEEDS.length > 8) DEEDS.shift(); if (!S.length || !mine()) return d;                        // (nobody saw it: nobody writes)
    d.saw.forEach(function (id) { const a = by(id), q = F.ped(id); if (q && a.kind === "person" && !a.look) F.face(a); }); if (!f) RECENT.push({ t: clock(), k: AS[k], mask: m, town: d.town, h: k, saw: d.saw.slice() }); if (RECENT.length > 6) RECENT.shift();
    const dead = function (d) { return Math.max(d.n, !f && d.n && N() && N().toll ? N().toll(d) : 0); };
    const now = function () { const q = f || P(), c = q && q.pos ? hyp(q.pos.x - d.x, q.pos.z - d.z) : 0; return Object.assign({}, D, { g: d.g, c: f ? D.c : inCar() || D.c, n: dead(d) > 1 ? String(dead(d)) : "", d: c > 18 && c < 220 ? ["north", "east", "south", "west"][((Math.round(Math.atan2(q.pos.x - d.x, d.z - q.pos.z) / 1.5708) % 4) + 4) % 4] : "" }); };
    const a = 3 + 5 * h01("a" + key), b = a + 5 + 5 * h01("b" + key), used = d.saw.slice(), up = function (id) { return F.alive(id); };
    later(a, function () { const f = d.saw.find(up), x = f && fill(SAW[d.k], now()); if (x) d.post = add(f, x, { at: at, key: key, pic: h01("pic" + key) < 0.8 ? shotOf(at, 1, AS[d.k]) : null }); });
    later(b, function () { const x = who ? fill(KNOWN, now()) : fill(ALSO, now()), a1 = who ? F.id(who) : d.saw.slice(1).find(up) || null; if (!x || !a1 || !up(a1)) return; const ab = who ? { about: me } : {}; if (d.post && a1 !== d.post.a) under(d.post, a1, x, ab); else if (!d.post) add(a1, x, Object.assign({ at: at, key: key }, ab)); });
    later(b + 5 + 4 * h01("e" + key), function () { const r = resident(d.town, used, at), x = fill(SAY[AS[d.k]].heard, now()); if (!x) return; if (d.post && h01("f" + key) < 0.55) under(d.post, r, x); else add(r, x, { at: at, key: key }); });
    return d;
  }
  // the story of the news desk about something he did
  const deedOf = function (at) { return at ? DEEDS.find(function (q) { return clock() - q.t < 60 && hyp(q.x - at.x, q.z - at.z) < 150; }) || null : null; };
  let deadAt = -1;
  function counted() { counting(); const D = CBZ.cityRecentDeaths; if (!D) return; const t0 = deadAt; if (t0 < 0) { deadAt = CBZ.now || 0; return; } for (const e of D) if (e && e.t > deadAt) deadAt = e.t; for (let i = Math.max(0, D.length - 30); i < D.length; i++) { const e = D[i]; if (!e || !(e.t > t0) || e.you || e.by !== "You" || e.mass) continue; const q = (CBZ.cityPeds || []).find(function (z) { return z && z.name === e.name; }), c = String(e.cause || ""); deed(/car|ran over|vehicle/i.test(c) ? "runover" : /blast|explo/i.test(c) ? "blast" : "kill", q && q.pos || null, { g: /gun|shot|shoot|murder/i.test(c) ? "shot" : "killed" }); } }
  function onCity(type, d) { if (!d) return; if (type === "crime" && d.you) { const t = d.type || "", k = /robbery|mugging|smash/.test(t) ? "robbery" : /carjack/.test(t) ? "carjack" : /bombing/.test(t) ? "blast" : /arson/.test(t) ? "fire" : /grand-theft-police/.test(t) ? "cruiser" : /homicide|hit-and-run/.test(t) ? "runover" : null; if (k) deed(k, d); } else if (type === "crash" && d.damage >= 6) { const p = P(); if (p && p.pos && p.driving && hyp(p.pos.x - d.x, p.pos.z - d.z) < 14) deed("crash", d); } }

  /* WHAT IS KNOWN OF THE MAN, for the news desk (city/newsroom.js): null while nobody has seen
     him; else how he looked and drove, and his name only when one who saw him knows it (the
     rule of deed(), not a second one) */
  function suspect(at) {
    const p = P(); if (!p || !p.pos || g.mode !== "city") return null;
    const q = DEEDS.filter(function (z) { return z.me === "you"; }).pop() || null, fresh = q && clock() - q.t < 300 && (!at || hyp(q.x - at.x, q.z - at.z) < 220);
    if (!(fresh && q.saw.length) && !((g.wanted | 0) > 0)) return null;
    const m = !!g.cityMasked, w = wears(), fem = p.gender === "f" || g.playerGender === "f";
    return { w: (w || (m ? "" : "in dark clothes")) + (m ? (w ? ", " : "") + "with a mask on" : ""), c: inCar(), y: fresh && q.y && !m ? q.y : "", mask: m, fem: fem };
  }
  // the police are after HIM: what did they see of him
  function his(s) { const p = P(); if (!p || !p.pos || !s.at || s.at.about || g.mode !== "city") return null; if (hyp(p.pos.x - s.at.x, p.pos.z - s.at.z) > 110 || !((g.wanted | 0) > 0) || !/chase|away/.test(kindOf(s) || "")) return null; const m = !!g.cityMasked, w = wears(), q = DEEDS.length ? DEEDS[DEEDS.length - 1] : null; return { mask: m, w: (w || "") + (m ? (w ? ", " : "") + "with a mask on" : ""), c: inCar(), y: q && q.y && clock() - q.t < 300 ? q.y : "" }; }
  function colour(h) { const L0 = [[0xb02a24, "red"], [0x2f4a9c, "blue"], [0xe8e8e8, "white"], [0x16181c, "black"], [0x8a9098, "grey"], [0xc9a03a, "yellow"], [0x3f7a48, "green"], [0x7a4a2a, "brown"], [0xd8772a, "orange"]]; let b = "", d = 1e9; for (const q of L0) { const k = hyp((h >> 16 & 255) - (q[0] >> 16 & 255), (h >> 8 & 255) - (q[0] >> 8 & 255), (h & 255) - (q[0] & 255)); if (k < d) { d = k; b = q[1]; } } return b; }
  function fill(a, D) { const L0 = a.filter(function (x) { return !(/\{(\w)\}/g.test(x)) || (x.match(/\{\w\}/g) || []).every(function (q) { return D[q[1]]; }); }); return L0.length ? cap(line(L0, D.key).replace(/\{(\w)\}/g, function (m, k) { return D[k]; })) : null; }
  /* THE DEAD ARE STILL BEING COUNTED: nobody writes a number that is wrong a second later. It is told when the shooting has stopped for
     a moment, and what the papers have posted is put right as the number grows */
  const COUNTING = new Map();
  function toll(s) { const q = COUNTING.get(s.inc); if (!q) { COUNTING.set(s.inc, { s: s, t0: clock(), t: clock(), said: false, post: null }); return; } q.s = s; q.t = clock(); if (q.said) put(q); }
  const line1 = function (s) { return s.h + "." + (s.sub ? " " + s.sub + "." : ""); };
  function put(q) { const p = q.post, x = line1(q.s), n = CBZ.netPhone; if (!p || !post(p.id) || p.x === x) return; p.x = x; I.keep(); if (n && n.on()) { n.gone(p.id); n.post(p); } }
  function counting() { for (const [k, q] of COUNTING) { if (!q.said && (clock() - q.t > 5 || clock() - q.t0 > 15)) { q.said = true; tell(q.s, q); } if (clock() - q.t > 300) COUNTING.delete(k); } }
  let lastTold = -9;
  function told(s) { if (g.mode !== "city" || !s || s.ambient || !mine()) return; if (s.casualties && s.inc) toll(s); else tell(s); }
  function tell(s, count) {
    const k = kindOf(s); if (!k || !SAY[k]) return;
    const at = s.at && !s.at.about ? { x: s.at.x, z: s.at.z } : null, town = s.at && F.place(s.at.x, s.at.z), DE = /robbery|shots|blast|fire|crash/.test(k) ? deedOf(at) : null, me = DE ? { mask: DE.mask, w: DE.D.w, c: DE.D.c, y: DE.y } : his(s), key = "s" + (++SEQ);
    const ab = /^(.+?) (?:declares war on|goes? to war with|and|at war with|wins the war with|ends its pact with|stops its trade with|threatens|pays) (.+?)(?: (?:at war|stop fighting|sign|have signed|make|trade|\$|does not).*)?$/.exec(s.h) || [], n0 = ab.length && / pays /.test(s.h) ? ab.splice(1, 2, ab[2], ab[1]) : 0, n = /(\d+) dead|kills (\d+)|leaves (\d+)/.exec(s.h) || [], nw = /\b(one|two|three|four|five|six|seven|eight|nine|ten) dead/.exec(s.h), D = { key: key, p: town, w: me && me.w || "", c: me && me.c || "", v: me && me.w ? " " + me.w : "", y: me && me.y || "", n: s.dead > 0 ? s.dead > 10 ? String(s.dead) : ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][s.dead] : n[1] || n[2] || n[3] || (nw ? String(["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(nw[1])) : ""), a: ab[1] || "", b: ab[2] || "" };
    if (me && !DE) { RECENT.push({ t: clock(), k: k, mask: me.mask, town: town, h: s.h }); if (RECENT.length > 6) RECENT.shift(); }
    // a war he has signed himself: they know whose it is
    if (k === "war" && ab[1] && ruler() && !landOf(ab[1])) { const D2 = { key: "hw" + key, y: yourName() }, u2 = []; [3, 9, 16].forEach(function (q, i) { const r = resident((N() && N().world.here()) || null, u2), x = fill(HISWAR, Object.assign({}, D2, { key: "hw" + key + i })); u2.push(r); if (x) later(q + 3 * h01("hw" + i + key), function () { add(r, x, { key: key }); }); }); }
    const used = [], S = SAY[k], brk = s.kind === "breaking", gap = Math.max(0, 5 - (clock() - lastTold)); lastTold = clock() + gap; let when = gap;
    if (brk || h01("n" + key) < 0.35) later(when + 1, function () { const p = add("news", line1(count ? count.s : s), { at: s.at, key: key, pic: s.at && !s.at.about ? shotOf(s.at, 0, k) : null }); if (count) count.post = p; });
    // the one who stood there, now, while he still stands there; what he took a picture of is there to see
    // (what he did himself has been told already, by those who saw it: deed)
    const w = at && S.there && !DE ? witness(at, 70, used) : null; let P1 = null;
    if (w) { F.face(by(w)); used.push(w); const x = fill(S.there, D), pic = h01("pic" + key) < 0.75 ? shotOf(at, 1, k) : null; if (x) { when += 3 + 5 * h01("w" + key); later(when, function () { P1 = add(w, x, { at: at, key: key, pic: pic }); }); } }
    const M = DE && DE.saw.length ? 1 : brk ? 3 : 2; for (let i = 0; i < M; i++) { const who = i === 1 && D.y && h01("y" + key) < 0.8 ? resident(town, used, at) : i === 1 && S.shop && at && h01("sh" + key) < 0.55 && shopBy(at) || resident(town || (N() && N().world.here()) || null, used, at); used.push(who); when += 7 + 14 * h01("h" + i + key); const x = who.charAt(0) === "s" ? fill(S.shop, D) : i === 1 && D.y ? fill(KNOWS, D) : fill(S.heard, D); if (!x) continue; const under = i === 0 && w && h01("u" + key) < 0.6; later(when, function () { const p0 = P1; if (under && p0) { under(p0, who, x); } else add(who, x, { at: at, key: key }); }); }
    if (town && /robbery|shots|chase|away|blast|escape/.test(k) && h01("po" + key) < 0.6) { const x = fill(POLICE, D); if (x) later(when + 9, function () { add("police:" + town, x, { at: at, key: key }); }); }
    if (RULER[k]) [ab[1], ab[2]].forEach(function (n, i) { const c = n && landOf(n); if (!c || i && h01("rl" + key) < 0.35) return; const x = fill(RULER[k][i], D); if (x) later(when + 6 + i * 11, function () { add(c, x, { key: key }); }); });
    const G = k === "turf" ? (CBZ.cityGangs || []).find(function (q) { return q && q.name && s.h.indexOf(q.name) >= 0 && !q.isPlayer; }) : null; if (G) later(when + 5, function () { add("g:" + G.id, line(["That's right. This is our neighborhood now.", "If you've got a problem with it, you know where to find us.", "They had their chance. It's ours now."], key), { key: key }); });
  }
  // the account of whoever rules the country of that name; null: nobody, or he himself
  function landOf(n) { const f = FQ(); n = String(n).replace(/^the /i, "").toLowerCase(); if (f) { let i = f.places.findIndex(function (q) { return String(q[0]).toLowerCase() === n; }); if (i < 0) i = f.places.findIndex(function (q, k) { return n.indexOf(String(q[0]).toLowerCase()) >= 0 || f.realm && String(f.realm.short(k)).toLowerCase() === n; }); if (i < 0 || f.realm && safe(function () { return f.realm.ruler(i).you; }, false)) return null; return "c:" + (f.realm ? f.realm.id(i) : f.townId ? f.townId(i) : "frontier" + i); } const W = L(), c = W && W.foreignCountries().find(function (q) { return W.shortName(q.id).toLowerCase() === n || String(q.name || "").toLowerCase() === n; }); return c ? "c:" + c.id : null; }
  function shotOf(at, near, k) { return { k: "air", x: Math.round(at.x), z: Math.round(at.z), r: near ? 34 : 105, h: near ? 13 : 92, d: near ? 50 : 0, a: +(h01("az" + SEQ) * 6.28).toFixed(2), n: CBZ.nightAmount == null ? 0 : +(+CBZ.nightAmount).toFixed(2), f: /fire|blast|strike|nuke/.test(k || "") ? 1.4 : 0 }; }

  // the moments that bring their own words (the presidency's bus: holler: [...])
  function onBus(evt, d) {
    d = d || {}; if (g.mode !== "city") return; const W = L(); if (!W) return; const used = [];
    const who = function (q) { return q.kind === "press" ? "news" : q.kind === "leader" && q.cid ? "c:" + q.cid : q.name ? "p:" + q.name : used[used.push(resident(null, used)) - 1]; };
    if (Array.isArray(d.holler)) d.holler.slice(0, 5).forEach(function (q, i) { if (q && q.text) { const a = who(q); later(i * 2.6, function () { add(a, q.text, { key: "bus" + evt }); }); } });
    if (evt === "act") (d.reactions || []).slice(0, 4).forEach(function (x, i) { if (x && x.text && x.name) later(1 + i * 3, function () { add("p:" + x.name, x.text, { key: "act" }); }); });
    if (evt === "former" && d.name && d.text) add("p:" + d.name, d.text, { key: "former" });
    if (evt === "dissent" && d.name === "movement" && d.leader) add("p:" + d.leader, "We're marching tomorrow. Bring your friends.", { key: "march" });
    if (evt === "speech" && Math.abs(+d.approvalDelta || 0) > 0.5) add(resident(null), +d.approvalDelta > 0 ? "That was a good speech. I didn't expect that." : "I turned that speech off after the first sentence.", { key: "speech" });
  }

  let hooked = false, heard = false, cityOn = false;
  function hook() { if (!heard && N() && N().on) { heard = true; N().on(told); } if (!cityOn && CBZ.onCityEvent) { cityOn = true; CBZ.onCityEvent(function (t, d) { safe(function () { onCity(String(t || ""), d); }, 0); }); } const p = CBZ.presidency; if (!hooked && p && p.on) { hooked = true; safe(function () { p.on("*", function (d, evt) { safe(function () { onBus(String(evt || ""), d); }, 0); }); }, 0); } }
  CBZ.hollerTold = { hook: hook, tick: counted, deed: deed, suspect: suspect, accused: function () { return RECENT.length && clock() - RECENT[RECENT.length - 1].t < 900 ? RECENT[RECENT.length - 1] : null; }, answered: function () { RECENT.length = 0; }, told: told, kindOf: kindOf, landOf: landOf, deeds: function () { return DEEDS.map(function (d) { return { k: d.k, town: d.town, saw: d.saw.length, named: !!d.y, wore: d.D.w, told: d.post ? d.post.x : null }; }); } };
  I.told(CBZ.hollerTold);
})();
