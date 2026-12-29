/* A technical's bed is open. Use the street character, wardrobe, grip
   solver and rifle at human viewing distances. The hull's cheap
   meshes remain the seat and turret transforms, also used at long range. */
(function (C, T) {
  "use strict";
  const point = new T.Vector3(), normal = new T.Vector3(), along = new T.Vector3();
  const hidden = new T.MeshBasicMaterial({visible:false});
  hidden._shared = true;
  let frame = -1, until = 0;

  // The spades move relative to the gunner as the barrel elevates and
  // he drops behind the shield. Traversing alone moves them together.
  function grips(r, post) {
    const gun = r.gun, y = post.anchor.position.y, pitch = gun.rotation.x;
    // The pedestal is only 81 cm from the inside of the side plates.
    // Step in on the sides and at the cab. Leave room for boots and heels.
    const angle = r.turret.rotation.y;
    const z = -Math.min(.84, .64 / Math.max(.01, Math.abs(Math.sin(angle))), .69 / Math.max(.01, -Math.cos(angle)));
    if (Math.abs(post.pitch - pitch) < .002 && Math.abs(post.y - y) < .001 && Math.abs(post.anchor.position.z - z) < .001) return;
    post.anchor.position.z = z;
    post.pitch = pitch;
    post.y = y;
    // Dropping behind the shield bends the knees. Counter-rotate the
    // ankles so both soles stay on the deck throughout the 7 cm drop.
    const bend = Math.acos(1 - (.003 + r.gunner.calm - y) / .834);
    for (const k of ["ll", "rl"]) {
      post.ch.parts[k].rotation.set(-bend,0,0);
      post.ch.low[k].rotation.x = 2 * bend;
      post.ch.feet[k].rotation.set(-bend,0,0);
    }
    gun.updateWorldMatrix(true, false);
    along.set(0, 0, 1).transformDirection(gun.matrixWorld);
    for (let s = -1; s <= 1; s += 2) {
      point.set(s * .065, 0, -.49).applyMatrix4(gun.matrixWorld);
      normal.set(s, 0, 0).transformDirection(gun.matrixWorld);
      C.charArmTo.plant(post.ch, point, s < 0 ? "r" : "l", normal, along, 1, "grip");
    }
  }

  function* build(i, seed, r) {
    const fit = C.cityOutfitFor({archetype:"militant", gender:"m", age:34, seed});
    const look = {...fit.colors, age:27 + seed % 14, gender:"m", skin:[0x99613d,0xac704b,0x845037,0xab754f,0x985737,0xac7550][i],
      hair:0x211713, hairStyle:"crop", beard:fit.groom?.beard || "stubble", face:(seed * 7 + i) % 61, bodySeed:57 + seed};
    const ch = yield* C.cityRigSteps(look, seed + 39, C.deviceClass === "phone" || i >= 4 ? 2 : 1);
    ch._lodExt = true;
    yield;
    // Prepare the carrier separately so it needn't share a tick with the head wrap.
    if (fit.worn && C.wornKit) { C.wornKit.geometry(ch, fit.worn, false); yield; }
    yield* C.cityDressSteps(ch, fit.colors, fit);
    yield;
    C.human.faceLod(ch, true);
    // The cab is viewed through tinted glazing. Keep the same face tier
    // as seated drivers. Exposed crew get the complete facial geometry.
    if (i >= 4) C.human.faceMid(ch, true);
    else {
      let work;
      C.human.faceSoon(ch, job => { work = job; });
      if (work) yield* work;
      C.human.faceMid(ch, false);
    }
    yield;
    ch.t = seed * .32;
    C.animChar(ch, 0, 1/30);
    const a = ch.parts, b = ch.low;
    if (i === 0) {
      ch.body.rotation.x = .09;
      ch.neck.rotation.x = -.18;
    } else if (i === 1) {
      a.rl.rotation.x = -.08; b.rl.rotation.x = 1.81;
      a.ll.rotation.x = -1.48; b.ll.rotation.x = 1.54;
      ch.neck.rotation.y = -.28;
    } else if (i >= 4) {
      // The wheel is 42 cm ahead of the driver's hip. The other man
      // braces against the dash and rests an arm on the sill.
      ch.group.scale.setScalar(.93);
      ch.body.rotation.x = -.12;
      ch.neck.rotation.y = i === 4 ? 0 : -.42;
      for (const k of ["ll","rl"]) { a[k].rotation.x = -1.91; b[k].rotation.x = 1.61; ch.feet[k].rotation.x = .30; }
    } else {
      for (const k of ["ll","rl"]) { a[k].rotation.x = -1.55; b[k].rotation.x = 1.61; }
      ch.neck.rotation.y = i === 2 ? .63 : -.52;
      ch.neck.rotation.x = -.12;
      a.ll.rotation.z = .15;
      a.rl.rotation.z = -.15;
      b.rl.rotation.x = 1.73;
    }
    // These origins are the hips, whereas pedestrians start at the soles.
    ch.group.name = "Technical crew";
    ch.group.position.y -= a.ll.getWorldPosition(point).y;
    if (i === 0) ch.group.position.y -= .044;
    if (i >= 4) ch.group.position.y -= .036;
    yield;
    if (i === 1) {
      // Same belt box as the one in the mount, rotated across his chest.
      const box = r.tk.ammo.clone();
      box.visible = true;
      box.rotation.y = Math.PI / 2;
      box.position.set(.12, .33 - ch.group.position.y, .51);
      ch.group.add(box);
      along.set(0,0,1);
      for (let s = -1; s <= 1; s += 2) {
        C.charArmTo.plant(ch, point.set(s * .15,.30,.34), s < 0 ? "r" : "l", normal.set(s,0,0), along, 1, "grip");
      }
    } else if (i >= 4) {
      along.set(0,0,1);
      for (let s = -1; s <= 1; s += 2) {
        if (i === 4) point.set(s * .18,.38,.39);
        else if (s < 0) point.set(-.39,.21,.19);
        else point.set(.13,.22,.51);
        C.charArmTo.plant(ch, point, s < 0 ? "r" : "l", normal.set(s,0,0), along, 1, i === 4 ? "grip" : "plant");
      }
    } else if (i >= 2) {
      const gun = C.buildActorWeapon("ak47");
      gun.name = "AK-47";
      ch.sockets.thirdPersonWeapon.add(gun);
      yield;
      yield* C.gunHold.prepareGrips(ch, gun);
      const turn = new T.Quaternion().setFromEuler(new T.Euler(i === 2 ? .26 : .36, -Math.PI/2 - .25, 0, "YXZ"));
      C.gunHold.free(ch, gun, point.set(-.14, i === 2 ? .25 : .28, .34), turn);
    }
    return ch;
  }

  C.cityTechnicalCrew = function (veh, immediate = false) {
    const r = veh.rig;
    if (!r || r.dead || veh.dead || !r.gunner || !r.figs || !r.root.parent && !immediate) return;
    const phone = C.deviceClass === "phone", cam = C.camera;
    const range = (phone ? 42 : 62) + (r.bedNear ? 10 : 0);
    const d2 = cam ? cam.position.distanceToSquared(veh.pos || r.root.position) : Infinity;
    const near = immediate || d2 < range * range;
    const cab = immediate || d2 < (r.cabNear ? 28 * 28 : 22 * 22);
    if (!near && !r.bedNear) return;
    const f = r.figs;
    if (!r.bedCrew && !(r.gunner.obj.visible || f.driver.visible || f.commander.visible || f.loader.visible || f.passenger[0].visible || f.passenger[1].visible)) return;
    const posts = r.bedCrew || (r.bedCrew = [r.gunner.obj, f.loader, ...f.passenger, f.driver, f.commander].map(anchor => ({anchor, far:anchor.material})));
    r.bedNear = near;
    r.cabNear = cab;
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i], a = p.anchor;
      if (!near || !a.visible || (i >= 4 && !cab)) {
        if (p.ch) {
          p.ch.group.visible = false;
          a.material = p.far;
          if (i === 0) { a.position.z = -.84; p.pitch = NaN; }
        }
        continue;
      }
      // One shared time allowance across the convoy. Never expose a
      // partially dressed rider or a second copy of the same person.
      if (!p.ch) {
        if (!immediate && frame !== C.now) { frame = C.now; until = performance.now() + (phone ? 1 : 2); }
        if (!immediate && performance.now() >= until) continue;
        if (!p.job) {
          const cast = r.seed % 2 ? [2,1,10,4,11,3] : [2,3,11,1,10,4];
          p.job = build(i, cast[i], r);
        }
        do {
          const step = p.job.next();
          if (step.done) {
            p.job = null;
            p.ch = step.value;
            a.add(p.ch.group);
            break;
          }
        } while (immediate || performance.now() < until);
        if (!p.ch) continue;
      }
      a.material = hidden;
      p.ch.group.visible = true;
      if (i === 0) grips(r, p);
    }
  };
})(window.CBZ, window.THREE);
