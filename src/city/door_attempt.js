// The door owns its lock and consequences. This layer only turns and poses
// the player, using the same hand and foot contact solvers as the other verbs.
(function (C) {
  "use strict";
  if (!C || C.doorAttempt) return;
  let reach = null, strike = null;
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x*x*(3-2*x); };
  const able = (p,ch) => C.game.mode === "city" && p?.pos && ch?.group && !p.dead && !p.driving &&
    !p.seated && !p.swimming && !p.prone && !p._mountedAnimal && !ch.cuffed && !ch.fall?.on &&
    !ch.traversePose && !p._aircraft && !(p.ko > 0 || p.stun > 0 || p._phys?.down > 0);

  // World point at the handle or impact spot. Leave y out for a standard
  // handle or a waist-high kick. onContact lets the latch react on the beat.
  C.doorAttempt = function (at, kick, gives, onContact) {
    const p = C.player, ch = C.playerChar, V = C.verbs;
    if (!at || !V || !able(p,ch) || ch.kickT > 0 || ch.punchT > 0) return false;
    if (reach && !reach.h.done) {
      if (!kick) return false;
      // A tap during the failed handle pull should still throw the kick.
      reach.h.release();
      reach=null;
    }
    const dx = at.x-p.pos.x, dz = at.z-p.pos.z, d = Math.hypot(dx,dz);
    const scale = (ch.metric?.height || 1.82)/1.82;
    if (!(d > .04 && d <= (kick ? .88*scale+.8 : .61*scale+.9))) return false;
    // A jamb can constrain the contact point. Aim across the remaining
    // offset with the limb while both steps stay normal to the door.
    const x = at.nx ?? dx/d, z = at.nz ?? dz/d, depth = dx*x+dz*z;
    const yaw = Math.atan2(dx,dz), floor = p.pos.y || 0;
    const y = Number.isFinite(at.y) && at.y > floor+.2 ? at.y : floor+(kick ? .88*scale : 1.03);
    const contact = () => { if (onContact && able(p,ch)) onContact(!!gives); };
    if (kick && CBZ.riotShield && CBZ.riotShield.held(ch)) {              // (behind a shield it is the shield that goes into the door)
      const back = .60*scale;
      return !!V.strike(p,null,{kind:"shieldFace",heavy:true,at,standAt:{x:at.x-x*back,z:at.z-z*back},faceYaw:yaw,onBeat(){if(!gives)ch.freezeT=Math.max(ch.freezeT||0,.05);contact();}});
    }
    if (kick) {
      if (!V.kick) return false;
      const across = dx*z-dz*x, legReach = .86*scale;
      const back = Math.sqrt(Math.max(.45*.45,legReach*legReach-across*across));
      const standAt = { x:p.pos.x+x*(depth-back), z:p.pos.z+z*(depth-back) };
      const facing = Math.atan2(at.x-standAt.x,at.z-standAt.z);
      // The leg solver aims the ankle. The ball of the boot is above
      // that point and trails it as the shin extends from the bent knee.
      const boot = {x:at.x+x*.009*scale,y:y-.057*scale,z:at.z+z*.009*scale};
      const swing = V.kick(p,null,{kind:"kick", heavy:true, at:boot, standAt, faceYaw:facing,
        onBeat() {
          // The boot stops against a solid door. A broken latch lets the
          // strike follow through without that check.
          strike=null;
          if (!gives) ch.freezeT = Math.max(ch.freezeT || 0,.044);
          contact();
        }});
      if (swing) {
        strike = boot;
        // The planted step now owns translation. Coasting on the last
        // walking velocity as well would slide the supporting foot.
        if (p.grounded) p._velX = p._velZ = 0;
      }
      return !!swing;
    }
    if (!V.touch) return false;
    // Grip the lever from above. A vertical palm against a horizontal
    // bar puts the wrist past its joint limit on a taller body.
    const h = V.touch(p,{point:{x:at.x,y,z:at.z}, normal:{x:-x*.34,y:.94,z:-z*.34}, axis:{x:z,y:0,z:-x},
      kind:"handle", look:true, lean:.09, step:false, hold:gives ? .18 : .34, onTouch:a=>{if(a)contact();}});
    if (!h) return false;
    const yaw0 = ch.group.rotation.y, turn = yaw-yaw0+(h.arm==="l"?-1:1)*.21;
    // Leave collision clearance for the closed door. Use the swept mover,
    // including on the approach, instead of writing an absolute root pose.
    const clearance = Math.max((p.radius||.38)+.06,.56*scale);
    const step = Math.min(.9,Math.max(0,depth-clearance));
    reach = {h,p,ch,x,z,y,gives,clearance,yaw0,angle:Math.atan2(Math.sin(turn),Math.cos(turn)),step,last:0};
    return true;
  };

  // The foot starts returning immediately after impact. On a slower
  // screen a single step of the animation clock can skip full extension.
  // Land one frame on contact before physics (10) animates the player.
  C.onUpdate(9.95, dt=>{
    if (!strike) return;
    const ch=C.playerChar;
    if (!ch || ch.kickAim!==strike || !(ch.kickT>0)) { strike=null; return; }
    const remaining=ch.kickDur*(1-C.meleePoses.kickImpactP)-1e-7;
    if (ch.kickT>remaining) ch.kickT=Math.max(ch.kickT,remaining+(C.feelDt??dt));
  });

  // After the ordinary walk, just before verbs_pickup.js plants the palm.
  C.onUpdate(91.58,dt=>{
    const a = reach;
    if (!a) return;
    const {h,p,ch,x,z} = a;
    if (h.done || !able(p,ch) || C.playerChar!==ch || ch.kickT>0 || ch.punchT>0) {
      if (!h.done) h.release();
      reach=null;
      return;
    }
    const t = h.t+dt, u = ease(t/(h.T.reach*.84));
    if (t < h.T.reach+h.T.hold) ch.group.rotation.y = a.yaw0+a.angle*u;
    if (a.step>0 && u>a.last && C.bodyMove) {
      const dist = (h.point.x-p.pos.x)*x+(h.point.z-p.pos.z)*z;
      const step = Math.min(a.step*(u-a.last), dist-a.clearance);
      if (step>0) {
        C.bodyMove(p.pos,step*x,0,step*z,{posture:"stand",radius:p.radius||.38});
        ch.group.position.x = p.pos.x; ch.group.position.z = p.pos.z;
      }
      a.last=u;
    }
    const after = t-h.T.reach;
    if (after<0) return;
    const press = ease(after/.095)*(1-ease((after-.11)/.13));
    const stop = a.gives?0:ease((after-.10)/.09)*(1-ease((after-.19)/.14));
    h.point.y = a.y-.038*press;
    h.spec.lean = .09+.13*press;
    // A failed push rocks the shoulders back while the hand is still on.
    if (stop>0) {
      ch.body.rotation.x = -.15*stop;
      h.spec.lean=0;
      C.lockCharacterHips?.(ch);
    }
  });
})(window.CBZ);
