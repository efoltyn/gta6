/* ============================================================
   city/race_season.js: SIX RACE DAYS, NINE DRIVERS, AND WHOSE CAR IT IS.
   (Gang City, the Bullring)

   Read as the Racer: he won his first race, was paid 5,000 dollars, walked down the
   tunnel and back, and did it again: seventeen thousand an hour, nine cars with
   nobody in them, no reason to come back tomorrow. The race is good (race/, city/
   speedway_race.js); what stood round it was missing. This file is only that:

     A RACE DAY     two heats and a final, on any day he comes; one a day. After the
                    flag he brings the car round to the line and stops, and they line
                    up again. After the final the day is over: driving on is practice
     THE TABLE      painted on the garage wall beside the tunnel's door, after every
                    race. Nine names and his. Points from every race, most from finals
     THE MONEY      little at first, and more every day: his is Dale's car and Dale's
                    purse, he has a driver's share
     DALE           keeps number 17. Eighth or worse in the final is a bad day; after
                    the third somebody else sits in it. He rings when that one breaks
                    his wrist
     WALT PRYCE     in 54, thirty years at it. Tells him how it is done, and who to look
                    out for. When he is asked to, he opens the door on the last lap
     COLE BRANDT    in 11, the fastest. The second day he puts him in the wall
                    (race/race_ai.js grudge). Beaten up in the pits he does not race the
                    next day, and Dale counts that as one of the bad ones
     DAWSON TYRES   pays for a top five in the final, from the first one he has
     THE LAST DAY   counts double, and decides it. The champion gets number 17: from then on the whole
                    purse is his, and nobody gives his seat away. Three days later it
                    begins again

   They are in their cars while it runs; you meet them at the garages after the final.
   Saved with the life (w.racing).

   API  CBZ.raceSeason   (city/speedway_race.js asks)
     may()            "race" | "practice" | "out": what sitting down on the grid is today
     deal(ses)        who has an opinion of him today, before the grid is laid
     go(kind)         the race has begun: a word in his ear
     flag(place)      he crossed the line as this one: -> what it pays
     results(order)   the race is over (entries, in order); he may not have finished it
     drop()           he got out before the lights: nothing happened
     more()           another one today: the line is waiting for him
     tick(dt, F)      the people, the table
     state()          for tools
   Flag: CONFIG.RACE_SEASON (?cfg_RACE_SEASON=0)
   LOAD: after race/race_core.js, before or after speedway_race.js (asked at run time).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, RC = CBZ && CBZ.race && CBZ.race.core;
  if (!CBZ || !CBZ.game || !RC || CBZ.raceSeason) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}), THREE = window.THREE; if (CFG.RACE_SEASON == null) CFG.RACE_SEASON = true;
  const K = function () { return CBZ.cityFirstKit || null; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, SW = function () { return CBZ.speedway; };
  const money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  const ORD = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"], NUM = ["no", "one", "two", "three", "four", "five", "six"];
  const DAYS = 6, HEAT = [10, 8, 6, 5, 4, 3, 2, 1, 0, 0], FINAL = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6];
  const PURSE = [750, 1100, 1750, 2500, 4000, 7500], SHARE = [1, 0.68, 0.5, 0.38, 0.3, 0.24, 0.18, 0.13, 0.09, 0.06], ACROSS = 0.3, TYRES = [100, 150, 200, 300, 450, 800], TITLE = [12500, 5000, 2000];      // the final's winner, by day; a heat pays this part of it
  const BAD = 7, OUTS = 3, REST = 3, BRANDT = 2, PRYCE = 7, HIS = 5;            // places from here are a bad day (0 = first); how many he may have; days between seasons; their places on the grid
  const FULL = { Harlan: "Ray Harlan", Okafor: "Ike Okafor", Brandt: "Cole Brandt", Castillo: "Tito Castillo", Kessler: "Jan Kessler", Lindqvist: "Per Lindqvist", Marchetti: "Gino Marchetti", Pryce: "Walt Pryce", Tanaka: "Ken Tanaka", Doyle: "Mick Doyle", Keane: "Bill Keane" };

  function ledger() { return CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; }
  const SERIES = ["Club", "Regional", "National", "Premier"];
  const SCALE = [1, 2, 4, 7];
  const session = CBZ.race.session;
  const normal = i => i === HIS ? "me" : session.NAMES[i];
  const number = i => i === HIS ? 17 : session.NUMBERS[i];
  function fresh(n, old) {
    return { n, day:0, heat:0, rest:-1, pts:{}, bad:0, tyres:old?.tyres || 0,
      out:0, own:old?.own || 0, dead:old?.dead || 0, said:{},
      career: old?.career || { series:0, starts:0, wins:0, titles:0, earned:0 } };
  }
  function book() {
    const w = ledger();
    if (!w) return null;
    let R = w.racing;
    if (!R?.pts) R = w.racing = fresh(1);
    if (!R.career) R.career = { series:R.own ? 1 : 0, starts:0, wins:0, titles:0, earned:0 };
    if (R.next && day() >= R.next) {
      R = w.racing = fresh(R.n+1, R);
      BD.dirty = true;
    }
    if (!R.stats) { R.stats = {}; R.qualifying = {}; }
    if (R.series == null) R.series = R.career.series;
    return R;
  }
  function stats(R, key) {
    return R.stats[key] || (R.stats[key] = { wins:0, podiums:0, starts:0, recent:[], earned:0 });
  }
  const prize = (R,i) => (TITLE[i] || 0) * SCALE[R.series];
  const sponsor = R => TYRES[Math.min(DAYS-1,R.day)] * SCALE[R.series];
  function credit(R, n) {
    if (!n) return;
    CBZ.city.addCash(n);
    R.career.earned += n;
    stats(R,"me").earned += n;
  }
  function save() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }
  const on = function () { return CFG.RACE_SEASON !== false; };

  /* ---- a voice in his ear, one breath after the other */
  let WORDS = []; const radio = function () { WORDS = []; for (let i = 0; i < arguments.length; i++) if (arguments[i]) WORDS.push({ t: i ? 3.6 : 0.1, l: arguments[i] }); };
  function speaks(dt) { if (CBZ.camIntroActive && CBZ.camIntroActive()) return; if (!WORDS.length || (WORDS[0].t -= dt) > 0) return; const w = WORDS.shift(); if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(w.l, { secs: 3.4 }); } catch (e) {} } }
  const post = function (from, text) { if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); } catch (e) {} } };

  // ---------------------------------------------------------------- the rules
  function may() { const R = book(); if (!R || !on()) return "race"; if (R.next || R.rest === day()) return "practice"; return R.out ? "out" : "race"; }
  // Points, feature victories, podiums and the most recent finishes
  // decide ties. A driver keeps their points across a change of seat.
  function table(R) {
    const keys = new Set(Object.keys(R.pts));
    for (let i=0;i<10;i++) keys.add(i===BRANDT && (R.dead || R.hurt===R.day) ? "Keane" : normal(i));
    const list = Array.from(keys, k => {
      const rec=stats(R,k), j=k==="me" ? HIS : session.NAMES.indexOf(k);
      return { k, n:R.pts[k] || 0, name:k==="me" ? "You" : FULL[k] || k,
        number: rec.number || (k==="Keane" ? number(BRANDT) : number(j)),
        wins:rec.wins, podiums:rec.podiums, starts:rec.starts, last:rec.recent[0], earned:rec.earned };
    });
    list.sort((a,b)=>{
      const diff = b.n-a.n || b.wins-a.wins || b.podiums-a.podiums;
      if (diff) return diff;
      for (let i=0;i<6;i++) {
        const d=(R.stats[a.k].recent[i] || 99)-(R.stats[b.k].recent[i] || 99);
        if (d) return d;
      }
      // Before a result exists the grid is the only meaningful ordering.
      if (!a.starts && !b.starts) return 0;
      return a.number-b.number || a.k.localeCompare(b.k);
    });
    return list;
  }
  const rank = R => table(R).findIndex(r => r.k==="me");
  let RUN = null;
  function deal(ses) {
    const R = book();
    if (!R || !on() || !ses) return;
    const E = ses.entries, slot = E.find(e => e.player)?.i ?? HIS;
    for (const e of E) if (!e._own) e._own = e.preset;
    const order = [];
    for (const e of E) {
      const j = e.i===slot ? HIS : e.i===HIS ? slot : e.i;
      const sub = j===BRANDT && (R.hurt===R.day || R.dead);
      const key = sub ? "Keane" : normal(j);
      e.name = key==="me" ? "You" : key;
      e.driverName = FULL[key] || e.name;
      const base = E[j]._own;
      e.preset = Object.assign({},base,{
        skill: Math.min(0.995,(sub ? 0.61 : base.skill) + R.series*0.035),
        grudge: j!==BRANDT || sub || may()!=="race" || !R.day ? 0 : R.day===1 && R.heat===2 && !R.wall ? 2 : 1,
        friend: j===PRYCE && !!R.tow
      });
      order.push({e,key});
    }
    // Heat two reverses the opening grid. The feature is earned in both heats.
    if (R.heat===1) order.reverse();
    if (R.heat===2) order.sort((a,b)=>(R.qualifying[b.key]||0)-(R.qualifying[a.key]||0)
      || (stats(R,a.key).recent[0]||99)-(stats(R,b.key).recent[0]||99) || a.e.number-b.e.number);
    order.forEach(({e},i)=>{ e.gridSlot=i; });
  }
  function go(kind) {
    const R = book(); RUN = { kind: kind, place: 0, paid: 0, day: R ? R.day : 0 }; if (!R || !on()) return;
    if (kind === "practice") { if (R.said.pr !== day()) { R.said.pr = day(); radio("This is practice. Nobody pays for it.", R.next ? "" : "Tomorrow counts again."); } return; }
    if (R.heat === 1) { WORDS=[]; return; }
    if (R.heat === 2) {
      const T = table(R), rival = T.find(r=>r.k!=="me"), gap = (R.pts.me || 0)-rival.n;
      const stakes = R.day===DAYS-1 ? (gap ? Math.abs(gap)+" points "+(gap>0?"up on ":"behind ")+rival.k+"." : "Level with "+rival.k+".") : "The feature pays "+money(purse(R,2,0))+" to win.";
      radio(stakes, R.day===1 && !R.wall && !R.dead ? "Watch eleven on the exit." : R.tow ? "Pryce is waiting for you." : "");
      return;
    }
    if (R.day===DAYS-1) radio("Double points today."); else WORDS=[];
  }
  function purse(R,heat,place) {
    const dayRate = PURSE[Math.min(DAYS-1,R.day)] * SCALE[R.series];
    const cut = R.own ? 1 : 0.5;
    return Math.max(5, Math.round(dayRate * SHARE[place] * (heat===2 ? 1 : ACROSS) * cut / 5) * 5);
  }
  function flag(place) {
    const R=book();
    if (!RUN || RUN.kind!=="race" || RUN.place || !R || !on() || !Number.isInteger(place) || place<1 || place>10) return 0;
    RUN.place=place;
    // The finish callback can arrive before the rest of the field. Never
    // award it twice if that heat is reloaded before results settle.
    if (R.paidHeat===R.day*3+R.heat) return 0;
    R.paidHeat=R.day*3+R.heat;
    const more = R.heat===2 && R.tyres && place<=5 ? sponsor(R) : 0;
    const n = purse(R,R.heat,place-1);
    RUN.paid = n+more;
    credit(R, RUN.paid);
    radio(ORD[place-1]+". "+money(n)+(more ? ", plus "+money(more)+" from Dawson." : "."),
      R.heat<2 ? "Bring it back to the line." : "Park it by the garages.");
    save();
    return RUN.paid;
  }
  function results(order) {
    const R=book(), W=RUN;
    RUN=null;
    if (!R || !on() || !W || W.kind!=="race" || !order) return;
    const fin=R.heat===2, scale=R.day===DAYS-1 ? 2 : 1, points=fin ? FINAL : HEAT;
    const me = W.place ? W.place-1 : 9;
    const field = order.filter(e=>!e.player && e.name!=="You");
    field.splice(me,0,order.find(e=>e.player) || {player:true,number:17});
    for (const [i,e] of field.entries()) {
      const k=e.player ? "me" : e.name;
      if (!k || i>=10) continue;
      const row=stats(R,k), finished=e.player ? !!W.place : !!e.finishT;
      row.number=e.number;
      row.starts++;
      row.recent.unshift(finished ? i+1 : 0);
      row.recent.length=Math.min(6,row.recent.length);
      if (finished && fin) {
        if (!i) row.wins++;
        if (i<3) row.podiums++;
      }
      const pts=finished ? points[i]*scale : 0;
      R.pts[k]=(R.pts[k] || 0)+pts;
      if (!fin) R.qualifying[k]=(R.qualifying[k] || 0)+pts;
      if (!e.player && finished) row.earned += purse(R,R.heat,i);
    }
    R.career.starts++;
    if (fin && W.place===1) R.career.wins++;
    const rival=field.find(e=>e.name==="Brandt");
    if (rival?.driver?.shoves>0) { R.wall=1; R.shoved=R.day; }
    if (fin) R.beat=rival && W.place && field.indexOf(rival)>me ? 1 : 0;
    if (!W.place) radio("Didn’t finish.",fin ? "That counts as a bad day." : "Line up again.");
    R.lastPlace=me;
    if (!fin) R.heat++;
    else { R.qualifying={}; over(R,me,!!W.place); }
    BD.dirty=true;
    save();
  }
  function over(R, me, home) {
    R.rest = day(); R.heat = 0; R.day++; R.told = 0;
    if (me >= BAD || !home) R.bad++;
    if (R.day < DAYS) { if (R.bad >= OUTS && !R.own) { R.out = day() + 4; R.tyres = 0; } return; }
    // the season is over
    const k = rank(R);
    R.done = k+1;
    R.next = day()+REST;
    const award = prize(R,k);
    credit(R,award);
    if (!k) { R.own=1; R.career.titles++; CBZ.city.addRespect?.(40); }
    if (k<3 && R.career.series<SERIES.length-1) R.career.series++;
    R.out=0;
    post("Dale",ORD[k]+" in "+SERIES[R.series]+(award ? ". "+money(award)+" paid" : "")+". Next season, "+SERIES[R.career.series]+".");
  }
  const more = function () { const R = book(); return !!(R && on() && may() === "race" && R.heat > 0 && !RUN); };

  // ---------------------------------------------------------------- the table on the wall
  const BD = { mesh: null, cv: null, tex: null, dirty: true, root: null };
  function spot(s, u, out) { const f = RC.frame(s), c = SW().toCity(f.x + f.nx * u, f.z + f.nz * u); out = out || {}; out.x = c.x; out.z = c.z; out.nx = -f.nx; out.nz = -f.nz; return out; }      // (nx, nz): toward the track
  const VS = CBZ.race.venue && CBZ.race.venue.spec ? CBZ.race.venue.spec(RC).tunnel : { bayS: 6.5, doorHW: 3.4, garage: { uF: -33.2 } }, WALL = VS.garage.uF, DOOR = VS.bayS, PIER = DOOR + RC.PIT.boxLen / 2;
  function board(root) {
    if (!THREE || !root || typeof document === "undefined") return;
    if (BD.root !== root || !BD.mesh) {
      if (BD.mesh && BD.mesh.parent) BD.mesh.parent.remove(BD.mesh); BD.root = root; BD.dirty = true;
      BD.cv = document.createElement("canvas"); BD.cv.width = 1024; BD.cv.height = 800; BD.tex = new THREE.CanvasTexture(BD.cv); if (THREE.SRGBColorSpace) BD.tex.colorSpace = THREE.SRGBColorSpace; BD.tex.anisotropy = 4;
      const q = spot(PIER, WALL + 0.07), G = BD.mesh = new THREE.Group(); G.name = "race-table"; G.userData.dynamic = true; const paint = function (h) { return CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }); };
      const back = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.9, 0.07), paint(0x23272b)), face = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 2.78), new THREE.MeshLambertMaterial({ map: BD.tex }));
      face.position.z = 0.04; G.add(back); G.add(face); G.position.set(q.x, 1.95, q.z); G.rotation.y = Math.atan2(q.nx, q.nz); root.add(G);
    }
    if (!BD.dirty) return; BD.dirty = false; const R = book(), c = BD.cv.getContext("2d"), T = R ? table(R) : []; if (!R || !c) return;
    c.fillStyle="#101822";
    c.fillRect(0,0,1024,800);
    c.textBaseline="middle";
    const print=(text,x,y,size,colour,right,width=460)=>{
      c.textAlign=right?"right":"left"; c.font="700 "+size+"px Arial, sans-serif";
      c.fillStyle=colour; c.fillText(String(text),x,y,width);
    };
    const white="#f4f3ee", muted="#afbfcf", gold="#ffc651";
    print("BULLRING",28,46,50,white);
    print(SERIES[R.series].toUpperCase()+"  /  "+(R.next ? "FINAL" : "ROUND "+(R.day+1)+" OF "+DAYS),994,46,32,gold,true,550);
    ["POS","CAR","DRIVER","WINS","LAST","PTS"].forEach((t,i)=>print(t,[38,128,240,730,868,986][i],111,25,muted,i>=3));
    const h=536/T.length;
    T.forEach((r,i)=>{
      const y=138+h*i, hi=r.k==="me", col=hi?"#111c26":white;
      c.fillStyle=hi?gold:i%2?"#172330":"#223140";
      c.fillRect(16,y,992,h-2);
      const text=(v,x,right,w)=>print(v,x,y+h*0.5,32,col,right,w);
      text(i+1,49); text("#"+r.number,128); text(r.name,240,false,365);
      text(r.wins,715,true); text(r.last==null?"–":r.last||"DNF",863,true); text(r.n,984,true);
    });
    print(R.next ? "CHAMPION   "+T[0].name : (R.heat===2?"FEATURE":"HEAT "+(R.heat+1))+"   "+money(purse(R,R.heat,0))+" TO WIN",28,738,29,white,false,530);
    print("CAREER   "+money(R.career.earned),988,738,29,gold,true,440);
    BD.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the people at the garages
  /* each: where he stands (s along the pits, m before the garage wall), when he is there, what he says when you come up, and what
     you may answer: [label, his answer, what it does] */
  function gap(R, key) {
    const T=table(R), i=T.findIndex(e=>e.k===key);
    if(i<0 || !T[i].starts) return "The first heat counts. So does the second.";
    const rival=key==="me" ? T.find(e=>e.k!=="me") : T.find(e=>e.k==="me");
    const lead=T[i].n-rival.n;
    const other=key==="me" ? rival.k : "you";
    const position=(key==="me" ? "You're " : "I'm ")+ORD[i].toLowerCase()+". ";
    if(!lead) return position+"Level with "+other+" on points.";
    return position+Math.abs(lead)+(Math.abs(lead)===1 ? " point " : " points ")+(lead>0?"ahead of ":"behind ")+other+".";
  }
  const behind = R => gap(R,"me");
  function matchup(R,key) {
    const last=stats(R,key).recent, mine=stats(R,"me").recent;
    if(!last.length) return key==="Pryce" ? "I like to leave something for the last lap." : "If I see daylight on the inside, it's mine.";
    if(!last[0]) return "Didn't make the line. I'd rather talk about the next one.";
    if(!mine[0]) return "What happened out there? I didn't see you finish.";
    if(key==="Brandt" && R.shoved!=null && R.shoved===R.day-1 && !R.heat) return "You were in my way.";
    const places=Math.abs(last[0]-mine[0]);
    if(places===1) return last[0]>mine[0] ? "I was right on your bumper." : "Saw you in the mirror all the way home.";
    if(key==="Pryce") return last[0]>mine[0] ? "I let you get too far ahead." : "Come find my bumper next time. We'll move up together.";
    return last[0]>mine[0] ? "Enjoy it. It won't happen twice." : "Where'd you go? I thought we were racing.";
  }
  const next = function (R) { return R.next ? "The new season starts in " + (R.next - day() > 1 ? NUM[R.next - day()] + " days." : "a day.") : R.rest === day() ? "Tomorrow, any time. Day " + NUM[R.day + 1] + " of six." : "Now, if you like. She's on the grid."; };
  const CAST = {
    dale: { name: "Dale Harker", g: "m", age: 52, wears: "coveralls", s: DOOR - 4.4, m: 1.2, here: function (R) { return !R.out || day() >= R.out; }, says: function (R) {
      if (R.back) { R.back = 0; return ["He's in plaster to the elbow. She's yours again.", "Three bad days, same as before."]; }
      if (R.done && R.told !== 9) { R.told = 9; return R.done === 1 ? ["Champion. I never had one in this car.", "She's yours. The papers are in the glove box."] : [ORD[R.done - 1] + " in the season. " + (R.done < 4 ? "That's worth " + money(prize(R,R.done-1)) + "." : "They know your name now."), next(R)]; }
      if (R.rest !== day() || R.told) return ["She's fuelled. Look at the table if you like."]; R.told = 1; const p = R.lastPlace;
      if (p >= BAD) return R.own ? ["Bad day, boss. She'll be right tomorrow."] : R.bad === 1 ? ["That was a bad one. You get three of those.", "After that somebody else sits in her."] : ["That's two. One more, and I find somebody else."];
      return p < 5 ? ["Top five in the final. I'll take that.", R.day === 1 ? "Your name's on the wall. Have a look." : ""] : ["You brought her home. That's something.", ""]; },
      ask: function (R) { return [["Ask next race", next(R)], ["Ask standings", Object.keys(R.pts).length ? behind(R) : "Nobody has a point yet."]]; } },
    pryce: { name: "Walt Pryce", g: "m", age: 61, wears: "racer", s: DOOR + 9, m: 1.6, here: function (R) { return R.rest===day() || R.heat>0; },
      says: function (R) { return [matchup(R,"Pryce")]; },
      ask: function (R) { const d = R.day, L = [["Ask standings", gap(R,"Pryce")]]; if (R.shoved === d - 1) L.push(["Ask advice", "Never sit beside him. Go by, or stay behind."]); if (d === 1) L.push(["Ask rival", "Brandt. He'll put you in the wall. You'll see."]); if (d < 3 && L.length<3) L.push(["Ask turn two", "Low. She wants to climb. Don't let her."]);
        if (d >= 3 && d < DAYS && !R.tow) L.push(["Ask for help", "Last lap, sit on my bumper. I'll open the door.", function (Q) { Q.tow = 1; }]); return L; } },
    brandt: { name: "Cole Brandt", g: "m", age: 31, wears: "racer", s: DOOR - 14, m: 1.6, tough: 1, here: function (R) {
        return (R.rest===day() || R.heat>0) && !R.dead && R.hurt!==R.day && (R.heat>0 || R.hurt!==R.day-1);
      },
      says: function (R) { return [matchup(R,"Brandt")]; },
      ask: function (R) {
        const rows = [["Ask standings", gap(R,"Brandt")]];
        if (R.shoved===R.day-1 && !R.heat) {
          rows.push(["Threaten", "I'm right here."], ["Forgive", "Now you're learning."]);
        } else rows.push(["Taunt", "In your mirror."]);
        return rows;
      } },
    dawson: { name: "Joan Dawson", g: "f", age: 44, wears: "suit", s: DOOR - 9, m: 1.3, here: function (R) { return R.rest === day() && !R.tyres && R.day < DAYS && (R.lastPlace < 5 || R.seen); }, says: function (R) { R.seen = 1; return ["Dawson Tyres. I liked that.", money(sponsor(R)) + " tomorrow for a top five, with my name on your car."]; },
      ask: function (R) { return [["Accept", "Good. Top five in the final, that's all we ask.", function (Q) { Q.tyres = 1; }], ["Reject", "Think about it."]]; } },
  };
  const IN = {}, OUT = {}; let CO = null, BUSY = false;
  function folk() {
    const k = K(); if (CO || !k) return CO; const D = {};
    for (const id in CAST) { const C = CAST[id]; D["race-" + id] = { name: C.name, g: C.g, age: C.age, wears: C.wears, tough: C.tough, known: id === "dale", near: 110, here: function () { const R = book(); return !!R && (id === "dale" || !BUSY) && !!C.here(R); }, says: function () { const L = C.says(book()); save(); return L; }, down: id === "brandt" ? beaten : null,
      at: function () { return { q: spot(C.s, WALL + C.m), way: [spot(DOOR, WALL - 2.6, IN), spot(DOOR, WALL + 1.4, OUT)] }; },          // (or out of the door the tunnel comes up behind)
      ask: function () { return C.ask(book()).map(function (r) { return [r[0], r[1], r[2] ? function () { r[2](book()); save(); } : null]; }); } }; }
    return (CO = k.company(D));
  }
  function beaten(p) {
    const R = book(); if (!R || R.hurt === R.day) return; R.hurt = R.day; R.bad += R.own ? 0 : 1; if (p.dead) R.dead = 1; if (R.bad >= OUTS && !R.own && R.day < DAYS) R.out = day() + 4; save();
    post("Dale", p.dead ? "Brandt is dead. The police were in my garage. That counts, and don't tell me anything." : R.own ? "Brandt is in hospital. They all know it was you." : "You hit Brandt in the pits? That's a bad day, that counts. He's out for tomorrow.");
  }
  function tick(dt, F) {
    speaks(dt); if (!on()) return; const sw = SW(), P = CBZ.player, w = ledger(); if (!w || !w.racing && !(F && F.built) || !sw || !P || !P.pos) return; const R = book();       // (nobody who never raced is written to)
    // his seat went to another, who has broken his wrist
    if (R.out && day() >= R.out) { R.out = 0; R.bad = 0; R.back = 1; save(); post("Dale", "Keane broke his wrist. The seat is free. You want it back?"); }
    if (R.next && R.lastNext !== R.next && day() >= R.next - 1) { R.lastNext = R.next; save(); post("Dale", "New season tomorrow. Six days, same as before. Come early."); }
    const C = folk(); if (!F || !F.built || sw.distance(P.pos.x, P.pos.z) > 170) { if (C) C.clear(); return; } board(F.root);
    BUSY = !!F.ses && (F.ses.phase === "race" || F.ses.phase === "grid"); if (C) C.tick(dt);
  }
  CBZ.raceSeason = {
    may: may, deal: deal, go: go, flag: flag, results: results, more: more, tick: tick, words: radio,
    drop: function () { RUN = null; WORDS = []; }, own: function () { const R = book(); return !!(R && R.own); },
    state: function () { const R = book(); return R ? { season: R.n, day: R.day, heat: R.heat, may: may(), bad: R.bad, own: !!R.own, series: SERIES[R.series], career: {...R.career}, prize: purse(R,R.heat,0), table: table(R), men: CO ? Object.keys(CO.men) : [], talking: CO ? CO.talking() : "" } : null; }, _hz: { PURSE: PURSE, SHARE: SHARE },
  };
})();
