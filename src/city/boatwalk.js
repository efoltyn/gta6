/* ============================================================
   city/boatwalk.js — OUT OF THE SEAT, ONTO YOUR OWN DECK.

   OWNER ASK: "I should be able to not drive and get up and walk around —
   just jump button when seated is get up, that easy."

   Two verbs, both wired into things that already exist:

   1. GET UP — CBZ.boatStandUp(car). world/water_helm.js calls it on a fresh
      Space press at the wheel (the touch GET UP pill calls it directly).
      It routes through CBZ.cityExitVehicle — the ONE exit path, which owns
      the audio key-off, the rig release and the demotion — and then moves
      your feet from "beside the hull at y=0" (the road-car step-out, i.e.
      the sea) onto the hull's own walkable deck, found by asking
      CBZ.mpGroundAt: the SAME ground query physics.js will support you with
      next frame, so the deck you are stood on is a deck that will actually
      hold you. This includes footwells and soles on small boats.

   2. TAKE THE HELM — an interaction zone at every live hull's helm station
      (water_hulls.js spec.helm — the same point the first-person eye uses),
      so "you have the helm back the moment you step to the wheel" is true
      on EVERY boat, including the ones whose wheelhouse sits five metres and
      two decks away from the hull's centre point, where the generic
      "vehicle" card (cityNearestCar, 3.8 m of the CENTRE) can never reach.
      Entering stays CBZ.cityEnterVehicle after checking for a free helm.

   FLAG: CBZ.CONFIG.BOAT_WALK (default true). false -> Space at the wheel
   degrades to the old astern thrust (water_helm checks the flag itself) and
   the helm zone never surfaces.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.BOAT_WALK == null) CFG.BOAT_WALK = true;

  function on() { return CFG.BOAT_WALK !== false; }
  function specOf(car) {
    if (!car) return null;
    if (car._hullSpec) return car._hullSpec;
    if (CBZ.marineHulls && CBZ.marineHulls.specFor) {
      try { return CBZ.marineHulls.specFor(car); } catch (e) { return null; }
    }
    return null;
  }

  // Stand in the aisle aft of the wheel instead of on the adjacent
  // captain's chair. Use the rig's own yaw/tilt convention: a point transformed
  // through the full visual matrix drifts sideways on a tall, heeled bridge.
  function deckSpot(car, S) {
    const rig = car._deckRig;
    if (!CBZ.mpGroundAt || !car.group || !rig || !rig.active || !rig.worldOf || !rig.contains) return null;
    const H = S.helm || { x: 0, y: (S.deckY || 1) + 1.5, z: 0 };
    const cands = [
      ...(S.key==="jetski" ? [[.38,-.68]] : []),
      [0, H.z - 1.20], [H.x, H.z - 1.35],
      [H.x + 0.82, H.z - 0.8], [H.x - 0.82, H.z - 0.8],
      [0, H.z - 0.64], [0, H.z - 1.90],
    ];
    const floor = S.loa<5 ? S.deckY : H.y-1.35;
    const hit = {};
    for (let i = 0; i < cands.length; i++) {
      const w = rig.worldOf(cands[i][0], floor, cands[i][1], hit);
      const top = CBZ.mpGroundAt(w.x, w.z, w.y, -Infinity);
      if (!Number.isFinite(top) || Math.abs(w.y - top) > 0.75 || !rig.contains(w.x, top, w.z)) continue;
      const spot = { x: w.x, y: top, z: w.z };
      if (CBZ.mpCollide) CBZ.mpCollide(spot, 0.32, top, top + 1.8);
      if (Math.abs(spot.x - w.x) + Math.abs(spot.z - w.z) < 0.005) return spot;
    }
    return null;
  }

  function placeFeet(P, spot) {
    P.pos.set(spot.x, spot.y + 0.04, spot.z);
    P.vy = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.visible = true;
    }
  }

  // A stern-to slip puts the dock beside a swim step, often ten or more
  // metres from the car interaction point. Use the outside edge of the
  // lowest aft platform and test the ground on BOTH sides of the transfer.
  function sternContact(c, S, P, leavingSeat) {
    if (!CBZ.builtTopAt || Math.abs(c.v || 0) > 0.55 || c._stab && (c._stab.capsized || c._stab.flooded)) return null;
    const rig = c._deckRig, h = c.heading || 0;
    if (!rig?.active || !rig.decks || !rig.worldOf || !rig.contains) return null;
    const sx = Math.sin(h), sz = Math.cos(h);
    if (!leavingSeat) {
      const dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z;
      if (dx * sx + dz * sz > -S.loa / 2 + 2.6 || Math.abs(dx * sz - dz * sx) > 2.6) return null;
    }
    let aft = S.loa / 2, top = S.boardY || 0.32;
    for (const d of rig.decks()) {
      if (d.off || Math.abs(d.x) > d.hw || d.top > 1.8 || d.z - d.hd >= -aft) continue;
      aft = d.hd - d.z; top = d.top;
    }
    const ex = c.pos.x - sx * aft, ez = c.pos.z - sz * aft;
    const dx = P.pos.x - ex, dz = P.pos.z - ez;
    if (!leavingSeat && (dx * dx + dz * dz > 2.6 * 2.6 || P.grounded === false)) return null;
    const aboard = !leavingSeat && dx * sx + dz * sz > 0.015;
    const foot = rig.worldOf(0, top, -aft + 0.40, {});
    const dock = { x: ex - 0.85 * sx, z: ez - 0.85 * sz };
    dock.y = CBZ.builtTopAt(dock.x, dock.z, foot.y + 0.8);
    if (!Number.isFinite(dock.y) || Math.abs(dock.y - foot.y) > 1.1) return null;
    if (!rig.contains(foot.x, foot.y, foot.z)) return null;
    if (leavingSeat) return dock;
    const here = aboard ? foot : dock, there = aboard ? dock : foot;
    if (Math.abs(P.pos.y - here.y) > 0.65 || (P.pos.x - there.x) ** 2 + (P.pos.z - there.z) ** 2 > 2.65 ** 2) return null;
    return { car: c, x: there.x, y: there.y, z: there.z, name: c.model && c.model.name,
      transfer: aboard ? "Step ashore" : "Board" };
  }

  // Project the swimmer onto the actual moving floor. A single hull-length
  // transom guess misses the projecting beaches on big yachts, the separate
  // footwells on a ski, and the pilot ladders on a freighter.
  const edgeLocal={},edgeWorld={},edgeHit={};
  function boardable(c) {
    return c && c.group?.parent && !c.dead && !c._hidden && !c._reap &&
      !c._stab?.capsized && !c._stab?.flooded && !c._sinking;
  }
  CBZ.boatBoardSpot = function (x,z,surf,other) {
    const hulls=CBZ.marineAllBoats?.() || CBZ.cityCars;
    if (!hulls || !CBZ.mpGroundAt) return other;
    let best=other, distance=3;
    for (const c of hulls) {
      if (!boardable(c) || !c.pos) continue;
      const dx=c.pos.x-x, dz=c.pos.z-z;
      if (dx*dx+dz*dz>10000 || !c._seaCraft && !CBZ.isMarineHull?.(c)) continue;
      const s=specOf(c);
      if (!s || dx*dx+dz*dz>(s.loa*.6+4)**2) continue;
      const rig=c._deckRig || CBZ.marineHulls.ensureDeck?.(c);
      if (!rig?.active) continue;
      // A generic landing cached by the dock probe is stale on a turning
      // boat. Resolve it from this frame's deck and identify it as a boat.
      if (other && rig.contains(other.spot.x,other.spot.y,other.spot.z)) {
        if (best===other) best=null;
        other=null;
      }
      if (CFG.WATER_BOARD_BOATS===false) continue;
      const q=rig.localOf(x,surf,z,edgeLocal);
      const ladder=s.key==="freighter";
      const side=q.x<0?-1:1;
      if (ladder && Math.hypot(q.x-side*11.2,q.z+45.3)>2.25) continue;
      for (const d of rig.decks()) {
        if (d.off || (ladder && d.top!==10.42) || !ladder && d.top>2.5) continue;
        const u=ladder?side*9.77:d.x+Math.max(-1,Math.min(1,(q.x-d.x)/d.hw))*Math.max(0,d.hw-Math.min(.43,d.hw*.85));
        const v=ladder?-45.3:d.z+Math.max(-1,Math.min(1,(q.z-d.z)/d.hd))*Math.max(0,d.hd-Math.min(.46,d.hd*.83));
        const r=Math.hypot(u-q.x,v-q.z);
        if (r>distance || other && r>other.d+.62) continue;
        const w=rig.worldOf(u,d.top,v,edgeWorld);
        const y=CBZ.mpGroundAt(w.x,w.z,w.y,-Infinity);
        if (!Number.isFinite(y) || Math.abs(y-w.y)>.12 || !rig.contains(w.x,y,w.z) ||
            !ladder && (y<surf-.34 || y>surf+1.9)) continue;
        edgeHit.x=w.x;edgeHit.z=w.z;
        CBZ.collide?.(edgeHit,.34,y+.04,y+1.78);
        if (Math.hypot(edgeHit.x-w.x,edgeHit.z-w.z)>.02) continue;
        distance=r;
        best={d:Math.max(.1,r-.43),spot:{x:w.x,y,z:w.z,deck:true,boat:c,rig,u,v,top:d.top,ladder}};
      }
    }
    return best;
  };

  // A passenger can board a working vessel. Taking the helm additionally
  // requires a free, accessible station. Rechecked when a cached card fires.
  function freeHelm(c) {
    return c && !c.dead && !c.player && !c._navalMission && !c._landingBusy &&
      !c._stab?.capsized && !c._stab?.flooded && !c._sinking && !c.npcDriver &&
      !CBZ.carSeats?.occupant(c,"driver") &&
      !c._pirHands?.some(a=>a._pirPilot && !a.dead && a._npcAttached) &&
      !(c._route?.men?.[0]?._npcAttached && !c._route.men[0].dead);
  }
  CBZ.boatHelmFree=freeHelm;

  /* ---- 1. GET UP --------------------------------------------------------
     Returns true when the exit ran (water_helm then owns nothing further this
     frame). The deck placement is best-effort on top of the one exit path:
     with no deck found, the step-out beside the hull stands — over water
     that is a splash, and swim.js's entry claim is already the owner of a
     body that arrives in the sea. */
  CBZ.boatStandUp = function (car) {
    if (!on()) return false;
    const P = CBZ.player;
    if (!P || !P.driving || P._vehicle !== car || !car || car.dead) return false;
    if (!CBZ.cityExitVehicle) return false;
    const S = specOf(car);
    const spot = S ? deckSpot(car, S) || sternContact(car, S, P, true) : null;
    CBZ.cityExitVehicle();
    if (spot && !P.driving) placeFeet(P, spot);
    return true;
  };

  /* ---- 2. TAKE THE HELM -------------------------------------------------
     The wheel is a PLACE (doors beat markers): stand at it, the card offers
     the verb. Works aboard your own hull, a hull you jacked, or one you
     boarded under way — the enter path's own rules decide what that makes
     you. The vertical gate keeps the card off the deck BELOW a raised
     bridge: standing under the wheelhouse is not standing at the wheel. */
  const REACH = 3.2;
  function nearestHelm(px, pz) {
    const cars = CBZ.cityCars;
    if (!cars) return null;
    const P = CBZ.player;
    let transfer = null, best = null, bd = REACH * REACH, bx = 0, by = 0, bz = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || !c.pos || !c.group) continue;
      const rx = c.pos.x - px, rz = c.pos.z - pz;
      const reject = Math.pow((c._hullSpec ? c._hullSpec.loa : 40) * 0.75 + REACH, 2);
      if (rx * rx + rz * rz > reject) continue;
      if (!CBZ.isMarineHull || !CBZ.isMarineHull(c)) continue;
      const S = specOf(c);
      if (!S || !S.helm) continue;
      if (!c._deckRig) CBZ.marineHulls.ensureDeck?.(c);
      const step = sternContact(c, S, P, false);
      if (step) {
        const d = (step.x - px) ** 2 + (step.z - pz) ** 2;
        if (d < bd) { bd = d; transfer = step; }
        continue;
      }
      if (!freeHelm(c) || P.grounded===false || !c._deckRig?.contains(P.pos.x,P.pos.y,P.pos.z)) continue;
      const w = c._deckRig.worldOf(S.helm.x,S.helm.y,S.helm.z);
      if (!w) continue;
      const dx = w.x - px, dz = w.z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= bd || d2>2.4**2) continue;
      // helm.y is the EYE; your pos is your FEET — the ~1.2-1.7 m between
      // them is the same floor. Keep a raised helm off the lower saloon
      // card, even on a short flybridge only two metres above its sole.
      if (Math.abs((w.y - 1.45) - P.pos.y) > 1.05) continue;
      transfer = null; bd = d2; best = c; bx = w.x; by = w.y; bz = w.z;
    }
    if (transfer) return transfer;
    return best ? { car: best, x: bx, y: by, z: bz, name: "The helm" } : null;
  }

  let wired = false;
  function wire() {
    if (wired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    wired = true;
    const I = CBZ.interactions;
    CBZ.boatHelmZone={
      id: "boat-helm", kind: "boatHelm", radius: REACH, thumb: true,
      find: function (px, pz) {
        if (!on()) return null;
        if (!CBZ.game || CBZ.game.mode !== "city") return null;
        const P = CBZ.player;
        if (!P || P.driving || P._swim || P.dead) return null;
        return nearestHelm(px, pz);
      },
      options: [{
        id: "helm-take", slot: "e",
        canShow: function (t) { return !!(t && t.car && !t.car.dead && CBZ.cityEnterVehicle); },
        label: function (t) { return t && t.transfer || "Steer"; },
        onSelect: function (t) {
          const P = CBZ.player;
          if (!t || !t.car || t.car.dead || !P || P.driving || P.dead || P._swim) return;
          if (t.transfer) {
            // The menu can outlive its target. Recheck the two moving
            // surfaces at selection time, including direction of travel.
            const S = specOf(t.car), step = S && sternContact(t.car, S, P, false);
            if (!step || step.transfer !== t.transfer) return;
            placeFeet(P, step); return;
          }
          const now=nearestHelm(P.pos.x,P.pos.z);
          if (now?.car===t.car && !now.transfer && freeHelm(t.car)) CBZ.cityEnterVehicle?.(t.car);
        },
      }],
    };
    I.registerZone(CBZ.boatHelmZone);
    if (I.describe) I.describe("boatHelm", function (t) {
      const c = t && t.car;
      const name = (c && c.model && c.model.name) || "the boat";
      if (t && t.transfer) return { label: name };
      return { label: "Wheel", note: c && c.owned ? "Your boat, your water" : name };
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(37.36, function () { wire(); });
  wire();
})();

/* A bow ramp is a moving floor. Reuse the hull's walking rig and the
   vehicle hold's cargo locks, including drive-on and drive-off ownership. */
(function (C,T) {
  "use strict";
  if (!C || !T || !C.onUpdate) return;
  const F=.95, Z=11.8, LEN=4.4, active=new Map(), point=new T.Vector3();
  const landing=b=>b && (b._naval==="landing" || b.detailStyle==="landing" || b._hullSpec?.key==="landing" || b.model?.detailStyle==="landing");
  const stopped=b=>Math.abs(b.v||0)<1.6;
  const clamp=t=>Math.max(0,Math.min(1,t));
  const local=(s,p)=>s.group.worldToLocal(point.copy(p));
  const world=(s,x,y,z)=>s.group.localToWorld(point.set(x,y,z));
  function ground(x,z,y) {
    const top=C.builtTopAt?.(x,z,y+1.2);
    if(Number.isFinite(top) && Math.abs(y-top)<1.7) return top;
    if(C.cityWaterAt?.(x,z)) return NaN;
    return C.floorAt?.(x,z,y) || 0;
  }
  function shore(s,x,z) {
    const p=world(s,x,F,z);
    const y=ground(p.x,p.z,p.y);
    return Math.abs(p.y-y)<1.7 ? y : NaN;
  }
  // dry ground, or the bottom where men are to go in up to the thigh (storm)
  function under(s,x,z) {
    const y=shore(s,x,z);
    if(Number.isFinite(y) || !s.bed) return y;
    const p=world(s,x,F,z);
    return s.bed(p.x,p.z);
  }
  function onDeck(b,r) {
    const s=active.get(b);
    if(!s || !r.pos) return false;
    const p=local(s,r.pos);
    return Math.abs(p.x)<3 && p.z>-5.5 && p.z<(s.h.open?16.4:11.9) && Math.abs(p.y-F)<1.7;
  }
  function setup(b) {
    if(!landing(b) || b.dead || b._stab?.capsized || b._stab?.flooded || !b.group?.parent) return null;
    const existing=active.get(b);
    if(existing?.group===b.group) return existing;
    const group=b.group, pivot=group.getObjectByName("landing_ramp");
    if(!pivot || !C.vehicleHold) return null;
    if(!b._deckRig){
      const spec=C.marineHulls?.get("landing")?.deck;
      if(!spec) return null;
      const rig=C.movingPlatform?.(group,{...spec,marine:true});
      if(!rig || rig.inert) return null;
      b._deckRig=rig;
    }
    const rig=b._deckRig, gate=rig.wall("landing_gate");
    const s={b,group,rig,job:null,bed:null};
    const h=C.vehicleHold(b,{
      id:"landing-"+group.id,label:"Landing craft",sharedRig:rig,manual:true,
      floor:{x:0,z:3.15,w:5.8,d:17.3,top:F},roof:5.8,
      ramp:{node:pivot,deckId:"landing_ramp",sillZ:Z,sillTop:F,dir:1,w:5.7,len:LEN,closedRx:-Math.PI/2,openRx:.21,seconds:2.2},
      allowRamp(open) {
        if(s.job || b.dead) return false;
        if(open) return stopped(b);
        const p=C.player;
        if(p?.pos && !p.driving) {
          const q=local(s,p.pos);
          if(q.z>Z-.3 && q.z<Z+LEN+.2 && Math.abs(q.x)<3 && Math.abs(q.y-F)<1.5) return false;
        }
        const t=C.cityArmorRec?.();
        return !t || !onDeck(b,t);
      },
      describe(occ) {
        return {label:"Landing craft",note:(occ.vehicles?"Tank · ":"")+occ.actors+"/8 aboard"};
      }
    });
    if(!h || h.inert) return null;
    const H=h._hold;
    s.h=h; s.H=H;
    H.onRamp=t=>{
      if(gate) gate.off=t>.98;
      if(t<.85 && H.rampWant) {
        const y=under(s,0,16.1);
        const dy=Number.isFinite(y)?world(s,0,F,16.1).y-y:F;
        H.ramp.openRx=Math.asin(Math.max(-.38,Math.min(.38,dy/LEN)));
      }
    };
    H.fitVehicle=(r,e)=>{
      if(H.vehicles.length || r.kind!=="tank" || r.destroyed || r._aiActive || r.fuse>0) return false;
      const p=e.local.p, q=e.local.q, c=Math.abs(1-2*(q.x*q.x+q.y*q.y)), a=Math.abs(2*(q.x*q.z+q.y*q.w));
      const w=(r.footW||3.7)*.5,d=(r.footL||8)*.5,hw=w*c+d*a,hd=w*a+d*c;
      if(Math.abs(p.x)+hw>2.3 || p.z-hd< -5.5 || p.z+hd>Z || Math.abs(p.y-F)>.45) return false;
      p.y=F;
      e.box={x:p.x,z:p.z,hw,hd,y0:F,y1:F+2.6};
      e.unstrap=rig.interiorWall(e.box);
      return true;
    };
    active.set(b,s);
    return s;
  }
  function status(b) {
    const s=setup(b);
    if(!s) return null;
    const soldiers=s.H.actors.filter(a=>!a.dead && a._npcAttached?.parent===s.group);
    const tank=s.H.vehicles[0]?.rec||null;
    return {open:s.h.open,busy:!!s.job,tank,soldiers,count:soldiers.length};
  }
  function ramp(b,open=true,bed=null) {
    const s=setup(b);
    if(!s) return false;
    s.bed=bed;
    return !!s.H.rampWant===!!open || (open?s.h.openRamp():s.h.closeRamp());
  }
  function load(b,tank,actors=[]) {
    const info=status(b), s=active.get(b);
    if(!info || s.job || (tank && info.tank) || !Array.isArray(actors) || new Set(actors).size!==actors.length ||
       actors.length+s.H.actors.length>8 || (!tank && !actors.length)) return false;
    if(actors.length && (!C.npcLife?.attach || actors.some(a=>!a?.group || a.dead || a.inCar || a._npcAttached))) return false;
    if(tank) {
      if(tank.kind!=="tank" || !tank.group?.parent || tank._heldBy || tank.destroyed || tank._aiActive || C.cityArmorRec?.()===tank) return false;
      const g=tank.group, pos=g.position.clone(), q=g.quaternion.clone();
      tank._detachForHold?.(tank);
      g.position.copy(world(s,0,F,2.2));
      s.group.getWorldQuaternion(g.quaternion);
      if(!s.h.latchVehicle(tank)) {
        g.position.copy(pos); g.quaternion.copy(q);tank._parkAfterHold?.(tank); return false;
      }
      tank.heading=b.heading||0;tank.v=0;
      if(tank.pos!==g.position) tank.pos.copy(g.position);
    }
    for(const actor of actors) {
      let n=0;
      while(s.H.actors.some(a=>a._landingSeat===n)) n++;
      const x=n%2?2.5:-2.5,z=-1+2*Math.floor(n/2);
      actor._landingSeat=n;
      s.h.attachActor(actor,{x,y:F,z,yaw:-Math.sign(x)*Math.PI/2,pose:"sit",cushionH:.45,floorBelow:0});
    }
    return true;
  }
  function clearPath(s,withTank) {
    const lanes=withTank ? [-2,0,2] : [-2,2];
    for(const x of lanes) for(const z of [16.15,18,21.5]){
      if(!Number.isFinite(shore(s,x,z))) return false;
    }
    return true;
  }
  function unload(b,done) {
    const info=status(b),s=active.get(b);
    if(!info?.open || s.job || !stopped(b) || !(info.tank || info.count) || !clearPath(s,info.tank)) return false;
    const ent=s.H.vehicles[0];
    s.job={time:0,done,ent,tank:info.tank,soldiers:info.soldiers,from:ent?.local.p.clone(),rot:ent?.local.q.clone()};
    b._landingBusy=true;
    if(info.tank) info.tank._landingBusy=true;
    for(const a of info.soldiers) {
      const anchor=a._npcAttached.anchor;
      anchor.pose="stand"; anchor.state="walk"; anchor.yaw=0;
      if(a.char) {a.char.sitting=false;a.char.seatRef=null;}
    }
    return true;
  }
  function height(s,x,z) {
    if(z<=Z) return F;
    const r=s.H.ramp.openRx,d=LEN*Math.cos(r);
    if(z<=Z+d) return F-(z-Z)*Math.tan(r);
    const y=under(s,x,z);
    return Number.isFinite(y)?F+y-world(s,x,F,z).y:F-LEN*Math.sin(r);
  }
  /* UNDER FIRE nobody waits for dry sand. ready: they are on their feet at the
     ramp before it drops. storm: they run off either side of the tank, the
     front rank first, each his own man the moment he is past the end of the
     ramp (o.off); the tank goes down it between them and on to o.to metres
     ahead of the hull's middle. o.bed(x,z): how high the bottom is. */
  function ready(b) {
    const info=status(b);
    if(!info) return;
    for(const a of info.soldiers) {
      const h=a._npcAttached.anchor;
      h.pose="stand"; h.state="walk"; h.yaw=0;
      if(a.char) {if(C.rigEase)C.rigEase(a.char,a.group);a.char.sitting=false;a.char.seatRef=null;}
      a.group.rotation.y=0;
    }
  }
  function storm(b,o) {
    const info=status(b),s=active.get(b);
    if(!info?.open || s.job || !stopped(b) || !info.count) return false;
    ready(b);
    s.bed=o.bed||null;
    const ent=s.H.vehicles[0],front=Math.max(...info.soldiers.map(a=>a._landingSeat>>1));
    s.job={storm:true,time:0,done:o.done,off:o.off,to:o.to||21.5,ent,tank:info.tank,soldiers:info.soldiers,from:ent?.local.p.clone(),rot:ent?.local.q.clone(),z:ent?ent.local.p.z:0,v:0};
    for(const a of info.soldiers) {const n=a._landingSeat;a._offT=.15+(front-(n>>1))*.62+(n%2)*.26+((n*7)%5)*.05;}
    b._landingBusy=true;
    if(info.tank) info.tank._landingBusy=true;
    return true;
  }
  function stormOff(s,dt) {
    const j=s.job,t=j.time+=dt,end=Z+LEN*Math.cos(s.H.ramp.openRx);
    let aboard=0;
    for(const a of j.soldiers) {
      if(a.dead || a._npcAttached?.parent!==s.group) continue;
      const anchor=a._npcAttached.anchor,sign=a._landingSeat%2?1:-1,go=t-a._offT;
      if(go>0) {
        const v=Math.min(3.7,1.2+go*5);
        anchor.z+=v*dt; anchor.walkSpeed=v;
        anchor.x+=(sign*(2.5+clamp((anchor.z-Z)/3)*.45)-anchor.x)*Math.min(1,dt*4);
      } else anchor.walkSpeed=0;
      anchor.y=height(s,anchor.x,anchor.z);
      a.group.position.set(anchor.x,anchor.y,anchor.z);
      a.group.rotation.y=0;
      if(anchor.z<end) {aboard++;continue;}
      a.group.updateWorldMatrix(true,false);
      C.npcLife.detach(a,{state:"walk"});
      delete a._landingSeat; delete a._offT;
      const i=s.H.actors.indexOf(a); if(i>=0) s.H.actors.splice(i,1);
      a.group.rotation.set(0,s.b.heading||0,0);
      j.off?.(a);
    }
    let rolling=false;
    if(j.ent && j.tank._heldBy===s.H) {
      const e=j.ent;
      if(t>1.1) j.v=Math.min(3.0,j.v+dt*1.3,Math.sqrt(Math.max(0,j.to-j.z)*2.6)+.05);
      j.z=Math.min(j.to,j.z+j.v*dt); rolling=j.z<j.to-.03;
      const x=j.from.x*(1-clamp(t/3)),z=j.z,dy=height(s,x,z+2)-height(s,x,z-2);
      e.local.p.set(x,(height(s,x,z-2)+height(s,x,z+2))*.5,z);
      e.local.q.copy(j.rot).slerp(straight,clamp(t/1.5));
      e.local.q.multiply(pointQuat.setFromAxisAngle(X,-Math.atan2(dy,4)));
      if(e.box){e.box.x=x;e.box.z=z;}
    }
    if(!aboard && !rolling || t>22) finish(s,false);
  }
  function finish(s,lost) {
    const j=s.job, tank=j?.tank || s.H.vehicles[0]?.rec;
    const soldiers=s.H.actors;
    s.job=null; s.b._landingBusy=false;
    if(tank){
      tank._landingBusy=false;
      s.h.release(tank);
      if(tank.group?.parent && !tank.destroyed) {
        tank.group.rotation.set(0,s.b.heading||0,0);
        tank.heading=s.b.heading||0;
        if(!lost) tank.pos.y=under(s,0,j?.to||21.5);
        if(!Number.isFinite(tank.pos.y)) tank.pos.y=0;
        tank._parkAfterHold?.(tank);
      }
    }
    for(const a of soldiers){
      if(a._npcAttached?.parent!==s.group) continue;
      a.group.updateWorldMatrix(true,false);
      C.npcLife.detach(a,{state:a.dead?"dead":"walk"});
      delete a._landingSeat;
      if(!lost && !a.dead) {
        const y=ground(a.pos.x,a.pos.z,a.pos.y);
        if(Number.isFinite(y)) a.pos.y=y;
        a.group.rotation.set(0,s.b.heading||0,0);
      }
    }
    s.H.actors.length=0;
    j?.done?.(lost?null:{tank:tank&&!tank.destroyed?tank:null,soldiers:j.soldiers.filter(a=>!a.dead)});
  }
  // The player may drive in and get out normally. From the helm a parked
  // friendly tank aligned with the bow can also reverse up the ramp, along
  // with nearby followers boarding through the two side lanes.
  function waiting(s) {
    let tank=null;
    const soldiers=[];
    if(!s.H.vehicles.length) for(const v of C.cityMilitaryVehicles||[]) {
      if(v?.kind!=="tank" || !v.group?.parent || !v.pos || v._heldBy || v._navalMission || v._landingBusy ||
          v.taken || v._aiActive || v.destroyed || v.fuse>0 || Math.abs(v.v||0)>.3 || !(v.owned || !v.hot || v._hatchOpen)) continue;
      const p=local(s,v.pos);
      if(Math.abs(p.x)<1 && p.z>16 && p.z<24 && Math.abs(p.y-F)<1.7 && Math.cos((v.heading||0)-(s.b.heading||0))>.94) { tank=v;break; }
    }
    if(s.H.actors.length<8) for(const a of C.cityPeds||[]) {
      if(!a?.pos || !a.group?.parent || a.dead || a.inCar || a._npcAttached || a._navalMission || a.kind==="dog" ||
         Math.abs(a.pos.x-s.b.pos.x)>25 || Math.abs(a.pos.z-s.b.pos.z)>25) continue;
      const p=local(s,a.pos);
      if(Math.abs(p.x)>4.5 || p.z<15.8 || p.z>23 || Math.abs(p.y-F)>1.7) continue;
      if(a.companion || a.recruited || C.cityOrders2?.worksForYou(a)) soldiers.push(a);
      if(soldiers.length+s.H.actors.length>=8) break;
    }
    return {tank,soldiers};
  }
  function board(s) {
    if(!s.h.open || !stopped(s.b) || s.job || s.b._navalMission) return false;
    const {tank,soldiers}=waiting(s);
    const from=tank && local(s,tank.pos).clone();
    const starts=soldiers.map(a=>local(s,a.pos).clone());
    if(!load(s.b,tank,soldiers)) return false;
    const ent=tank && s.H.vehicles[0];
    s.job={boarding:true,time:0,tank,ent,from,soldiers,starts};
    s.b._landingBusy=true;
    if(tank) tank._landingBusy=true;
    for(const a of soldiers){
      const anchor=a._npcAttached.anchor;
      anchor.pose="stand"; anchor.state="walk"; anchor.yaw=Math.PI;
      if(a.char) {a.char.sitting=false;a.char.seatRef=null;}
    }
    moveAboard(s,0);
    return true;
  }
  function moveAboard(s,dt) {
    const j=s.job,t=j.time+=dt,u=clamp(t/5.1);
    if(j.ent){
      const p=j.ent.local.p;
      p.lerpVectors(j.from,tankSeat,u); p.y=height(s,p.x,p.z);
      j.ent.box.x=p.x;j.ent.box.z=p.z;
      j.ent.local.q.setFromAxisAngle(X,-Math.atan2(height(s,p.x,p.z+2)-height(s,p.x,p.z-2),4));
      if(u===1) { p.y=F;j.ent.local.q.identity();j.tank._landingBusy=false; }
    }
    j.soldiers.forEach((a,i)=>{
      if(a.dead || a._npcAttached?.parent!==s.group) return;
      const anchor=a._npcAttached.anchor,n=a._landingSeat,p=j.starts[i],x=n%2?2.5:-2.5;
      anchor.x=p.x+(x-p.x)*clamp(t/.95);
      anchor.z=p.z+(-1+2*Math.floor(n/2)-p.z)*u;
      anchor.y=height(s,anchor.x,anchor.z);
      a.group.position.set(anchor.x,anchor.y,anchor.z);
      if(u===1) {
        anchor.yaw=-Math.sign(x)*Math.PI/2;anchor.pose=anchor.state="sit";
        if(a.char){a.char.sitting=true;a.char.seatRef={cushion:.45,floorBelow:0};}
      }
      a.group.rotation.y=anchor.yaw;
      anchor.walkSpeed=u<1?Math.abs(-1+2*Math.floor(n/2)-p.z)/5.1:0;
    });
    if(u===1) { s.b._landingBusy=false;s.job=null; }
  }
  const tankSeat=new T.Vector3(0,F,2.2);
  const straight=new T.Quaternion();
  function rollOff(s,dt) {
    const j=s.job, t=j.time+=dt;
    if(j.ent && j.tank._heldBy===s.H) {
      const e=j.ent,u=clamp(t/4.8),z=j.from.z+(21.5-j.from.z)*u;
      const x=j.from.x*(1-u),dy=height(s,x,z+2)-height(s,x,z-2);
      e.local.p.set(x,(height(s,x,z-2)+height(s,x,z+2))*.5,z);
      e.local.q.copy(j.rot).slerp(straight,clamp(t/1.5));
      e.local.q.multiply(pointQuat.setFromAxisAngle(X,-Math.atan2(dy,4)));
      if(e.box){e.box.x=x;e.box.z=z;}
    }
    for(const a of j.soldiers) {
      if(a.dead || a._npcAttached?.parent!==s.group) continue;
      const n=a._landingSeat, row=Math.floor(n/2), sign=n%2?1:-1;
      const anchor=a._npcAttached.anchor, start=-1+2*row;
      const z=Math.min(17.5+1.2*row,start+t*4),x=sign*(2.5+clamp((z-15)/2)*.85);
      anchor.x=x; anchor.z=z; anchor.y=height(s,x,z);
      a.group.position.set(x,anchor.y,z);
      a.group.rotation.y=0;
      anchor.walkSpeed=z<17.5+1.2*row?4:0;
    }
    if(t>=5.1) finish(s,false);
  }
  const X=new T.Vector3(1,0,0),pointQuat=new T.Quaternion();
  C.landingCraft={load,unload,ramp,ready,storm,status,onDeck};
  function cargoAction(s) {
    if(!s || !s.h.open || s.b._navalMission || s.job || !stopped(s.b)) return null;
    if(s.H.vehicles.length || s.H.actors.length) {
      if(!clearPath(s,!!s.H.vehicles.length)) return null;
      return {id:"landing-unload",label:"Land cargo",fn:()=>unload(s.b)};
    }
    const q=waiting(s);
    if(q.tank || q.soldiers.length) return {id:"landing-load",label:q.tank?"Load tank":"Board crew",fn:()=>board(s)};
    return null;
  }
  C.navalCargoWords=b=>{
    const s=setup(b);
    if(!s || s.job || b._navalMission || !(s.h.open || s.h.closed)) return [];
    const rows=[];
    if(s.H.spec.allowRamp(!s.h.open)) rows.push({id:"landing-ramp",label:s.h.open?"Raise ramp":"Lower ramp",fn:()=>ramp(b,!s.h.open)});
    const action=cargoAction(s); if(action) rows.push(action);
    return rows;
  };
  C.interactions?.register("vehhold",{
    id:"landing-cargo",slot:"i",thumb:true,
    canShow:h=>!!cargoAction(active.get(h?._hold?.rec)),
    label:h=>cargoAction(active.get(h?._hold?.rec))?.label,
    onSelect:h=>cargoAction(active.get(h?._hold?.rec))?.fn()
  });
  // Buoyancy writes the hull tilt late in the frame, after the ordinary
  // vehicle hold pass. Keep the tank planted on that final deck pose.
  C.onUpdate(38.81,()=>{
    for(const s of active.values()) if(s.H.vehicles.length) s.h.syncMounted();
  });
  let scan=0;
  C.onUpdate(12.68,dt=>{
    if((scan-=dt)<=0 && C.game.mode==="city") {
      scan=.4;
      for(const b of C.cityCars||[]) if(landing(b) && !active.has(b)) setup(b);
    }
    for(const [b,s] of active) {
      if(b.dead || !s.group.parent || s.group!==b.group || C.game.mode!=="city" || b._stab?.capsized || b._stab?.flooded) {
        finish(s,true);s.h.dispose();active.delete(b);
        if(b.hold===s.h) b.hold=null;
        continue;
      }
      if(s.job?.boarding) moveAboard(s,dt);
      else if(s.job?.storm) stormOff(s,dt);
      else if(s.job) rollOff(s,dt);
      else if(!stopped(b) && s.H.rampWant) s.h.closeRamp();
    }
  });
})(window.CBZ,window.THREE);
