/* A two-car sprint along real asphalt. Use the traffic car's route driver
   throughout, including while drawing level. Nothing sets either pose. */
(function () {
  "use strict";
  const C = window.CBZ;
  const along = (q, p) => (p.x-q.road.x)*q.fx + (p.z-q.road.z)*q.fz;
  const side = (q, p) => q.road.vertical ? p.x-q.road.x : p.z-q.road.z;
  const facing = (q, c) => q.fx*Math.sin(c.heading) + q.fz*Math.cos(c.heading);
  const width = c => (c._visualDims || c.dims)?.width || 2;
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  function place(q, s, off, out = {}) {
    out.x = q.road.x + q.fx*s + (q.road.vertical ? off : 0);
    out.z = q.road.z + q.fz*s + (q.road.vertical ? 0 : off);
    return out;
  }

  // Advance across adjacent road records only while BOTH lanes still fit.
  // Touching a crossing, parallel frontage road or a dead end cannot extend a run.
  const near = [];
  function corridor(q, a, b) {
    const r = q.road, p = {}, limit = a + 720;
    let end = r.len/2;
    for (let i=0; i<12 && end<limit && C.roadsNear; i++) {
      place(q, end+1, 0, p);
      let next = end;
      for (const t of C.roadsNear(p.x,p.z,4,near)) {
        if (t === r || !!t.vertical !== !!r.vertical || t.w < r.w-.1 ||
            !!t.median !== !!r.median || t.elevated || Math.abs(side(q,t)) > .15) continue;
        const centre = along(q,t);
        if (centre - t.len/2 > end+.25 || centre + t.len/2 <= next+.1 || !C.roadOpen(t)) continue;
        next = centre + t.len/2;
      }
      if (next === end) break;
      end = next;
    }
    end = Math.min(end, limit);
    for (let s=Math.min(a,b); s<end; s+=6) {
      place(q,s,q.lane,p);
      if (!C.roadPointOpen(p.x,p.z)) return s-6;
      place(q,s,q.home,p);
      if (!C.roadPointOpen(p.x,p.z)) return s-6;
    }
    return end;
  }

  // Before pulling out, look for a car in the gap or bearing down the
  // opposite lane. Further traffic is live and handled by the route driver.
  function clear(q, lane, a, b) {
    for (const c of C.cityCars) {
      if (c === q.player || c === q.rival || !c.pos || c.dead || c.boat || c.airClass) continue;
      const s = along(q,c.pos);
      if (s < Math.min(a,b)-32 || s > Math.max(a,b)+170 ||
          Math.abs(side(q,c.pos)-lane) > (width(c)+width(q.rival))/2+.5) continue;
      const v = (c.v || 0)*facing(q,c) - Math.max(0,q.player.v || 0);
      if (s > Math.min(a,b)-7-clamp(v*2,0,24) && s < Math.max(a,b)+10+clamp(-v*10,0,160)) return false;
    }
    return true;
  }
  function line(q) {
    const a = along(q,q.player.pos), b = along(q,q.rival.pos);
    const gap = Math.abs(side(q,q.player.pos)-side(q,q.rival.pos));
    q.aligned = Math.abs(a-b) <= 2.4 && gap >= q.space && gap < 6.9 &&
      facing(q,q.player) > .9 && facing(q,q.rival) > .9 && Math.abs(q.player.v-q.rival.v) < 3.8;
    q.origin = (a+b)*.5;
    place(q,q.origin,q.mid,q.start);
    place(q,q.origin+q.distance,q.mid,q.finish);
  }

  function plan(player, rival) {
    const road = rival?.road;
    if (!road || !rival.ai || !rival.driver || rival.player || rival === player || !player?.pos || !rival.pos ||
        rival.dead || rival._routeDrive || rival._streetCourse || rival._streetHandover || rival._knock ||
        rival.turning || rival._uturn || rival._round || rival._drvOut || rival._driveby ||
        rival.wreckT > 0 || rival._onFire || rival._flats || rival._heldBy || road.elevated ||
        !C.roadOpen(road) || !Number.isFinite(player.heading+rival.heading)) return null;
    const dir = (road.vertical ? Math.cos(rival.heading) : Math.sin(rival.heading)) > 0 ? 1 : -1;
    const q = { player, rival, driver:rival.driver, road, dir, fx:road.vertical ? 0 : dir, fz:road.vertical ? dir : 0,
      start:{}, finish:{}, elapsed:0, playerM:0, rivalM:0, winner:null, reason:"", green:false };
    const a = along(q,player.pos), b = along(q,rival.pos), u = side(q,player.pos), v = side(q,rival.pos);
    const L = C.roadLanes(road), room = q.half = L.width/2;
    const gap = a-b, speed = Math.max(0,player.v || 0);
    q.space = (width(player)+width(rival))/2+.38;
    const length = ((player._visualDims || player.dims)?.length || 4.6) + ((rival._visualDims || rival.dims)?.length || 4.6);
    const pullOut = Math.max(8, 11.6+.5*(length-9)+.3*Math.max(0,rival.v-6)-speed*1.1);
    if (gap > 26 || gap < -Math.min(9,2.2+speed) || facing(q,player) < .82 || facing(q,rival) < .85 ||
        Math.abs(a) > road.len/2+1 || Math.abs(u)+width(player)*.5 > room+.1 ||
        Math.abs(v)+width(rival)*.5 > room+.1 || Math.abs(u-v)>7 ||
        (Math.abs(u-v)<q.space && gap<pullOut)) return null;

    // Prefer the driver's own lane. Borrow a clear opposing lane only on
    // undivided two-lane streets. Never steer through the other challenger.
    let best = Infinity;
    for (let i = L.lanesPerDir === 1 && !L.median && !road.oneWay ? -1 : 0; i<L.lanesPerDir; i++) {
      const lane = C.roadLaneCenter(road, i<0 ? -dir : dir, Math.max(0,i)), d = Math.abs(lane-u);
      if (d < q.space || d > 6.8 || Math.abs(lane)+width(rival)/2+.12 > room ||
          (L.median && (lane*u <= 0 || lane*v <= 0)) ||
          ((v-u)*(lane-u) < 0 && Math.abs(v-u)>q.space && gap<10) ||
          (Math.abs(lane-v)>2 && gap<8) || !clear(q,lane,a,b)) continue;
      const score = Math.abs(lane-v)+d*.3;
      if (score < best) { best = score; q.lane = lane; }
    }
    if (best === Infinity) return null;
    q.home = u;
    q.mid = (u+q.lane)/2;
    q.end = corridor(q,a,b);
    // Price the distance before the window opens. A rolling start consumes
    // road while talking and a fast car needs room to slow past the stripe.
    const free = q.end-Math.max(a,b)-speed*(9+Math.max(0,gap)/6);
    q.distance = Math.min(400, Math.floor((free-14)/1.42/10)*10);
    if (q.distance < 80) return null;
    line(q);
    return q;
  }

  function start(q) {
    const c = q?.rival;
    if (!c || q.route || c._streetCourse || c._routeDrive || !c.ai || c.driver !== q.driver || c.dead) return false;
    const a = place(q,along(q,c.pos)-10,q.lane), b = place(q,q.end-2,q.lane);
    const P = C.roadGraph.path([a,b],null,null);
    const perf = q.perf = C.cityCarPerf(c), skill = clamp(q.driver.aggr ?? .35,0,1);
    q.pace = .91 + .09*skill;
    q.reaction = .36 - .21*skill;
    q.hurt = {};
    q.feel = c._playerCarFeel || C.cityFeelFor(c.group?.userData?.carStyle || C.cityInferCarStyle(c));
    q.dyn = C.carDyn.newState();
    q.params = {};
    q.pedals = {};
    q.route = C.cityRouteDrive(c, {
      mode:"street", goalX:b.x, goalZ:b.z, heed:false, allowOffRoad:false, dirty:false,
      capTop:perf.top, topV:perf.top, latA:8, brakeA:perf.brake,
      route:{kind:"road", P, capC:P.caps(perf.top,8,perf.brake,1), tx:b.x,tz:b.z,at:C.now || 0}
    });
    if (!q.route) return false;
    c._streetCourse = q;
    return true;
  }

  // Called once by stepRouteDrive, before its traffic and obstacle checks.
  // The car's own performance and damage limit it. No speed boost for losing.
  function speed(q,dt) {
    const c = q.rival, rd = q.route, perf = q.perf, hurt = C.carDrive(c,q.hurt);
    if (!(dt>0)) return c.v;
    rd.brakeA = Math.max(2,perf.brake*hurt.brake);
    rd.latA = 8*Math.min(hurt.gripF,hurt.gripR);
    if (q.green) {
      // The pursuit driver's ideal pull skips shifts and tyre limits. Use the
      // player gearbox, torque curve and traction here instead. Steer/avoid/
      // collide in stepRouteDrive, which can only reduce this achievable speed.
      const D = C.cityCarDynamics(c,q.feel), CD = C.carDyn, S = q.dyn, input = q.pedals;
      const P = CD.params(D,q.feel.dyn || q.feel.class,q.params);
      if (c._perfGearTorque) P.torque = c._perfGearTorque;
      P.engine *= hurt.power; P.fBias *= hurt.gripF; P.rBias *= hurt.gripR; P.brake *= hurt.brake;
      input.throttle = q.elapsed < q.reaction || c._flooded || C.fuelStarved?.(c) ? 0 : q.pace;
      if (D.limit > 0) input.throttle *= clamp(D.limit-c.v,0,1);
      input.air = !!(c._airborne && c._airY>.05 || c._offGround);
      const gx = c._terrGX || 0, gz = c._terrGZ || 0;
      S.vx = c.v; S.heading = c.heading;
      if (!input.air && (gx || gz)) S.vx -= 9.81*dt*(gx*Math.sin(c.heading)+gz*Math.cos(c.heading))/Math.sqrt(1+gx*gx+gz*gz);
      CD.step(S,input,P,dt);
      const achievable = Math.max(0,S.vx-(input.air ? 0 : hurt.drag*dt));
      rd.pull = Math.max(0,achievable-c.v)/dt;
      return achievable;
    }
    rd.pull = perf.pull(Math.max(0,c.v))*hurt.power*q.pace;
    const gap = along(q,q.player.pos)-along(q,c.pos);
    const target = Math.max(0,q.player.v*facing(q,q.player));
    return clamp(target + gap*1.25, 0, Math.min(20,target+8));
  }
  function finish(q, winner, reason) {
    q.winner = winner;
    q.reason = reason;
    return q;
  }
  function invalid(q, key, dt) {
    const c = q[key], p = c.pos, prev = q[key+"M"], s = along(q,p) - q.origin;
    const d = side(q,p);
    if (!Number.isFinite(s+d) || Math.abs(s-prev) > 2.8 + dt*Math.max(15,Math.abs(c.v || 0)+8)) return true;
    const off = Math.abs(d)>q.half+.3 || (q.road.median && d*q.lane<=0) ||
      Math.abs((p.y||0)-q[key+"Y"]) > 4 || !C.roadPointOpen(p.x,p.z);
    q[key+"Off"] = off ? (q[key+"Off"] || 0)+dt : 0;
    if (q[key+"Off"]>.32 || (off && s>=q.distance) || s < -16) return true;
    q[key+"M"] = s;
    if (s>=q.distance) q[key+"Time"] = q.elapsed + dt*(q.distance-prev)/(s-prev);
    return false;
  }
  function step(q,dt,green) {
    if (!q || q.winner || !q.route) return q;
    const p = q.player, c = q.rival;
    if (!p.pos || !c.pos || p.dead || c.dead || !c.ai || c.player || c.driver !== q.driver ||
        c._routeDrive !== q.route || c.npcDriver?.dead || c.npcDriver?.ko)
      return finish(q, !green ? "cancel" : p.dead ? "rival" : "player", "driver");
    if (!q.green) {
      line(q);
      if (Math.abs(along(q,p.pos)-along(q,c.pos)) > 28 || Math.abs(side(q,p.pos)) > q.half ||
          facing(q,p)<.7 || q.origin+q.distance+14 > q.end) return finish(q,"cancel","left");
      if (!green) return q;
      if (!q.aligned) return finish(q,"cancel","start");
      q.green = true;
      q.playerY = p.pos.y || 0;
      q.rivalY = c.pos.y || 0;
      q.playerM = along(q,p.pos)-q.origin;
      q.rivalM = along(q,c.pos)-q.origin;
      return q;
    }
    const badP = invalid(q,"player",dt), badR = invalid(q,"rival",dt);
    q.elapsed += dt;
    if (badP || badR) return finish(q,badP && badR ? "cancel" : badP ? "rival" : "player","course");
    if (q.playerTime != null || q.rivalTime != null) {
      const t = (q.playerTime ?? Infinity) - (q.rivalTime ?? Infinity);
      return finish(q, Math.abs(t)<.001 ? "draw" : t<0 ? "player" : "rival","finish");
    }
    if (q.elapsed > 45) return finish(q,"cancel","timeout");
    return q;
  }
  function stop(q) {
    const c = q?.rival;
    if (!c || c._streetCourse !== q) return;
    c._streetCourse = null;
    if (c._routeDrive !== q.route) return;
    C.cityClearRouteDrive(c,false);
    if (!c.dead && c.ai && !c.player && c.pos) {
      // Sets a lane target only. The normal traffic integrator steers back
      // to the correct side instead of moving a car across the street.
      if (!C.citySnapCarToRoad(c)) C.cityRouteDrive(c,{mode:"rejoin",topV:c.baseV || 10});
    }
  }
  C.streetCourse = { plan, start, step, stop, speed };
})();
