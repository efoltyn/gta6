// ============================================================================
// arena_fights.js — IRONJAW ARENA: a real, walk-in fight complex.
//
// WHY THIS EXISTS: fighting used to live only in a hidden betting menu — a
// feature you couldn't SEE. This puts it physically on the map, mirroring how
// the speedway island works: a landmass you can DRIVE or WALK to, with
// on-map interaction prompts. (This line used to say "drive/boat/walk" and
// two thirds of it were false: there was no road record and there is no water
// within 220 m of this place. Driving is real now — see THE SITE below. There
// is no boat and there must not be one; a pier on dry land is a lie.)
// It has a boxing ring (the ring is built here; every bout in it, the house
// card and your own, is run by games/boxing.js with its referee, bell, judges
// and corner: see CBZ.arenaRing below), an MMA cage the player can step into,
// a beast pit that stages creature-vs-creature bouts via CBZ.creatureFight,
// and a bounded cast of live grandstand spectators watching it all.
//
// THE BUILDING lives in city/arena_venue.js (raked bowl, concourse, roof,
// light rig, jumbotron, instanced crowd). THIS file owns the FIGHT SURFACES
// (ring / cage / pit), the island + causeway they sit on, the fight simulation
// and the interaction zones.
//
// THE ONE RULE THAT USED TO BE BROKEN — GEOMETRY AND BOUNDS ARE NOW ONE THING.
// Fighters are not constrained by the mesh; they're constrained by clamp
// functions. Those clamps used to be hand-typed magic numbers (3.2 / 5.2 / 7.4)
// with no link to the ropes/cage/wall they were meant to sit inside, so any
// resize silently desynced them. EVERY bound below — combat clamp, spawn
// radius, interaction-prompt radius, simulation-gating radius — is now DERIVED
// from the named geometry constants in the GEOMETRY LAW block. Change the ring
// half-span and everything follows; there is nothing left to hand-sync.
//
// PERF NOTES:
//  - Static geometry is draw-call disciplined: everything is batched into a
//    handful of per-material InstancedMeshes via instBoxes(); the cage fence is
//    ONE merged alpha-tested quad batch; the bowl/crowd are arena_venue's.
//  - ALL simulation is distance gated (see PIT_SIM, derived
//    from the venue footprint so a spectator in the back row never watches a
//    frozen bout). When you're across the map the whole file costs a couple of
//    Math.hypot calls per frame.
//  - Deterministic placement uses CBZ.hash01 / a local LCG so the venue is
//    identical every load; per-frame liveliness (fight AI) uses Math.random.
// ============================================================================
(function(){
"use strict";
var CBZ=window.CBZ, THREE=window.THREE;
if(!CBZ||!THREE)return;
var g=CBZ.game;
var mat=CBZ.cmat||CBZ.mat;
if(!mat||typeof CBZ.addLandmass!=="function"||typeof CBZ.onUpdate!=="function")return;

var CFG=CBZ.CONFIG||(CBZ.CONFIG={});
// ARENA_FIGHTS — the whole Ironjaw complex (island, causeway, ring, cage, pit,
// the cage and pit bouts, the pit betting). The file had NO flag at all, which broke the house rule that
// every risky feature is a one-line revert. ON → the venue exists.
// Flip false (or ?cfg_ARENA_FIGHTS=0) to remove it from the world entirely.
if(CFG.ARENA_FIGHTS==null)CFG.ARENA_FIGHTS=true;
// ARENA_SOLID_PROPS — real colliders/platforms on the ring apron, cage fence,
// pit wall and steps. The venue used to register ZERO colliders: you walked
// through the ropes and the cage. OFF → the pre-fix ghost geometry.
if(CFG.ARENA_SOLID_PROPS==null)CFG.ARENA_SOLID_PROPS=true;
// ARENA_CROWD_EVENT — occupancy follows whether an event is actually running:
// FULL and loud on a live card, a handful of staff and stragglers otherwise.
// (arena_venue.js self-defaults the same flag; this is the driving half.)
if(CFG.ARENA_CROWD_EVENT==null)CFG.ARENA_CROWD_EVENT=true;
// ARENA_CROWD_PANIC — a seated spectator can get OUT of the seat and run.
// OFF → the old behaviour where a body in a chair is stuck in it forever.
if(CFG.ARENA_CROWD_PANIC==null)CFG.ARENA_CROWD_PANIC=true;
// ARENA_SITE — THE ARRIVAL. OWNER: "the fight arena is not very intentional
// feeling right now." The BUILDING was finished (a 20-tier bowl, a concourse,
// a roof) and the SITE was never built at all: the header three lines above
// promises a landmass "you can drive/boat/walk to" and only WALK was ever
// true, there was no perimeter, no gate, no parking, no keep-out over the
// beast pit, and the entire ~30 m ring of flat paved apron between the facade
// and the island edge held nothing whatsoever. This flag owns all of it —
// the drivable causeway and its road record, the perimeter fence, the gate,
// the monument, the car park, the site lamps, the service yard and the people
// who work the front door. Off → the pre-fix walk-in island, exactly as it
// shipped.
if(CFG.ARENA_SITE==null)CFG.ARENA_SITE=true;
// ARENA_OVERFLOW_LOT — the big car park out on the causeway approach, on the
// strip between the Mercy highway and the island. It is the only ground within
// reach that can hold one (see THE CAR PARK below for the arithmetic), and it
// is the one part of this site that claims land the file has never surveyed —
// so it self-tests against every region and lot already claimed and refuses to
// build rather than overwrite. Off → the island's own bays and nothing else.
if(CFG.ARENA_OVERFLOW_LOT==null)CFG.ARENA_OVERFLOW_LOT=true;
// (arena_venue.js self-defaults ARENA_VENUE_V2 / ARENA_CROWD_PROXY /
//  ARENA_LIGHT_RIG / ARENA_JUMBOTRON — the building half of the same feature.)

// ---------------------------------------------------------------- footprint
// Dedicated island in the open channel between Mercy, Commerce and Coyle.
// The former (820,-560) footprint was 62% inside Coyle Valley, so two land
// surfaces and their buildings occupied the same physical space.
var CX=640, CZ=-950, R=120;
var CW_X0=482, CW_X1=CX-R+7, CW_CX=(CW_X0+CW_X1)/2;
var CW_Y=0.40;                   // causeway deck top (a 0.40 step off the water road)
var PY=1.1;                      // arena floor / plaza deck top height
// THE FLOOR IS AN ARENA FLOOR, NOT A PITCH. These three used to sit 32/32/54
// from centre, which forced arena_venue.js's bowl to wrap a 102 x 130 m floor —
// and a bowl that far from the action is exactly why the owner read the stands
// as "super super short" no matter how many rows they had. The venue floor is
// now 52 x 70 and the surfaces are pulled in to match it. Every clamp, prompt
// and sim radius below is derived, so nothing else had to move.
// THE ENSEMBLE IS CENTRED ON THE BOWL, AND THE PIT IS THE CENTREPIECE.
// OWNER: "make sure the fighting pit is actually centered in the arena, it
// ain't rn." It was not, and neither was anything else: ring at x-13, cage at
// x+13 and pit at z+21 put the three surfaces in an L, with the pit 21 m north
// of the focal point the jumbotron, the four spotlights and the bowl's own
// `focus` all aim at, and 21 m of dead floor to the south. From a seat the
// house looked built for a room that wasn't there.
//
// The re-lay is arithmetic, not taste. The bowl floor is a rounded rectangle:
// half-extents 26 (x) by 35 (z) — the long axis is z, and it is the ONLY axis
// with room for three surfaces, because on x the pit's 9.6 outer wall plus two
// 4.8/6.9 half-spans plus walkways needs 44 m against 52 available and the
// two ends would touch the bowl front. So:
//   • the pit sits ON the centre — it is the biggest surface, it is what the
//     grand west tunnel now opens onto at 16 m, and it is under the screen;
//   • the ring and the cage sit at ±FIGHT_SPAN on z, symmetric about it.
// FIGHT_SPAN is solved from the parts, not chosen: the pit's outer wall is
// PIT_WALL_R + coping = 9.6, the ring's walk-up stair reaches RING_APRON + 2.3
// = 7.1 back toward it and the cage's base disc reaches CAGE_MAT_R + 0.3 = 6.9,
// so 21 leaves a 4.3 m walkway on the ring side and 4.5 m on the cage side, and
// still keeps 8.4 / 6.4 m of floor beyond each of them before the bowl front at
// 34.3. The ring's rope gap and stair already face +z and the cage's door faces
// -x, so both still open onto open floor with no geometry change.
var FIGHT_SPAN=21;
var RX=CX, RZ=CZ-FIGHT_SPAN, RY=PY+0.9;    // boxing ring centre + canvas height
var CGX=CX, CGZ=CZ+FIGHT_SPAN, CGY=PY+0.5; // MMA cage centre + mat height
var PX=CX, PZ=CZ, PITY=PY+0.02;            // beast pit centre + sand height

// ============================================================ GEOMETRY LAW
// ONE source of truth per fight surface. Every clamp / spawn / prompt / sim
// radius below is derived from these — see the header note. Do not re-type a
// literal anywhere else in this file.
var RING_HALF   = 4.1;                       // corner-post & rope half-span
var RING_APRON  = RING_HALF + 0.7;           // 4.8 — canvas + apron half-width
var RING_INSET  = 0.9;                       // fighters stay this far inside the ropes
var RING_FIGHT  = RING_HALF - RING_INSET;    // 3.2 — how far from centre a boxer may stand (CBZ.arenaRing.fight)
var CAGE_POST_R = 6.3;                       // fence-post ring radius
var CAGE_MAT_R  = 6.6;                       // mat disc radius
var CAGE_INSET  = 1.1;                       // fighters stay this far off the fence
var CAGE_FIGHT  = CAGE_POST_R - CAGE_INSET;  // 5.2 — clampCage / startCageFight radius
var PIT_WALL_R  = 9.2;                       // pit wall ring radius
var PIT_SAND_R  = 8.6;                       // sand floor radius
var PIT_INSET   = 1.8;                       // beasts stay this far off the wall
var PIT_FIGHT   = PIT_WALL_R - PIT_INSET;    // 7.4 — clampPitXZ radius
// The two holding pens stand against the pit's east wall, each behind a gate that takes the place of one of its twenty
// panels: `a` the bearing from the pit's centre, `s` the side its gates hang on. The first has a door at the back too.
var PEN_IN=9.45, PEN_OUT=14.35, PEN_H=2.9;
var PENS=[{a:Math.PI/10,s:-1,back:true},{a:-Math.PI/10,s:1,back:false}];
// Prompt zones: the venue footprint plus a standing-room margin — and now that
// the three surfaces are in a row, those margins are what PARTITION the floor
// between them. CAGE_ZONE + PIT_ZONE equals FIGHT_SPAN, so the boundary falls
// exactly on the midpoint of the walkway and no point on the floor can ever
// offer two different fights on the SAME KEY. (The ring has no prompt zone:
// what you do there is asked of the people round it, games/boxing.js.)
var PIT_ZONE    = PIT_WALL_R + 2.4;          // 11.6 — 2.4 m of rail to stand at
var CAGE_ZONE   = FIGHT_SPAN - PIT_ZONE;     // 9.4  — CAGE_MAT_R + 2.8, past its ramp
// Simulation gating: a bout must keep running while ANY spectator seat can see
// it, so the radius is (offset of the surface from the venue centre) + the
// furthest walkable point of the bowl. Grow the bowl and these grow with it.
var VENUE_REACH = 118;
var PIT_SIM     = Math.hypot(PX-CX,PZ-CZ)+VENUE_REACH+8;   // ~180

// ============================================================== THE SITE
// VEHICLE ACCESS IS HONEST HERE, AND THAT WAS CHECKED, NOT ASSUMED. The file
// header calls this an island reachable by "drive/boat/walk"; none of those
// three words survives contact with the map. (a) There is NO WATER anywhere
// near it — the coastline at z = -950 runs at x ~ +/-260 (city/continent.js's
// bay ring) and everything east of that is dry backcountry, so the "island" is
// a 120 m concrete disc standing on land and a BOAT ARRIVAL WOULD BE A LIE.
// (b) The Mercy Causeway — a real 24 m, 3+3, divided concrete highway
// (city/biome_snow.js) — runs north-south at x = 470 and its EAST KERB IS
// x = 482, which is exactly where CW_X0, the arena causeway's west end, already
// sat. The two decks have been butt-jointed for the venue's whole life with no
// road record between them, which is why no car has ever driven here and why
// roadPick, roadSegmentAt, the junction pass and the utility/lamp walk have all
// been blind to the approach. So the causeway becomes a REAL ROAD: one record
// from the highway centreline to inside the venue's own region (the
// destination rule in roadrules.js covers the venue end; the Mercy Causeway and
// Ironjaw Causeway regions are CONNECTORS by name and are exempt by
// construction), plus a short ramp so the 0.40 deck meets the highway at grade.
// KNOWN, NOT FIXED, AND NOT OURS: biome_snow.js flanks the Mercy deck with two
// 2.2 m x 0.6 m snow berms running its whole length, and the east one (x
// 482.1..484.3) crosses the mouth of this junction 0.2 m proud of our 0.40 deck.
// It is a visual mesh with no collider. The one-line fix is a z-gap in that
// berm at the junction and it belongs in biome_snow.js.
var ROAD_X0=470;                     // Mercy Causeway centreline (the T-junction)
var ROAD_X1=CX-98;                   // stops 22 m inside the venue region (a dock)
var RAMP_X0=477.5;                   // where the deck lifts off the highway
var SITE_INSET=3.5;                  // how far inside the walkable apron the site sits
var APRON_FALLBACK=[[30,107],[60,94],[82,75],[98,53],[107,30]];
var FACE_FALLBACK={x:76.7,z:85.7};   // recomputed from venue.metrics when present
// ---- WHAT A REAL ARENA KEEPS CLEAR, AND WHY THESE ARE THE NUMBERS ----------
// The ground beside a building this tall is not a matter of taste; IFC Appendix
// D governs it, and it is the only hard dimension in the whole site program:
//   D105.1  a building over 9.14 m tall needs AERIAL apparatus access. This
//           bowl is ~26 m to the parapet, so it qualifies with 17 m to spare.
//   D105.2  that lane is 7.92 m of UNOBSTRUCTED width.
//   D105.3  and it sits NOT LESS THAN 4.57 m and NOT MORE THAN 9.14 m from the
//           building face, running parallel to at least one entire side.
//   503.2.1 every other approach road is 6.1 m minimum.
// FIRE_STANDOFF is therefore the line nothing may cross toward the wall, and it
// is what every clearance below is measured against — the fence, the car park,
// the masts, the planters and the service yard. The site had NO such rule: the
// perimeter came within 2.3 m of a 26 m wall and the car park's north-east
// stall within 1.9 m, both by accident rather than by any decision.
var FIRE_STANDOFF=4.6;               // IFC D105.3 minimum, rounded up
var FIRE_LANE=7.92;                  // IFC D105.2 aerial lane width
var FACE_CLEAR=FIRE_STANDOFF;        // nothing stands closer to the wall than this
// Real 90-degree surface-parking geometry (ULI, Dimensions of Parking): a
// standard stall is 2.74 x 5.49 m and a two-way aisle is 7.32 m, so a
// double-loaded module is 18.30 m and an efficient lot lands near 30 m2 a
// space. The shipped bays were 2.7 x 5.2 on a 6.3 aisle — a compact-car lot
// pretending to be a standard one.
var STALL_W=2.74, STALL_D=5.49, AISLE_W=7.32;

var arenaRoot=null, venue=null, pendingArenaBuild=null;
function ensureArenaBuilt(){
  if(!pendingArenaBuild)return false;
  var it=pendingArenaBuild; pendingArenaBuild=null;
  runAll(it);
  return true;
}
function runAll(it){ while(!it.next().done){} }
// The bowl owns its own structural graph in arena_venue.js. This file keeps a
// second ledger for the visible fight surfaces it authors, then arenaSupportAudit
// combines both owners. Without this ledger a green arena audit only proved the
// stands — the ring, cage and pit were never inspected at all.
var fightRealityData=null, fightSupportCache=null;
var siteInfo=null;                   // {fencePanels, gates, bays, keepouts, park:[…]}
// Rotated-panel census for the pit/cage/ring rings. MODULE scope, beside
// siteInfo, because the audit that reports them lives out here too — declared
// inside the landmass builder they read as undefined the moment anyone asks.
var yawOriented=0, yawSlack=0;

function note(msg,secs,opts){ if(CBZ.city&&typeof CBZ.city.note==="function")CBZ.city.note(msg,secs||3,opts); }
function money(n){ n=Math.round(n); try{ return "$"+n.toLocaleString("en-US"); }catch(e){ return "$"+n; } }
function anim(ch,mv,dt){ if(ch&&typeof CBZ.animChar==="function")CBZ.animChar(ch,mv,dt); }
function wrapA(a){ return Math.atan2(Math.sin(a),Math.cos(a)); }
// some boards as one geometry: [x,y,z,w,h,d] each
function boardGeo(parts){
  var BGU=THREE.BufferGeometryUtils, all=parts.map(function(p){ var b=new THREE.BoxGeometry(p[3],p[4],p[5]); b.translate(p[0],p[1],p[2]); return b; });
  var out=BGU&&BGU.mergeBufferGeometries?BGU.mergeBufferGeometries(all):all[0];
  for(var i=0;i<all.length;i++)if(all[i]!==out)all[i].dispose();
  return out;
}
function face(ch,tx,tz){ var p=ch.group.position; ch.group.rotation.y=Math.atan2(tx-p.x,tz-p.z); }
function moveTo(pos,tx,tz,step){
  var dx=tx-pos.x,dz=tz-pos.z,d=Math.hypot(dx,dz);
  if(d<0.02)return 0;
  var s=Math.min(step,d); pos.x+=dx/d*s; pos.z+=dz/d*s; return s;
}
CBZ.arenaReact = function(cheer, boo){ if(venue) venue.react?.(cheer, boo); };
function board(a,b,c){ if(venue&&venue.board)venue.board(a,b,c); }

// ======================================================= THE HOUSE (OCCUPANCY)
// OWNER: "THE STADIUM IS BARELY FILLED AND NOTHING IS EVER ACTUALLY HAPPENING —
// IT SHOULD BE FULL WHEN ACTIVE AND NEARLY EMPTY WHEN NOT. IT'S LIKE 10 PERCENT
// FULL." He is describing a bowl whose occupancy was decided ONCE at world
// build and never moved, which reads broken in both directions: it was never a
// crowd and it was never abandoned.
//
// Occupancy now has exactly one input, EVENT.active, and two outputs:
//   • the INSTANCED crowd (arena_venue.crowdFill) — thousands of bodies for
//     THREE draw calls at any fill, so "full" is free;
//   • the LIVE RIG count — the only number that actually costs GPU (a full rig
//     is ~16 draw calls), so it stays small and sits in the seats you can walk
//     up to. That split IS the performance answer: distant spectators are
//     instanced, near ones are real, and nothing in between exists.
var arenaRootRef=null, seatSlotsRef=[], audienceN=-1;
var EVENT={active:false, kind:"dark", name:"", t:0, init:false};
var LIVE_ON=28, LIVE_OFF=4;
var FILL_ON=0.94, FILL_OFF=0.035;      // a packed house vs. staff and stragglers
// a private stream: the audience is re-cast at RUNTIME (people arrive and go
// home), so it must never touch a shared build-time rng.
var _as=0x5EA7; function arng(){_as=(_as*1103515245+12345)&0x7fffffff;return _as/0x7fffffff;}

function attendingLine(){
  return (EVENT.kind==="box"||EVENT.kind==="matinee")?"the boxing":EVENT.kind==="mma"?"the cage":
         EVENT.kind==="pit"?"the beast pit":"the fights";
}

// WHO IS IN THAT SEAT. OWNER: "'FIGHT FAN' AS ROLE OF NPCS — THAT'S NOT AN NPC
// ROLE." Right, and it is the same bug as npclife's "passenger": the person is
// a cashier, a mechanic, a dock worker WHO CAME TO A FIGHT TONIGHT. So the
// activity word is stripped off `job` (the field that renders the pill), the
// CASTER deals them a trade that already has a workplace, a shift and a wage in
// aigoals.js, and what they are doing here goes on CBZ.citySetAttending — a
// separate field the dossier may print and the overhead pill never sees.
var staffCut=0;
var STAFF_JOBS=["usher","ticket seller","venue worker","security guard","bartender"];
function configureSpectator(p,i){
  if(!p)return;
  p._venueRole="arena-spectator";
  p.job=null; p.archetype="resident"; p._role=null; p._work=null; p._castFit=null;
  if(i<staffCut){
    // THE PEOPLE WHO ARE HERE WHEN NOBODY ELSE IS. A dark arena is not empty —
    // it has staff, and "usher"/"venue worker" are real trades in level.js's
    // vocabulary, so their pill reads a job and not an activity.
    p.job=STAFF_JOBS[i%STAFF_JOBS.length]; p.archetype="worker";
    if(CBZ.citySetAttending)CBZ.citySetAttending(p,"working the house","Ironjaw Arena");
  }else{
    if(CBZ.cityDealRole){ try{ CBZ.cityDealRole(p); }catch(e){} }
    if(CBZ.citySetAttending)CBZ.citySetAttending(p,attendingLine(),"Ironjaw Arena");
  }
  // NEVER LET THE PLAYER SEE A SPAWN. npclife's attach() deliberately forces an
  // anchored rig visible (a cabin draft claims far bodies), which is right for
  // a plane and wrong for a seat six metres from your face. Re-arm peds.js's
  // OWN spawn-hide latch: the body simulates, and the ordinary LOD pass reveals
  // it on a later frame once the shared transition gate says it is unseen.
  if(CBZ.npcTransitionSafe&&p.pos&&
     !CBZ.npcTransitionSafe(p.pos.x,p.pos.z,{minDistance:14,maxDistance:150})){
    if(p.group){ p._spawnHidden=true; p.group.visible=false; arenaSpawnBlocked++; }
    else arenaSpawnSeen++;              // could not hide it — a real violation
  }
}
var arenaSpawnBlocked=0, arenaSpawnSeen=0;

function setAudience(n,force){
  if(!arenaRootRef||!CBZ.npcLife||!CBZ.npcLife.definePopulation)return;
  n=Math.max(0,Math.min(seatSlotsRef.length,n|0));
  if(n===audienceN&&!force)return;
  audienceN=n;
  staffCut=Math.min(n,EVENT.active?3:n);   // dark house = all staff
  var entries=[];
  for(var i=0;i<n;i++){
    var a=seatSlotsRef[i];
    entries.push({
      profile:"venueSpectator",
      // cushionH/floorBelow are what npclife's attach() forwards into
      // ch.seatRef, which is what makes entities/character.js run its V2
      // feet-on-the-floor chair solve instead of the balled-up legacy squat.
      placement:{anchor:{x:a.x,y:a.y,z:a.z,yaw:a.yaw,pose:"sit",state:"sit",
                         cushionH:a.cushionH,floorBelow:a.floorBelow},rng:arng},
      overrides:{job:null,archetype:"resident"},
      configure:configureSpectator
    });
  }
  CBZ.npcLife.definePopulation("arena-audience",{root:arenaRootRef,entries:entries});
}

// IS THERE A CARD ON TONIGHT? Deterministic per in-game day (so a seed's
// calendar is the same for every client), plus anything the PLAYER started.
function cardTonight(){
  var day=(typeof CBZ.dayCount==="function")?(CBZ.dayCount()|0):0;
  return CBZ.hash01?(CBZ.hash01(day*37.1,day*11.7,0xF1)<0.58):true;
}
function eventNow(){
  if(pfight)return "mma";
  if(CBZ.arenaRing&&CBZ.arenaRing.event)return CBZ.arenaRing.event;
  if(pitBout)return "pit";
  var night=(CBZ.nightAmount==null?0:CBZ.nightAmount);
  if(night>0.34&&cardTonight())return "card";
  return RING.undercard?"matinee":null;
}

// ================================================================ THE VENUE
CBZ.addLandmass(function(city){
  fightRealityData=null; fightSupportCache=null;
  venue=null; siteInfo=null; pendingArenaBuild=null;
  if(!CFG.ARENA_FIGHTS)return null;
  var root=city.root; arenaRoot=root;
  var _s=771; function rng(){_s=(_s*1103515245+12345)&0x7fffffff;return _s/0x7fffffff;}
  var unitBox=new THREE.BoxGeometry(1,1,1);
  var SOLID=!!CFG.ARENA_SOLID_PROPS;

  // Batch a list of {x,y,z,sx,sy,sz,rx,ry,rz} boxes into ONE InstancedMesh.
  // `geo` (optional): any unit-sized shape instead of the box (the shrubs in
  // the forecourt planters are unit icosahedra).
  var instMade=[];
  function instBoxes(items,material,geo){
    if(!items.length)return null;
    var m=new THREE.InstancedMesh(geo||unitBox,material,items.length);
    m.frustumCulled=false;              // r128 InstancedMesh has no real bounds
    m.castShadow=true; m.receiveShadow=true;
    var M=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),
        p=new THREE.Vector3(),s=new THREE.Vector3();
    for(var i=0;i<items.length;i++){
      var it=items[i];
      e.set(it.rx||0,it.ry||0,it.rz||0); q.setFromEuler(e);
      p.set(it.x,it.y,it.z); s.set(it.sx,it.sy,it.sz);
      M.compose(p,q,s); m.setMatrixAt(i,M);
    }
    m.instanceMatrix.needsUpdate=true; if(instMade)instMade.push(m);
    root.add(m); return m;
  }
  // --- collision helpers (the venue used to register NOTHING) --------------
  function solid(minX,minZ,maxX,maxZ,y0,y1){
    if(!SOLID)return null;
    var c={minX:Math.min(minX,maxX),maxX:Math.max(minX,maxX),
           minZ:Math.min(minZ,maxZ),maxZ:Math.max(minZ,maxZ)};
    if(y0!=null){c.y0=y0;c.y1=y1;}
    (CBZ.colliders=CBZ.colliders||[]).push(c); return c;
  }
  // AN OCTAGON IS NOT EIGHT BOXES, AND A PIT WALL IS NOT TWENTY.
  // This used to hand physics.js the BOUNDING BOX of each rotated panel. On
  // the beast pit that is a 0.6 m wall registered as a 2.1 m square on the
  // diagonal quadrants — you could touch the wall due north and were held
  // 1.9 m off it due north-east, which is what made a round pit feel like a
  // box. The panel is now registered with the same yaw the mesh is drawn at.
  // HALF-extents, matching CBZ.orientedCollider and CBZ.venueSite's o.solidYaw
  // — one convention for rotated boxes, so a panel cannot be registered at
  // twice or half the size it is drawn at by whoever calls it next.
  function solidYaw(cx2,cz2,hw,hd,yaw,y0,y1){
    if(!SOLID)return null;
    if(!CBZ.orientedCollider){          // degrade: the old bounding box
      var c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
      var ax=hw*c+hd*s, az=hw*s+hd*c;
      return solid(cx2-ax,cz2-az,cx2+ax,cz2+az,y0,y1);
    }
    var rec=CBZ.orientedCollider(cx2,cz2,hw,hd,yaw,y0,y1);
    if(rec.yaw&&CBZ.orientedSlack){ yawSlack+=CBZ.orientedSlack(hw,hd,yaw); yawOriented++; }
    (CBZ.colliders=CBZ.colliders||[]).push(rec); return rec;
  }
  function plat(minX,minZ,maxX,maxZ,top,ramp){
    if(!SOLID)return null;
    var p={minX:Math.min(minX,maxX),maxX:Math.max(minX,maxX),
           minZ:Math.min(minZ,maxZ),maxZ:Math.max(minZ,maxZ),top:top};
    if(ramp)p.ramp=ramp;
    (CBZ.platforms=CBZ.platforms||[]).push(p); return p;
  }
  var ctex=(CBZ.arenaVenue&&CBZ.arenaVenue.canvasTex)||null;

  // ---- island + causeway apron (reachable from the west, x~700)
  // (the ring round the venue's apron is a planted verge, not a second
  // concrete disc: from the air the site read as a white disc on a white disc)
  var island=new THREE.Mesh(new THREE.CylinderGeometry(R,R+7,6,28),(CBZ.mat||mat)(0x56703f));
  island.position.set(CX,-2.8,CZ);
  island.userData.arenaIsland=true;      // non-empty userData -> batch.js spares it
  root.add(island);
  // the grass top is at 0.2, not the 0 under it: one walk record per drawn
  // side face, flat out to the top edge and then down the bank to the ground
  if(SOLID&&CBZ.arenaVenue&&CBZ.arenaVenue.frustumPlats){
    var islandTop=island.position.y+3;
    var isl=CBZ.arenaVenue.frustumPlats(CX,CZ,islandTop,R,R+7,6,28,0,R-12);
    for(var ii=0;ii<isl.length;ii++)(CBZ.platforms=CBZ.platforms||[]).push(isl[ii]);
  }

  var concrete=[],gold=[],white=[],redP=[],blueP=[],dark=[],rail=[],steel=[],sandBits=[];
  // the forecourt and back-of-house props are built from what they are made
  // of: painted panel, timber, soil and leaf, yellow skip steel, cardboard,
  // lit glass
  var cream=[],wood=[],soil=[],leaf=[],skipY=[],card=[],glowW=[],glassD=[];
  var fightRealityExtras=[];
  var realityPools={
    concrete:concrete,gold:gold,white:white,red:redP,blue:blueP,
    dark:dark,rail:rail,steel:steel,sandbits:sandBits
  };
  function realityMark(){
    var out={};
    for(var k in realityPools)out[k]=realityPools[k].length;
    return out;
  }
  function realityTagSince(mark,scope){
    for(var k in realityPools){
      var items=realityPools[k],from=mark[k]||0;
      for(var i=from;i<items.length;i++)items[i]._arenaRealityKind=scope+"-"+k;
    }
  }
  function realityExtra(kind,it){
    fightRealityExtras.push({kind:kind,it:it});
    return it;
  }
  // APPROACH RAMP: causeway deck (CW_Y) up onto the arena deck (PY). It used
  // to run on at 1:20 under the deck's sloped rim, so the drawn ramp ran into
  // a concrete skirt. Now it lands on the deck's drawn top edge: arena_venue.js
  // draws the deck r 112 with 40 sides and a corner on this axis, so at the
  // ramp's side (|dz| 7.5) that edge is 112 - 7.5*tan(PI/40) from the centre.
  var RAMP_LO=CW_X1-4, RAMP_HI=CX-(112-7.5*Math.tan(Math.PI/40));
  var RAMP_A=Math.atan2(PY-CW_Y,RAMP_HI-RAMP_LO), RAMP_L=Math.hypot(RAMP_HI-RAMP_LO,PY-CW_Y);
  var RAMP_SN=Math.sin(RAMP_A), RAMP_CS=Math.cos(RAMP_A);
  var rampXM=(RAMP_LO+RAMP_HI)/2, rampYM=(CW_Y+PY)/2;
  concrete.push({x:CW_CX,y:CW_Y-0.6,z:CZ,sx:CW_X1-CW_X0,sy:1.2,sz:16});             // causeway deck
  plat(CW_X0,CZ-7.4,RAMP_LO,CZ+7.4,CW_Y);                                           // walk the causeway
  // ramp slab: its top face is the line (RAMP_LO, CW_Y) -> (RAMP_HI, PY)
  concrete.push({x:rampXM+0.55*RAMP_SN,y:rampYM-0.55*RAMP_CS,z:CZ,sx:RAMP_L,sy:1.1,sz:15,rz:RAMP_A});
  plat(RAMP_LO,CZ-7.4,RAMP_HI,CZ+7.4,PY,{axis:"x",x0:RAMP_LO,x1:RAMP_HI,y0:CW_Y,y1:PY});
  // rails: level along the causeway, then up the ramp 0.7 above its surface
  for(var rs=-1;rs<=1;rs+=2){
    concrete.push({x:(CW_X0+RAMP_LO)/2,y:CW_Y+0.35,z:CZ+rs*7.6,sx:RAMP_LO-CW_X0,sy:0.7,sz:0.5});
    concrete.push({x:rampXM-0.35*RAMP_SN,y:rampYM+0.35*RAMP_CS,z:CZ+rs*7.6,sx:RAMP_L,sy:0.7,sz:0.5,rz:RAMP_A});
    solid(CW_X0,CZ+rs*7.6-0.5,RAMP_LO,CZ+rs*7.6+0.5,CW_Y,CW_Y+0.7);
    solid(RAMP_LO,CZ+rs*7.6-0.5,RAMP_HI,CZ+rs*7.6+0.5,CW_Y,PY+0.7);
  }
  // WEST TRANSITION — the deck used to simply STOP at x = 482 with a 0.40 lip
  // against the Mercy highway (the header comment above called it "a 0.40 step
  // off the water road"; the thing west of it is not water, it is a six-lane
  // road). A road meets a road at grade, so a 4.5 m wedge takes the deck down
  // to the highway surface and a ramp platform makes the physics agree with it.
  if(CFG.ARENA_SITE){
    concrete.push({x:(RAMP_X0+CW_X0)/2,y:CW_Y/2-0.28,z:CZ,sx:CW_X0-RAMP_X0,sy:0.62,sz:16,
                   rz:Math.atan2(CW_Y,CW_X0-RAMP_X0)});
    plat(RAMP_X0,CZ-7.4,CW_X0+0.6,CZ+7.4,CW_Y,{axis:"x",x0:RAMP_X0,x1:CW_X0+0.6,y0:0,y1:CW_Y});
    // kerbs either side of the throat, so the junction has an edge
    dark.push({x:(RAMP_X0+CW_X0)/2,y:CW_Y*0.5,z:CZ-8.1,sx:CW_X0-RAMP_X0,sy:0.34,sz:0.6});
    dark.push({x:(RAMP_X0+CW_X0)/2,y:CW_Y*0.5,z:CZ+8.1,sx:CW_X0-RAMP_X0,sy:0.34,sz:0.6});
  }

  function* buildArenaBody(){
    if(root!==arenaRoot)return;
  // ---- THE BUILDING (raked bowl, concourse, roof, lights, crowd) ----------
  if(CBZ.arenaVenue&&typeof CBZ.arenaVenue.build==="function"){
    venue=yield* CBZ.arenaVenue.buildSteps({
      root:root, cx:CX, cz:CZ, py:PY,
      focus:{x:CX,z:CZ}, liveSeats:42,
      spotTargets:[
        {x:RX,z:RZ,y:RY,angle:0.42,intensity:2.1},
        {x:CGX,z:CGZ,y:CGY,angle:0.46,intensity:2.0},
        {x:CX,z:CZ,y:PY,angle:0.62,intensity:1.1},
        {x:PX,z:PZ,y:PITY,angle:0.5,intensity:1.5}
      ],
      // Ringside chairs, and the radii are the surface's own furniture, not a
      // taste. The ring's walk-up stair reaches RING_APRON + 2.3 = 7.1 and the
      // boxing card's own furniture stands in the 4.8 to 8.6 band round the
      // apron (the judges' table, the bookmaker, the belt: games/boxing.js),
      // so the ring gets ONE band at 9.1, which still stops 2.3 m short of the
      // pit's 9.6 wall. (It had a second at 7.6: those chairs stood inside the
      // judges' table and the bookmaker's kiosk.) The cage carries its step-up ramp out to
      // CAGE_MAT_R + 2.4 = 9.0 on its -x face, so its band starts at 9.4 — and
      // it gets ONE band, because a second at 10.9 would put a chair 0.5 m from
      // the pit rail on the -z side. (The old 7.0 put a chair ON the ring stair;
      // its comment claimed the opposite.)
      floorSeatRings:[
        {x:RX,z:RZ,r0:9.1,rings:1},
        {x:CGX,z:CGZ,r0:9.4,rings:1}
      ]
    });
  }
  if(!venue){
    // fallback when the building is flagged off: the original octagon plaza
    var plaza=new THREE.Mesh(new THREE.CylinderGeometry(70,74,0.9,8),mat(0x84888f));
    plaza.rotation.y=Math.PI/8; plaza.position.set(CX,PY-0.45,CZ);
    plaza.userData.arenaPlaza=true; root.add(plaza);
    plat(CX-70,CZ-70,CX+70,CZ+70,PY);
  }

  // ======================================================== BOXING RING ====
  // Apron deck + skirt + branded canvas + 4 posts with turnbuckles + 3 sagging
  // rope rows + corner pads + stools + a walk-up stair that is a REAL ramp.
  var ringRealityMark=realityMark();
  yield;
  yield* (function*(){
    var deckTop=RY-0.09, deckBase=PY;
    concrete.push({x:RX,y:(deckBase+deckTop)/2,z:RZ,sx:RING_APRON*2,sy:deckTop-deckBase,sz:RING_APRON*2});
    dark.push({x:RX,y:deckBase+0.28,z:RZ,sx:RING_APRON*2+0.24,sy:0.56,sz:RING_APRON*2+0.24}); // skirt band
    // canvas: a branded mat, one textured mesh (batch.js skips textured mats)
    var canvasMat=null;
    if(ctex){
      var ct=ctex(512,512,function(c,w,h){
        c.fillStyle="#386395"; c.fillRect(0,0,w,h);
        c.strokeStyle="rgba(12,23,41,.66)"; c.lineWidth=8; c.strokeRect(16,16,w-32,h-32);
        c.strokeStyle="rgba(217,227,234,.62)"; c.lineWidth=4; c.strokeRect(40,40,w-80,h-80);
        for(const v of [0,1]){
          c.fillStyle=v?"#204078":"#9a2b3d";
          c.beginPath();
          const corner=v?w:0, sign=v?-1:1;
          c.moveTo(corner,corner); c.lineTo(corner+sign*96,corner); c.lineTo(corner,corner+sign*96);
          c.fill();
        }
        c.save(); c.translate(w/2,h/2);
        c.strokeStyle="rgba(236,230,203,.54)"; c.lineWidth=2;
        for(const r of [123,130]){ c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.stroke(); }
        c.fillStyle="rgba(234,242,242,.88)"; c.font="bold 49px Arial";
        c.textAlign="center"; c.textBaseline="middle";
        c.fillText("IRONJAW",0,-14);
        c.fillStyle="rgba(224,182,85,.81)"; c.font="bold 40px Arial";
        c.fillText("ARENA",0,44);
        c.restore();
      });
      if(ct)canvasMat=new THREE.MeshLambertMaterial({map:ct});
    }
    var canvasTop=new THREE.Mesh(new THREE.BoxGeometry(RING_APRON*2-0.3,0.09,RING_APRON*2-0.3),
      canvasMat||mat(0x386395));
    canvasTop.position.set(RX,RY-0.045,RZ);
    canvasTop.receiveShadow=true;
    canvasTop.userData.arenaCanvas=true;
    root.add(canvasTop);
    realityExtra("ring-canvas",{
      x:RX,y:RY-0.045,z:RZ,
      sx:RING_APRON*2-0.3,sy:0.09,sz:RING_APRON*2-0.3
    });
    // solid apron (height-gated so you can climb the stair onto it) + deck
    solid(RX-RING_APRON,RZ-RING_APRON,RX+RING_APRON,RZ+RING_APRON,PY,RY-0.05);
    plat(RX-RING_APRON,RZ-RING_APRON,RX+RING_APRON,RZ+RING_APRON,RY);

    var cs=[[-RING_HALF,-RING_HALF],[RING_HALF,-RING_HALF],[RING_HALF,RING_HALF],[-RING_HALF,RING_HALF]];
    for(var ci=0;ci<4;ci++){
      var px=RX+cs[ci][0], pz=RZ+cs[ci][1];
      gold.push({x:px,y:RY+0.85,z:pz,sx:0.24,sy:1.7,sz:0.24});                  // corner post
      dark.push({x:px,y:RY+1.76,z:pz,sx:0.32,sy:0.12,sz:0.32});                 // post cap
      var pad=(ci===0)?redP:(ci===2?blueP:white);
      const dx=Math.sign(cs[ci][0]), dz=Math.sign(cs[ci][1]);
      for(var tb=0;tb<4;tb++){
        const y=RY+0.44+tb*0.315;
        pad.push({x:px-.185*dx,y,z:pz-.185*dz,sx:.46,sy:.305,sz:.22,ry:dx*dz*Math.PI/4});
        steel.push({x:px-.19*dx,y,z:pz,sx:.38,sy:.072,sz:.07});
        steel.push({x:px,y,z:pz-.19*dz,sx:.07,sy:.072,sz:.38});
      }
    }
    // Continuous round cable segments meet at their ends. Two tapes per
    // span hold the four ropes together with their own shallow sag.
    const ropes=[[],[],[]], SEG=12;
    for(let side=0;side<4;side++){
      const alongX=side<2, sign=side%2?1:-1;
      for(let rr=0;rr<4;rr++){
        const level=RY+.44+rr*.315, sag=.073-.008*rr;
        for(let j=0;j<SEG;j++){
          const x0=(2*j/SEG-1)*RING_HALF, x1=(2*(j+1)/SEG-1)*RING_HALF;
          const y0=level-sag*Math.sin(j*Math.PI/SEG), y1=level-sag*Math.sin((j+1)*Math.PI/SEG);
          const mid=(x0+x1)/2, tilt=Math.atan2(x1-x0,y1-y0);
          ropes[rr===0?0:rr===3?2:1].push({x:RX+(alongX?mid:sign*RING_HALF),y:(y0+y1)/2,z:RZ+(alongX?sign*RING_HALF:mid),
            sx:.044,sy:Math.hypot(x1-x0,y1-y0)+.002,sz:.044,rx:alongX?0:tilt,rz:alongX?-tilt:0});
        }
      }
      for(const i of [-1,1]){
        const mid=i*RING_HALF/3;
        dark.push({x:RX+(alongX?mid:sign*RING_HALF),y:RY+.864,z:RZ+(alongX?sign*RING_HALF:mid),sx:.052,sy:1.03,sz:.052});
      }
    }
    const cable=new THREE.CylinderGeometry(.5,.5,1,8,1,true);
    [0x194277,0xe5e3da,0xb21e2f].forEach((color,i)=>instBoxes(ropes[i],mat(color),cable));
    // The ropes are SOLID from the canvas up: you cannot stroll out through
    // them mid-bout. Height-gated at the canvas so nobody outside the apron is
    // affected, and split on the +z side to leave the walk-in gap at the stair.
    var ROPE_T=0.3, ROPE_TOP=RY+1.5;
    solid(RX-RING_HALF-ROPE_T,RZ-RING_HALF-ROPE_T,RX+RING_HALF+ROPE_T,RZ-RING_HALF,RY,ROPE_TOP);
    solid(RX-RING_HALF-ROPE_T,RZ-RING_HALF,RX-RING_HALF,RZ+RING_HALF,RY,ROPE_TOP);
    solid(RX+RING_HALF,RZ-RING_HALF,RX+RING_HALF+ROPE_T,RZ+RING_HALF,RY,ROPE_TOP);
    solid(RX-RING_HALF-ROPE_T,RZ+RING_HALF,RX-1.35,RZ+RING_HALF+ROPE_T,RY,ROPE_TOP);
    solid(RX+1.35,RZ+RING_HALF,RX+RING_HALF+ROPE_T,RZ+RING_HALF+ROPE_T,RY,ROPE_TOP);

    for(const sign of [-1,1]){
      const x=RX+sign*(RING_HALF+1.1), z=RZ+sign*(RING_HALF+1.1);
      (sign<0?redP:blueP).push({x,y:PY+.48,z,sx:.41,sy:.084,sz:.41});
      for(const a of [-1,1])for(const b of [-1,1]){
        steel.push({x:x+a*.16,y:PY+.22,z:z+b*.16,sx:.035,sy:.44,sz:.035});
      }
    }
    solid(RX-RING_HALF-1.5,RZ-RING_HALF-1.5,RX-RING_HALF-0.7,RZ-RING_HALF-0.7,PY,PY+0.6);
    solid(RX+RING_HALF+0.7,RZ+RING_HALF+0.7,RX+RING_HALF+1.5,RZ+RING_HALF+1.5,PY,PY+0.6);
    // Raked steel access stair on the same 0.9 / 2.4 pitch as the walk ramp.
    const stairZ=RZ+RING_APRON+1.1;
    for(let i=0;i<6;i++){
      steel.push({x:RX,y:PY+.15*(i+1)-.026,z:stairZ+1-i*.4,sx:2.48,sy:.052,sz:.403});
      gold.push({x:RX,y:PY+.15*(i+1)-.018,z:stairZ+1.203-i*.4,sx:2.46,sy:.03,sz:.01});
    }
    for(const sign of [-1,1]){
      const x=RX+1.24*sign;
      for(const end of [-1,1])steel.push({x,y:PY+.47+.45-end*.375,z:stairZ+end, sx:.05,sy:.94,sz:.05});
      for(const y of [.44,1.38])steel.push({x,y:PY+y,z:stairZ, sx:.065,sy:.065,sz:2.49,rx:Math.atan2(.9,2.4)});
    }
    plat(RX-1.3,RZ+RING_APRON-0.1,RX+1.3,RZ+RING_APRON+2.3,RY,
         {z0:RZ+RING_APRON+2.3,z1:RZ+RING_APRON-0.1,y0:PY,y1:RY});
  })();
  realityTagSince(ringRealityMark,"ring");

  // =========================================================== MMA CAGE ====
  // Octagon mat + branded floor disc + 8 posts + chain-link fence (ONE merged
  // alpha-tested quad batch, not solid boxes) + padded top rail + a real gate.
  var cageRealityMark=realityMark();
  yield;
  yield* (function*(){
    var cageBase=new THREE.Mesh(new THREE.CylinderGeometry(CAGE_MAT_R,CAGE_MAT_R+0.3,CGY-PY,8),mat(0x30343c));
    cageBase.rotation.y=Math.PI/8;
    cageBase.position.set(CGX,(PY+CGY)/2,CGZ);
    cageBase.userData.arenaCageBase=true; root.add(cageBase);
    realityExtra("cage-base",{
      x:CGX,y:(PY+CGY)/2,z:CGZ,
      sx:(CAGE_MAT_R+0.3)*2,sy:CGY-PY,sz:(CAGE_MAT_R+0.3)*2
    });
    if(ctex&&THREE.CircleGeometry){
      var mt=ctex(512,512,function(c,w,h){
        c.fillStyle="#2c3038"; c.fillRect(0,0,w,h);
        c.strokeStyle="rgba(200,145,42,.55)"; c.lineWidth=10;
        c.beginPath(); c.arc(w/2,h/2,w*0.44,0,6.2832); c.stroke();
        c.fillStyle="rgba(220,226,236,.30)"; c.font="bold 74px Arial";
        c.textAlign="center"; c.textBaseline="middle";
        c.fillText("IRONJAW",w/2,h/2-16);
        c.fillStyle="rgba(200,145,42,.45)"; c.font="bold 42px Arial";
        c.fillText("CAGE",w/2,h/2+50);
      });
      if(mt){
        var md=new THREE.Mesh(new THREE.CircleGeometry(CAGE_MAT_R-0.25,32),
          new THREE.MeshLambertMaterial({map:mt}));
        md.rotation.x=-Math.PI/2; md.position.set(CGX,CGY+0.02,CGZ);
        md.receiveShadow=true; md.userData.arenaCageMat=true; root.add(md);
        realityExtra("cage-mat",{
          x:CGX,y:CGY+0.02,z:CGZ,
          sx:(CAGE_MAT_R-0.25)*2,sy:0.04,sz:(CAGE_MAT_R-0.25)*2
        });
      }
    }
    // Mat edge is solid EXCEPT the doorway strip on the -x side, where the
    // step-up ramp lands — otherwise the edge collider (y1 just under the mat)
    // would fence the player out at the exact point the ramp reaches mat level.
    var DOOR_HW=1.6;
    solid(CGX-CAGE_MAT_R,CGZ-CAGE_MAT_R,CGX+CAGE_MAT_R,CGZ-DOOR_HW,PY,CGY-0.05);
    solid(CGX-CAGE_MAT_R,CGZ+DOOR_HW,CGX+CAGE_MAT_R,CGZ+CAGE_MAT_R,PY,CGY-0.05);
    solid(CGX+0.5,CGZ-DOOR_HW,CGX+CAGE_MAT_R,CGZ+DOOR_HW,PY,CGY-0.05);
    plat(CGX-CAGE_MAT_R+0.3,CGZ-CAGE_MAT_R+0.3,CGX+CAGE_MAT_R-0.3,CGZ+CAGE_MAT_R-0.3,CGY);
    // gate-side step-up ramp (the open panel faces -x, toward the ring)
    steel.push({x:CGX-CAGE_MAT_R-1.1,y:PY+0.16,z:CGZ,sx:2.2,sy:0.32,sz:2.6});
    plat(CGX-CAGE_MAT_R-2.4,CGZ-DOOR_HW+0.2,CGX-CAGE_MAT_R+0.4,CGZ+DOOR_HW-0.2,CGY,
         {axis:"x",x0:CGX-CAGE_MAT_R-2.4,x1:CGX-CAGE_MAT_R+0.4,y0:PY,y1:CGY});

    // Octagon is rolled half a segment (matching cageBase's PI/8 spin) so a
    // FACE — not a post — sits on the -x axis: that face is the door, and the
    // step-up ramp above lands exactly on it.
    var GATE=3;
    var FENCE_H=2.35;
    var chainQ=(CBZ.arenaVenue&&CBZ.arenaVenue.quads)?CBZ.arenaVenue.quads():null;
    for(var pi=0;pi<8;pi++){
      var a=Math.PI/8+pi*Math.PI/4;
      var px=CGX+Math.cos(a)*CAGE_POST_R, pz=CGZ+Math.sin(a)*CAGE_POST_R;
      steel.push({x:px,y:CGY+FENCE_H/2,z:pz,sx:0.26,sy:FENCE_H,sz:0.26});          // post
      dark.push({x:px,y:CGY+FENCE_H+0.1,z:pz,sx:0.34,sy:0.2,sz:0.34});             // post cap
      var ma=a+Math.PI/8;
      var pr=CAGE_POST_R*Math.cos(Math.PI/8), pw=2*CAGE_POST_R*Math.sin(Math.PI/8);
      var mx=CGX+Math.cos(ma)*pr, mz=CGZ+Math.sin(ma)*pr;
      var yaw=Math.atan2(Math.cos(ma),Math.sin(ma));   // local +Z on the outward normal
      if(pi===GATE){
        // the door: frame posts + a panel swung open toward the plaza
        steel.push({x:mx-1.1,y:CGY+FENCE_H/2,z:mz,sx:pw*0.92,sy:0.1,sz:0.1,ry:yaw+0.85});
        steel.push({x:mx-1.1,y:CGY+FENCE_H,z:mz,sx:pw*0.92,sy:0.12,sz:0.12,ry:yaw+0.85});
        if(chainQ)chainQ.add(mx-1.1,CGY+FENCE_H/2,mz,pw*0.9,FENCE_H,yaw+0.85,0,0,pw*0.9/0.34,FENCE_H/0.34);
        realityExtra("cage-gate-fence",{
          x:mx-1.1,y:CGY+FENCE_H/2,z:mz,
          sx:pw*0.9,sy:FENCE_H,sz:0.04,ry:yaw+0.85
        });
        rail.push({x:mx-1.1,y:CGY+FENCE_H+0.06,z:mz,sx:pw*0.92,sy:0.16,sz:0.2,ry:yaw+0.85});
      }else{
        if(chainQ)chainQ.add(mx,CGY+FENCE_H/2,mz,pw,FENCE_H,yaw,0,0,pw/0.34,FENCE_H/0.34);
        realityExtra("cage-fence",{
          x:mx,y:CGY+FENCE_H/2,z:mz,
          sx:pw,sy:FENCE_H,sz:0.04,ry:yaw
        });
        rail.push({x:mx,y:CGY+FENCE_H+0.06,z:mz,sx:pw,sy:0.18,sz:0.22,ry:yaw});    // padded top rail
        steel.push({x:mx,y:CGY+0.06,z:mz,sx:pw,sy:0.12,sz:0.14,ry:yaw});           // kick plate
        solidYaw(mx,mz,pw/2,0.14,yaw,CGY,CGY+FENCE_H);                               // you cannot walk through it
      }
    }
    if(chainQ&&ctex){
      var chain=ctex(128,128,function(c,w,h){
        c.clearRect(0,0,w,h);
        c.strokeStyle="#b9c0cb"; c.lineWidth=7; c.lineCap="round";
        var i;
        for(i=-2;i<=2;i++){ c.beginPath(); c.moveTo(-w+i*w/2,0); c.lineTo(i*w/2,h); c.stroke(); }
        c.strokeStyle="#8d949f";
        for(i=-2;i<=2;i++){ c.beginPath(); c.moveTo(i*w/2,0); c.lineTo(i*w/2-w,h); c.stroke(); }
      });
      var cg=chainQ.geo();
      if(chain&&cg){
        chain.wrapS=chain.wrapT=THREE.RepeatWrapping;
        var fence=new THREE.Mesh(cg,new THREE.MeshLambertMaterial({
          map:chain,alphaTest:0.42,side:THREE.DoubleSide}));
        fence.userData.arenaCageFence=true;
        root.add(fence);
      }
    }
  })();
  realityTagSince(cageRealityMark,"cage");

  // a gate of boards on a post: shut across the way at `r`, it swings out on the far side from the middle of the pen
  function penGate(Q,key,r){
    var W=2.76, parts=[], ca=Math.cos(Q.a), sa=Math.sin(Q.a), m=mat(0x6b4a2e), g=new THREE.Group();
    for(var i=0;i<5;i++)parts.push([W*(i+0.5)/5,1.42,0,W/5-0.02,2.7,0.07]);
    parts.push([W/2,0.5,0.07,W,0.16,0.07],[W/2,1.4,0.07,W,0.16,0.07],[W/2,2.35,0.07,W,0.16,0.07]);
    g.add(new THREE.Mesh(boardGeo(parts),m));
    g.position.set(PX+ca*r+sa*Q.s*W/2,PY,PZ+sa*r-ca*Q.s*W/2);
    // from lying across the way to standing open along the wall: into the pit, or for the door at the back out of it
    var o=key==="gate"?-1:1, shut=Math.atan2(-(ca*Q.s),-sa*Q.s), open=Math.atan2(-(sa*o),ca*o), d=wrapA(open-shut);
    Q[key]={g:g,shut:shut,d:d*1.45,k:0};
    g.rotation.y=shut; g.userData.dynamic=true; g.children[0].castShadow=true; root.add(g);
  }
  // ============================================================ BEAST PIT ==
  // A walled sand circle the crowd looks down into over a padded rail.
  var pitRealityMark=realityMark();
  yield;
  yield* (function*(){
    var sand=new THREE.Mesh(new THREE.CylinderGeometry(PIT_SAND_R,PIT_SAND_R,0.28,24),mat(0xd8c07a));
    sand.position.set(PX,PITY-0.12,PZ);
    sand.receiveShadow=true; sand.userData.arenaPitSand=true; root.add(sand);
    realityExtra("pit-sand",{
      x:PX,y:PITY-0.12,z:PZ,
      sx:PIT_SAND_R*2,sy:0.28,sz:PIT_SAND_R*2
    });
    // scattered stones / bones, deterministic
    for(var si=0;si<26;si++){
      var sa=si*2.399963, sr=1.4+((si*37)%60)/60*(PIT_SAND_R-2.2);
      var sxp=PX+Math.cos(sa)*sr, szp=PZ+Math.sin(sa)*sr;
      var sc=0.18+CBZ.hash01(sxp,szp,0x9b)*0.3;
      sandBits.push({x:sxp,y:PITY+sc*0.3,z:szp,sx:sc,sy:sc*0.6,sz:sc*1.4,ry:CBZ.hash01(sxp,szp,0x9c)*3.1});
    }
    var WALLN=20, WH=1.55;
    for(var wi=0;wi<WALLN;wi++){
      var gateway=wi===1||wi===WALLN-1;       // a pen's gate hangs here instead
      var wa=wi*Math.PI*2/WALLN;
      var wx=PX+Math.cos(wa)*PIT_WALL_R, wz=PZ+Math.sin(wa)*PIT_WALL_R;
      var wyaw=Math.atan2(Math.cos(wa),Math.sin(wa));
      var seg=2*PIT_WALL_R*Math.sin(Math.PI/WALLN)+0.12;
      if(!gateway){
        concrete.push({x:wx,y:PY+WH/2,z:wz,sx:seg,sy:WH,sz:0.55,ry:wyaw});
        dark.push({x:wx,y:PY+WH+0.09,z:wz,sx:seg,sy:0.18,sz:0.8,ry:wyaw});           // coping
        rail.push({x:wx,y:PY+WH+0.95,z:wz,sx:seg,sy:0.09,sz:0.09,ry:wyaw});          // spectator rail
        steel.push({x:wx,y:PY+WH+0.5,z:wz,sx:0.08,sy:0.9,sz:0.08,ry:wyaw});
      }
      solidYaw(wx,wz,seg/2,0.3,wyaw,PY,PY+WH+1.05);
    }
    // ---- the holding pens: boarded sheds with a roof on, so what waits in them is not seen
    for(var pn=0;pn<PENS.length;pn++){
      var Q=PENS[pn], ca=Math.cos(Q.a), sa2=Math.sin(Q.a), pyaw=Math.atan2(ca,sa2), dep=PEN_OUT-PEN_IN, mid=(PEN_IN+PEN_OUT)/2;
      // (out along the bearing, across it)
      var at=function(pool,r,t,y,w,h,d){ pool.push({x:PX+ca*r+sa2*t,y:y,z:PZ+sa2*r-ca*t,sx:w,sy:h,sz:d,ry:pyaw}); };
      for(var sd=-1;sd<=1;sd+=2){
        for(var bd=0;bd<7;bd++)at(wood,PEN_IN+dep*(bd+0.5)/7,sd*1.5,PY+PEN_H/2,0.1+0.03*(bd%2),PEN_H,dep/7-0.02);
        at(steel,PEN_IN-0.1,sd*1.5,PY+1.5,0.2,3.0,0.24); at(steel,PEN_OUT,sd*1.5,PY+1.5,0.2,3.0,0.2);
        at(steel,mid,sd*1.6,PY+1.9,0.06,0.12,dep); at(steel,mid,sd*1.6,PY+0.7,0.06,0.12,dep);
      }
      if(!Q.back)for(bd=0;bd<5;bd++)at(wood,PEN_OUT,-1.2+0.6*bd,PY+PEN_H/2,0.58,PEN_H,0.1+0.03*(bd%2));
      at(dark,mid,0,PY+3.02,3.5,0.12,dep+0.5);
      solidYaw(PX+ca*(mid+0.1),PZ+sa2*(mid+0.1),1.62,dep/2-0.05,pyaw,PY,PY+3.08);
      penGate(Q,"gate",PEN_IN-0.1); if(Q.back)penGate(Q,"door",PEN_OUT);
    }
    // four floodlight-style pylons around the pit so it reads at night
    for(var pl=0;pl<4;pl++){
      var pa=Math.PI/4+pl*Math.PI/2;
      var lx=PX+Math.cos(pa)*(PIT_WALL_R+2.6), lz=PZ+Math.sin(pa)*(PIT_WALL_R+2.6);
      steel.push({x:lx,y:PY+2.4,z:lz,sx:0.28,sy:4.8,sz:0.28});
      dark.push({x:lx,y:PY+4.9,z:lz,sx:0.9,sy:0.5,sz:0.9});
      solid(lx-0.25,lz-0.25,lx+0.25,lz+0.25,PY,PY+4.8);
    }
  })();
  realityTagSince(pitRealityMark,"pit");

  // ============================================================== THE SITE ==
  // The arrival sequence, built OUTWARD from the building on ground that was
  // already there. arena_venue.js flattens and paves a disc of radius 112 and
  // registers a walkable platform staircase over it, while the bowl's facade
  // only reaches 76.7 (x) / 85.7 (z) — so there is a 26-35 m deep paved ring
  // all the way around the venue, terrain-gated, colliderless and completely
  // empty. Everything below stands on THAT ring; not one new square metre of
  // terrain work is done, and every extent is READ OFF venue.metrics (faceX /
  // faceZ / apron) rather than re-typed, so re-tiering the bowl moves the
  // fence, the gate and the car park with it.
  yield;
  yield* (function*(){
    if(!CFG.ARENA_SITE)return;
    var VS=CBZ.venueSite;
    var M=(venue&&venue.metrics)||null;
    siteInfo={fencePanels:0,gates:0,bays:0,keepouts:0,lots:[],
              faceClear:0,fenceVerts:0,onSiteBays:0,overflowBays:0};

    yield;
    // ---- 0. KEEP-OUTS come first because they are the one part that does not
    //         depend on the building existing. A wandering civilian has no
    //         business standing in the beast pit, in the ring or on the cage
    //         mat, and until now nothing said so: registerNoSpawnZone had
    //         never been called from this file. They are `civ`, so posted
    //         staff, fighters and the referee are unaffected — and a `civ`
    //         zone is reported apart from a hard perimeter by
    //         roadClearanceAudit, which is right: this bars people, not roads.
    if(typeof CBZ.registerNoSpawnZone==="function"){
      var ko=[[RX,RZ,RING_APRON+1.4,"ironjaw-ring"],
              [CGX,CGZ,CAGE_MAT_R+1.4,"ironjaw-cage"],
              [PX,PZ,PIT_WALL_R+1.4,"ironjaw-pit"]];
      for(var ki=0;ki<ko.length;ki++){
        CBZ.registerNoSpawnZone(city,{cx:ko[ki][0],cz:ko[ki][1],r:ko[ki][2],
          civ:true,label:ko[ki][3]});
        siteInfo.keepouts++;
      }
    }
    // THE RING ONLY EXISTS IF THE BOWL DID. arena_venue.js is what paves the
    // 112 m apron and registers the platform staircase this whole site stands
    // on; with ARENA_VENUE_V2 off the fallback is a 70 m octagon plaza, and a
    // perimeter at 103.5 would hang in the air. Degrade to the keep-outs.
    if(!M)return;
    var APRON=M.apron||APRON_FALLBACK;
    var FACE_X=M.faceX||FACE_FALLBACK.x;
    var MARQ=M.marqueeX||(FACE_X+9);

    // ---- THE BUILDING'S OWN FOOTPRINT, WHICH THIS FILE HAD NEVER ASKED FOR --
    // The bowl is not a circle and it is not a box: arena_venue.js builds every
    // ring of it as a rounded rectangle — a core rect of half-extents coreA x
    // coreB, offset outward by a distance. So "how far is this point from the
    // building" is the distance to that CORE RECT, and "how wide is the building
    // at this z" is the same relation solved for x. Both are three lines, both
    // read published metrics, and NEITHER EXISTED: the site imported faceX for
    // one service-yard offset, declared a faceZ fallback it never used once, and
    // laid its entire perimeter without ever testing a vertex against the thing
    // it was supposed to be ringing.
    var CORE_A=M.coreA!=null?M.coreA:15, CORE_B=M.coreB!=null?M.coreB:24;
    // the OUTER envelope, not the wall plane — fins and canopy stand proud of it
    var FACE_D=M.faceEnvD!=null?M.faceEnvD:((M.faceD!=null?M.faceD:61.7)+0.5);
    function coreDist(x,z){
      var dx=Math.max(0,Math.abs(x-CX)-CORE_A), dz=Math.max(0,Math.abs(z-CZ)-CORE_B);
      return Math.sqrt(dx*dx+dz*dz);
    }
    function faceClear(x,z){ return coreDist(x,z)-FACE_D; }
    // half-width of the building envelope at this z (0 where it does not reach)
    function faceHalfX(z,pad){
      var r=FACE_D+(pad||0), dz=Math.abs(z-CZ)-CORE_B;
      if(dz<0)dz=0;
      if(dz>=r)return 0;
      return CORE_A+Math.sqrt(r*r-dz*dz);
    }

    // THE RING IS A STAIRCASE, NOT A CIRCLE, AND IT NOW ANSWERS TO TWO EDGES.
    // The apron's walkable platforms are a stack of rectangles, so a perimeter
    // drawn as a circle would leave a third of itself hanging over a 0.9 m drop
    // onto the island top: the path walks the same bands the platforms were
    // registered from, inset one body-width.
    //
    // THE FAULT THE OWNER SAW: that was the ONLY edge it walked. The apron
    // staircase is an approximation of a DISC and the bowl is a rounded
    // rectangle 9 m longer in z than in x with 62 m corner arcs, so the two
    // shapes cross: where the old five-band staircase stepped from |x|=71.5 to
    // |x|=49.5 at |z|=78.5, the building's own corner arc was still 55.2 out —
    // the perimeter dived INSIDE the facade's shadow and ran 2.3 m from a 26 m
    // wall, with the fence's collider AABBs 0.16 m either side of it. Nothing in
    // the build had ever measured it, so nothing failed.
    //
    // The cure is in two places and the order matters. arena_venue.js's apron is
    // now a 13-band inscription instead of a 5-band one, which is what gives the
    // ring somewhere to BE (the pinch was a real conflict: at a step corner the
    // deck edge and the wall are the same constraint from opposite sides, and no
    // amount of moving the fence could have satisfied both). This function then
    // enforces the standoff BY CONSTRUCTION rather than by luck: a run that
    // would stand inside FACE_CLEAR of the envelope is pushed back out, trading
    // the comfort inset down to a 0.6 m lip margin before it gives up — and what
    // it actually achieves is measured and published, never assumed.
    // The band table, solved ONCE and then shared: the fence walks it and
    // everything that must stay inside the fence asks it. Each run at
    // half-width hx[i] spans |z| from zz[i-1] to zz[i], and the facade is
    // WIDEST at the smallest |z| in that span — so that is the binding test.
    var FHX=[],FZZ=[];
    (function(){
      var i,n=APRON.length,zLo,need;
      for(i=0;i<n;i++){ FHX.push(APRON[i][1]-SITE_INSET); FZZ.push(APRON[i][0]-SITE_INSET); }
      for(i=0;i<n;i++){
        zLo=(i===0)?0:FZZ[i-1];
        need=faceHalfX(CZ+zLo,FACE_CLEAR);
        // give up comfort before safety: never past the platform's own lip
        if(need>FHX[i])FHX[i]=Math.min(need,APRON[i][1]-0.6);
      }
    })();
    // how far out anything may stand at this z and still be inside the
    // perimeter (0 = past the walkable apron entirely, i.e. refuse)
    function fenceHalf(z){
      var i,az=Math.abs(z-CZ);
      for(i=0;i<FZZ.length;i++)if(az<=FZZ[i])return FHX[i];
      return 0;
    }
    function ringPath(){
      var i,p=[],hx=FHX,zz=FZZ,n=FHX.length;
      p.push({x:CX+hx[0],z:CZ-zz[0]});
      for(i=0;i<n-1;i++){ p.push({x:CX+hx[i],z:CZ+zz[i]}); p.push({x:CX+hx[i+1],z:CZ+zz[i]}); }
      p.push({x:CX+hx[n-1],z:CZ+zz[n-1]});
      p.push({x:CX-hx[n-1],z:CZ+zz[n-1]});                       // north cap
      for(i=n-1;i>=1;i--){ p.push({x:CX-hx[i],z:CZ+zz[i-1]}); p.push({x:CX-hx[i-1],z:CZ+zz[i-1]}); }
      p.push({x:CX-hx[0],z:CZ-zz[0]});
      for(i=0;i<n-1;i++){ p.push({x:CX-hx[i],z:CZ-zz[i]}); p.push({x:CX-hx[i+1],z:CZ-zz[i]}); }
      p.push({x:CX-hx[n-1],z:CZ-zz[n-1]});
      p.push({x:CX+hx[n-1],z:CZ-zz[n-1]});                       // south cap
      for(i=n-1;i>=1;i--){ p.push({x:CX+hx[i],z:CZ-zz[i-1]}); p.push({x:CX+hx[i-1],z:CZ-zz[i-1]}); }
      return p;
    }
    var RING_X=APRON[0][1]-SITE_INSET;      // 103.5 — the west/east faces
    var GATE_X=CX-RING_X, SVC_X=CX+RING_X;

    yield;
    // ---- 1. the perimeter, and the TWO places you cross it -----------------
    // MEASURED, NOT ASSUMED. Every segment is sampled against the building
    // envelope and the worst clearance in the whole loop is published on the
    // census, so a re-tiered bowl that pushes the facade back into the fence
    // shows up as a NUMBER instead of as a screenshot. Build-time only: 78
    // vertices at 8 samples is a few hundred hypots, once.
    var sitePath=ringPath();
    (function(){
      var worst=1e9,i,t,a,b,x,z,c;
      for(i=0;i<sitePath.length;i++){
        a=sitePath[i]; b=sitePath[(i+1)%sitePath.length];
        for(t=0;t<=8;t++){
          x=a.x+(b.x-a.x)*t/8; z=a.z+(b.z-a.z)*t/8;
          c=faceClear(x,z); if(c<worst)worst=c;
        }
      }
      siteInfo.faceClear=+worst.toFixed(2);
      siteInfo.fenceVerts=sitePath.length;
    })();
    var gate=null;   // (the venueSite gatehouse is gone; staff posts that read it skip)
    // ---- 1b. THE PERIMETER FENCE, on the solved path. It used to be handed
    //          to CBZ.venueSite.fence, which no longer exists, so the venue
    //          had no fence at all: a compass circle with nothing on it.
    //          Galvanised posts every 3 m, top and bottom rails, the chain-link
    //          as one see-through skin, an oriented collider every 4 panels;
    //          open at the front gate, the service gate and the two walks from
    //          the car parks.
    yield; yield* (function*(){
      var BGU=THREE.BufferGeometryUtils;
      if(!BGU||!BGU.mergeBufferGeometries||!sitePath||sitePath.length<3)return;
      var nN=null,nS=null,i,p;
      for(i=0;i<sitePath.length;i++){ p=sitePath[i];
        if(!nN||Math.hypot(p.x-CX,p.z-(CZ-400))<Math.hypot(nN.x-CX,nN.z-(CZ-400)))nN=p;
        if(!nS||Math.hypot(p.x-CX,p.z-(CZ+400))<Math.hypot(nS.x-CX,nS.z-(CZ+400)))nS=p; }
      var gaps=[{x:GATE_X,z:CZ,half:11},{x:SVC_X,z:CZ,half:7},{x:CX,z:nN.z,half:4},{x:CX,z:nS.z,half:4}];
      var pts=[],a,b,L,n,t,k;
      for(i=0;i<sitePath.length;i++){
        a=sitePath[i]; b=sitePath[(i+1)%sitePath.length]; L=Math.hypot(b.x-a.x,b.z-a.z); n=Math.max(1,Math.round(L/3));
        for(k=0;k<n;k++){ t=k/n; pts.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t}); }
      }
      function open(q){ for(var g=0;g<gaps.length;g++)if(Math.hypot(q.x-gaps[g].x,q.z-gaps[g].z)<gaps[g].half)return true; return false; }
      var H=2.6,Y=PY,post=[],rail=[],skin=[],run=[],panels=0;
      function* flush(){
        if(run.length<2){run=[];return;}
        for(var k2=0;k2<run.length;k2++){
          if((k2&31)===31)yield;
          var q=run[k2];
          post.push(new THREE.CylinderGeometry(0.045,0.05,H,6).translate(q.x,Y+H/2,q.z));
          if(!k2)continue;
          var r=run[k2-1],len=Math.hypot(q.x-r.x,q.z-r.z),yaw=-Math.atan2(q.z-r.z,q.x-r.x),mx=(q.x+r.x)/2,mz=(q.z+r.z)/2;
          rail.push(new THREE.BoxGeometry(len,0.04,0.04).rotateY(yaw).translate(mx,Y+0.08,mz));
          rail.push(new THREE.BoxGeometry(len,0.04,0.04).rotateY(yaw).translate(mx,Y+H-0.03,mz));
          skin.push(new THREE.PlaneGeometry(len,H-0.1).rotateY(yaw).translate(mx,Y+H/2,mz));
          panels++;
          if(k2%4===0||k2===run.length-1){
            var a0=run[Math.max(0,k2-4)];
            solidYaw((a0.x+q.x)/2,(a0.z+q.z)/2,Math.hypot(q.x-a0.x,q.z-a0.z)/2,0.08,Math.atan2(-(q.z-a0.z),q.x-a0.x),Y,Y+H);
          }
        }
        run=[];
      }
      // start the walk at a gap so no run wraps round the seam
      var s0=0; for(i=0;i<pts.length;i++)if(open(pts[i])){s0=i;break;}
      for(i=0;i<pts.length;i++){ p=pts[(s0+i)%pts.length]; if(open(p))yield* flush(); else run.push(p); }
      yield* flush();
      var lm=CBZ.mat||mat;
      function add(geos,m){ if(!geos.length)return; var mesh=new THREE.Mesh(BGU.mergeBufferGeometries(geos),m);
        mesh.matrixAutoUpdate=false; mesh.updateMatrix(); mesh.name="ironjaw-perimeter"; root.add(mesh);
        for(var g=0;g<geos.length;g++)geos[g].dispose(); geos.length=0; }
      yield; add(post,lm(0x9aa0a6)); add(rail,lm(0x9aa0a6));
      yield; add(skin,new THREE.MeshLambertMaterial({color:0x8a9096,transparent:true,opacity:0.28,side:THREE.DoubleSide,depthWrite:false}));
      siteInfo.fencePanels=panels; siteInfo.gates=4;
    })();
    // ---- 3b. THE FIRE LANE, which is the reason the rest of this ring is
    //          empty. A building over 9.14 m tall owes IFC D105 an AERIAL
    //          apparatus road: 7.92 m of unobstructed width, standing off the
    //          wall by at least 4.57 m, running parallel to at least one whole
    //          side. This bowl is 26 m tall and had NOTHING — which is exactly
    //          why the perimeter, the car park and the planters were all free
    //          to creep up to the wall. Drawing the lane makes the rule
    //          VISIBLE: everything above and below now stands outside it
    //          because there is a road there, not because a comment said so.
    //
    //          It is drawn as the building is built — a rounded rectangle
    //          walked at a fixed offset from the same core rect — so it can
    //          never drift from the facade it rings. Two instanced pools it
    //          already flushes, no new draw call.
    function ringWalk(d,pitch,cb){
      var i,n,step,a,k,side;
      // four straights along the core rect's faces
      var st=[[1,0,CORE_A+d,-CORE_B,CORE_B],[0,1,CORE_B+d,CORE_A,-CORE_A],
              [-1,0,-CORE_A-d,CORE_B,-CORE_B],[0,-1,-CORE_B-d,-CORE_A,CORE_A]];
      for(side=0;side<4;side++){
        var nx=st[side][0],nz=st[side][1],fix=st[side][2],a0=st[side][3],a1=st[side][4];
        n=Math.max(1,Math.round(Math.abs(a1-a0)/pitch)); step=(a1-a0)/n;
        for(i=0;i<n;i++){
          k=a0+step*(i+0.5);
          cb(CX+(nx?fix:k),CZ+(nx?k:fix),Math.atan2(nx,nz),Math.abs(step),false,i);
        }
        // the corner arc that follows this straight
        var ox=CX+((side===0||side===3)?CORE_A:-CORE_A);
        var oz=CZ+((side===0||side===1)?CORE_B:-CORE_B);
        var a2=side*Math.PI/2; n=Math.max(2,Math.round(d*(Math.PI/2)/pitch));
        step=(Math.PI/2)/n;
        for(i=0;i<n;i++){
          a=a2+step*(i+0.5);
          cb(ox+Math.cos(a)*d,oz+Math.sin(a)*d,Math.atan2(Math.cos(a),Math.sin(a)),d*step,true,i);
        }
      }
    }
    // The ring is the GENERAL access road (IFC 503.2.1, 6.1 m) all the way
    // round, because that is what fits at the poles; the mandated AERIAL width
    // is added as a hardstanding widening on the EAST straight, which is where
    // a fire crew would actually set up — the loading docks, the yard and the
    // service gate are all on that side, and it is the only side arena_venue.js
    // has not already filled with a marquee and two ticket booths.
    var RING_IN=FACE_D+1.0, RING_W=6.1, RING_D=RING_IN+RING_W/2;
    ringWalk(RING_D,5.0,function(lx,lz,lyaw,llen,corner,idx){
      // the loading dock stands in the road here, which is what a dock IS —
      // the carriageway breaks for it and the aerial apron outboard carries on.
      if(lx>CX+CORE_A&&Math.abs(lz-CZ)<7.0)return;
      var dy=corner?((idx&1)?0.004:0.002):0;
      dark.push({x:lx,y:PY+0.03+dy,z:lz,sx:llen,sy:0.06,sz:RING_W,ry:lyaw});
      white.push({x:lx,y:PY+0.068+dy,z:lz,sx:llen*0.62,sy:0.025,sz:0.14,ry:lyaw});   // edge line
    });
    ringWalk(RING_IN+RING_W+0.35,7.0,function(lx,lz,lyaw,llen,corner,idx){
      var dy=corner?((idx&1)?0.004:0.002):0;
      dark.push({x:lx,y:PY+0.09+dy,z:lz,sx:llen,sy:0.18,sz:0.3,ry:lyaw});      // outer kerb
    });
    // the aerial widening: from the ring's outer edge out to the far side of
    // the 7.92 m band, so the whole 4.6 -> 12.52 zone D105.3 asks for is one
    // unobstructed hardstanding. Everything the yard puts down now starts past
    // its outer edge.
    var AER_IN=CORE_A+RING_IN+RING_W, AER_OUT=CORE_A+FACE_D+FIRE_STANDOFF+FIRE_LANE;
    dark.push({x:CX+(AER_IN+AER_OUT)/2,y:PY+0.028,z:CZ,
               sx:AER_OUT-AER_IN,sy:0.056,sz:CORE_B*2+8});
    for(var fl=-1;fl<=1;fl+=2){
      white.push({x:CX+(AER_IN+AER_OUT)/2,y:PY+0.065,z:CZ+fl*(CORE_B+3.6),
                  sx:AER_OUT-AER_IN-1.2,sy:0.03,sz:0.14});
    }

    // (sections 4 and 4b, the on-island bays and the overflow lot, were
    // written against CBZ.venueSite, which went with speedway_structures.js
    // and never came back: neither ever built a bay. Deleted; the ground car
    // parks in 4c below are the arena's parking.)
    var lots=[];     // (the pole lots: none now; the lamps and the car-park staff below walk this list)
    siteInfo.bays=siteInfo.onSiteBays+siteInfo.overflowBays;
    // ---- 4c. THE GROUND CAR PARKS. Everything above hangs on CBZ.venueSite,
    //          and nothing in the game defines it: the on-site bays and the
    //          overflow lot have never built a single bay, so a 20,000-seat
    //          arena stood on a bare concrete disc in a field with one narrow
    //          causeway to it and nowhere to leave a car. These are the lots
    //          an arena actually has: two surface car parks on the open ground
    //          north and south of the venue, each entered off the Mercy road
    //          by its own throat, laid in standard 90-degree modules (two rows
    //          of STALL_W x STALL_D either side of an AISLE_W aisle), lit by
    //          twin-head masts on planted strips, and joined to the venue's
    //          apron by a paved walk. A module that meets ground another place
    //          has claimed is not laid. Each lot's stalls go to the shared car
    //          park filler (city/carparks.js) at the end.
    yield; yield* (function* groundLots(){
      var BGU=THREE.BufferGeometryUtils;
      if(!BGU||!BGU.mergeBufferGeometries)return;
      var MOD=2*STALL_D+AISLE_W, STRIP=2.4, LX1=CX+120, Y=0.06, FX0=488, FX1=497;
      var lm=CBZ.mat||mat;
      var regs=(city&&city.regions)||[];
      function claimed(x0,x1,z0,z1){
        for(var i=0;i<regs.length;i++){
          var r=regs[i]; if(!r)continue;
          var n=r.name||"";
          if(r.underlay===true||r.biome==="wilds"||/^Ironjaw|bridge|causeway|link/i.test(n))continue;
          if(r.kind==="circle"){
            var qx=Math.max(x0,Math.min(r.cx,x1)), qz=Math.max(z0,Math.min(r.cz,z1));
            if(Math.hypot(qx-r.cx,qz-r.cz)<r.r+(r.pad||0)+28)return true;   // (a round island has a beach round it)
            continue;
          }
          if(r.minX==null||(r.maxX-r.minX)>1200||(r.maxZ-r.minZ)>1200)continue;
          if(r.maxX<x0||r.minX>x1||r.maxZ<z0||r.minZ>z1)continue;
          return true;
        }
        return false;
      }
      var slab=[],line=[],kerb=[],grass=[],pole=[],head=[],lens=[],walk=[];
      function P(w,d,x,z,y){ return new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,y==null?Y:y,z); }
      function mast(x,z){
        pole.push(new THREE.CylinderGeometry(0.11,0.17,10,8).translate(x,5,z));
        pole.push(new THREE.CylinderGeometry(0.06,0.06,2.6,6).rotateZ(Math.PI/2).translate(x,9.9,z));
        for(var sg=-1;sg<=1;sg+=2){
          head.push(new THREE.BoxGeometry(0.9,0.16,0.42).translate(x+sg*1.3,9.95,z));
          lens.push(new THREE.BoxGeometry(0.78,0.02,0.32).translate(x+sg*1.3,9.86,z));
        }
        solid(x-0.2,z-0.2,x+0.2,z+0.2);
      }
      var made=0, lotsOut=[];
      for(var side=-1;side<=1;side+=2){
        var stalls=[];
        // the south lot starts further east: Commerce Annex's island and beach
        // come up to the road on that side
        var LX0=side<0?512:548, cols=Math.floor((LX1-LX0)/STALL_W);
        var zEdge=CZ+side*(R+10), mods=0, zFar=zEdge;
        for(var m=0;m<6;m++){
          var a=zEdge+side*m*(MOD+STRIP), b=a+side*MOD;
          if(claimed(LX0-4,LX1,Math.min(a,b),Math.max(a,b)))break;
          yield;
          var z0=Math.min(a,b), zc=(a+b)/2;
          slab.push(P(LX1-LX0,MOD,(LX0+LX1)/2,zc));
          // the module's aisle butts cleanly between feeder lane FX1 and LX0
          slab.push(P(LX0-FX1,AISLE_W,(LX0+FX1)/2,z0+STALL_D+AISLE_W/2));
          for(var c=0;c<=cols;c++){
            var x=LX0+c*STALL_W;
            line.push(new THREE.BoxGeometry(0.12,0.015,STALL_D-0.3).translate(x,Y+0.0225,z0+STALL_D/2));
            line.push(new THREE.BoxGeometry(0.12,0.015,STALL_D-0.3).translate(x,Y+0.0225,z0+MOD-STALL_D/2));
          }
          for(c=0;c<cols;c++){
            var sx=LX0+(c+0.5)*STALL_W;
            stalls.push({x:sx,z:z0+STALL_D/2,h:0},{x:sx,z:z0+MOD-STALL_D/2,h:Math.PI});
            made+=2;
          }
          // kerb at the far (east) end of every module; the planted strip and
          // its masts beyond each module
          kerb.push(new THREE.BoxGeometry(0.3,0.15,MOD).translate(LX1+0.15,0.075,zc));
          var sz=b+side*STRIP/2;
          grass.push(new THREE.BoxGeometry(LX1-LX0,0.14,STRIP-0.3).translate((LX0+LX1)/2,0.07,sz));
          // kerb and strip stand on their drawn tops, not the slab under them
          plat(LX1,z0,LX1+0.3,z0+MOD,0.15);
          plat(LX0,sz-(STRIP-0.3)/2,LX1,sz+(STRIP-0.3)/2,0.14);
          for(var mx=LX0+20;mx<LX1-8;mx+=42)mast(mx,sz);
          zFar=b; mods++;
        }
        if(!mods)continue;
        var zlo=Math.min(zEdge,zFar), zhi=Math.max(zEdge,zFar);
        lotsOut.push({id:"ironjaw:"+(side<0?"north":"south"),stalls:stalls,door:{x:CX,z:zEdge},
          box:{x0:FX0,x1:LX1,z0:zlo,z1:zhi}});
        // the feeder down the west side, and the throat off the Mercy road
        slab.push(P(FX1-FX0,zhi-zlo,(FX0+FX1)/2,(zlo+zhi)/2));
        slab.push(P(FX0-ROAD_X0-11.5,AISLE_W+2,(FX0+ROAD_X0+11.5)/2,zEdge+side*(STALL_D+AISLE_W/2)));
        var zk=zFar+side*(STRIP+0.15);
        kerb.push(new THREE.BoxGeometry(LX1-LX0,0.15,0.3).translate((LX1+LX0)/2,0.075,zk));
        plat(LX0,zk-0.15,LX1,zk+0.15,0.15);
        // the walk from the lot to the venue's apron, on the arena's axis
        var wz0=zEdge-side*1, wz1=CZ+side*(R-2);
        walk.push(P(5,Math.abs(wz1-wz0),CX,(wz0+wz1)/2,Y+0.02));
        if(CBZ.terrainFlattenUnder)CBZ.terrainFlattenUnder({name:"Ironjaw car park",minX:ROAD_X0+10,maxX:LX1+4,minZ:zlo-STRIP-2,maxZ:zhi+STRIP+2});
      }
      if(!slab.length)return;
      function add(geos,mt,cast){
        if(!geos.length)return;
        var mesh=new THREE.Mesh(BGU.mergeBufferGeometries(geos),mt);
        mesh.castShadow=!!cast; mesh.receiveShadow=true;
        mesh.matrixAutoUpdate=false; mesh.updateMatrix(); mesh.name="ironjaw-car-parks";
        root.add(mesh);
        for(var i=0;i<geos.length;i++)geos[i].dispose(); geos.length=0;
      }
      function decalMat(hex,factor,units){
        var m=lm(hex).clone();
        m.polygonOffset=true; m.polygonOffsetFactor=factor; m.polygonOffsetUnits=units;
        return m;
      }
      if(CBZ.registerDrawnGround)CBZ.registerDrawnGround(slab.concat(walk).map(function(g){
        g.computeBoundingBox(); var b=g.boundingBox; return {x0:b.min.x,x1:b.max.x,z0:b.min.z,z1:b.max.z,y:b.max.y};
      }),{name:"Ironjaw car parks"});
      yield; add(slab,lm(0x3c3f44));
      yield; add(line,decalMat(0xe2e2de,-1,-4),false);
      yield; add(walk,decalMat(0xa9a7a0,-1,-3),false);
      yield; add(kerb,lm(0xb6b2a8));
      yield; add(grass,lm(0x4e6a38));
      yield; add(pole,lm(0x7d8186),true);
      yield; add(head,lm(0x55595e),true);
      yield; add(lens,lm(0xf4f1e2,{emissive:0xf4f1e2,ei:0.35}));
      siteInfo.groundBays=made;
      siteInfo.bays+=made;
      // THE CARS: the shared car park filler (city/carparks.js) stands real,
      // enterable cars in these bays when the eye comes near, fullest by the
      // walk to the doors and thinning out to the far rows, and takes the
      // untouched ones away again when it leaves. (The old filler put 42 cars
      // in list order, so all of them landed in the north lot's first rows
      // and the south lot stood empty.)
      siteInfo.lots=lotsOut.map(function(L){return L.box;});
      if(CBZ.carParks)for(var li=0;li<lotsOut.length;li++)CBZ.carParks.register({id:lotsOut[li].id,stalls:lotsOut[li].stalls,door:lotsOut[li].door});
    })();
    yield;
    // ---- 5. lamps: down the causeway, across the forecourt, over the lot ---
    if(VS&&VS.lampRow){
      var lp=[],i2;
      for(i2=0;i2<5;i2++){                                  // the causeway deck
        var lxc=CW_X0+8+i2*8;
        lp.push({x:lxc,z:CZ-7.0,fx:0,fz:1});
        lp.push({x:lxc,z:CZ+7.0,fx:0,fz:-1});
      }
      VS.lampRow({root:root,pts:lp,y:CW_Y,poleH:5.6,reach:1.9,rise:0.30,poleR:0.11,solid:solid});
      lp=[];
      for(i2=-1;i2<=1;i2+=2){                               // the forecourt
        lp.push({x:CX-96,z:CZ+i2*11,fx:0,fz:-i2});
        lp.push({x:CX-86.5,z:CZ+i2*11,fx:0,fz:-i2});
      }
      lp.push({x:CX-96,z:CZ+24,fx:0,fz:-1});
      // Over the pole lots: on the INBOARD kerb only. Never in the aisle —
      // that is where the cars turn — and never on the row's own outboard
      // edge, which is where the noses are.
      for(var lk=0;lk<lots.length;lk++){
        var lkl=lots[lk], face=(lkl.zIn>CZ)?1:-1;
        for(i2=0;i2<4;i2++){
          lp.push({x:lkl.x0+lkl.w*(i2+0.5)/4,z:lkl.zIn-face*1.6,fx:0,fz:face});
        }
      }
      VS.lampRow({root:root,pts:lp,y:PY,poleH:6.4,reach:2.1,rise:0.32,poleR:0.12,solid:solid});
    }
    yield;
    // ---- 6. banner masts on the forecourt (the venue's colours, standing up)
    for(var bm=0;bm<6;bm++){
      var bz=bm===4?CZ+20.5:CZ-27+bm*10.8, bx=CX-94;      // (the fifth stood in the middle of the merchandise stall, up through its roof and its name)
      if(Math.abs(bz-CZ)<9){continue;}                     // keep the entry axis clear
      steel.push({x:bx,y:PY+4.6,z:bz,sx:0.16,sy:9.2,sz:0.16});
      gold.push({x:bx,y:PY+9.3,z:bz,sx:0.34,sy:0.34,sz:0.34});
      (CBZ.hash01(bx,bz,0x1A)<0.5?redP:blueP).push(
        {x:bx+0.55,y:PY+7.0,z:bz,sx:1.05,sy:3.4,sz:0.06});
      solid(bx-0.2,bz-0.2,bx+0.2,bz+0.2,PY,PY+2.2);
    }
    yield;
    // ---- 7. stalls on the north forecourt, benches, planters --------------
    // A STALL IS A LITTLE BUILDING WITH A HATCH IN IT. These were a dark
    // cube under a red or blue lid with a grey slab and a white slab stuck on
    // it: the race stadium's lemonade stands. Each is now a kiosk: a plinth,
    // three panelled walls, a counter cabinet with a timber
    // top on brackets, an open serving hatch under a roller-shutter box, a
    // canvas awning on struts with a scalloped valance, a lit sign on the
    // roof, and inside what it sells (a grill, fryer and drinks fountain and
    // a glass-door fridge; or shirts on a rail and caps on a shelf).
    // Local frame: x along the front, z toward the customer (face = +-1 on world z).
    var stallSigns=[];
    function stall(sx2,sz2,face,tone,kind){
      var T=tone?redP:blueP, T2=tone?blueP:redP;
      function P(pool,lx,y,lz,w,h,d,o){
        var it={x:sx2+lx,y:PY+y,z:sz2+face*lz,sx:w,sy:h,sz:d};
        if(o&&o.rx)it.rx=face*o.rx;
        pool.push(it); return it;
      }
      var W=3.6,D=2.4,HW=W/2,HD=D/2;
      P(dark,0,0.08,0,W+0.1,0.16,D+0.1);                                   // plinth
      P(cream,0,1.41,-HD+0.05,W,2.5,0.1);                                  // back wall
      for(var e=-1;e<=1;e+=2){
        P(cream,e*(HW-0.05),1.41,0,0.1,2.5,D);                             // side walls
        P(T,e*(HW-0.04),0.55,0,0.12,0.5,D-0.2);                            // painted dado band
        P(steel,e*HW,1.41,HD,0.08,2.5,0.08);                               // corner posts
        P(steel,e*HW,1.41,-HD,0.08,2.5,0.08);
      }
      // the front: a counter cabinet below the hatch, piers either side, a header
      P(T,0,0.6,HD-0.05,W,0.88,0.1);                                       // cabinet face
      P(dark,0,0.21,HD-0.02,W,0.1,0.12);                                   // kick strip
      for(var pn=0;pn<4;pn++)P(cream,-1.35+pn*0.9,0.62,HD+0.005,0.74,0.58,0.02);   // panel insets
      P(wood,0,1.08,HD+0.12,W+0.1,0.06,0.5);                               // counter top
      for(var bk=-1;bk<=1;bk++)P(steel,bk*1.4,0.96,HD+0.18,0.05,0.18,0.3);   // brackets under it
      for(e=-1;e<=1;e+=2)P(cream,e*(HW-0.12),1.68,HD-0.05,0.24,1.16,0.1); // hatch piers
      P(cream,0,2.46,HD-0.05,W,0.42,0.1);                                  // header
      P(dark,0,2.32,HD+0.04,W-0.36,0.18,0.18);                             // roller-shutter box
      for(e=-1;e<=1;e+=2)P(steel,e*(HW-0.26),1.68,HD+0.02,0.05,1.14,0.07); // shutter guides
      P(steel,0,2.72,0,W+0.3,0.1,D+0.3);                                   // roof slab
      // awning: canvas pitched off the header on two struts, scalloped valance
      P(T,0,2.5,HD+0.55,W+0.2,0.04,1.08,{rx:0.29});
      for(var vi=0;vi<8;vi++)P((vi%2)?white:T,-HW+0.24+vi*0.45,2.24,HD+1.07,0.44,0.2,0.03);
      for(e=-1;e<=1;e+=2)P(steel,e*(HW-0.2),2.12,HD+0.48,0.04,0.04,1.02,{rx:-0.4});
      for(var lp=0;lp<3;lp++)P(glowW,-1.1+lp*1.1,2.21,HD+0.32,0.5,0.03,0.08);   // lamps under it
      // roof sign: a framed box with its name on both faces (quads below)
      P(dark,0,3.1,0.2,W-0.5,0.62,0.16);
      for(e=-1;e<=1;e+=2)P(steel,e*1.1,2.86,0.2,0.06,0.18,0.06);
      stallSigns.push({x:sx2,y:PY+3.1,z:sz2+face*(0.2+0.085),yaw:face>0?0:Math.PI,kind:kind});
      stallSigns.push({x:sx2,y:PY+3.1,z:sz2+face*(0.2-0.085),yaw:face>0?Math.PI:0,kind:kind});
      // inside, seen through the hatch
      if(kind==="food"){
        P(steel,-0.45,0.47,-HD+0.4,2.4,0.94,0.6);                          // back counter
        P(dark,-1.05,0.98,-HD+0.4,0.8,0.08,0.5);                           // griddle
        P(steel,-1.05,1.08,-HD+0.18,0.8,0.12,0.06);                        // splashback
        P(steel,-0.1,1.1,-HD+0.4,0.44,0.34,0.5);                           // fryer
        P(dark,-0.1,1.29,-HD+0.4,0.36,0.04,0.42);                          // fryer well
        P(steel,0.6,1.24,-HD+0.4,0.5,0.6,0.36);                            // drinks fountain
        for(var nz=0;nz<4;nz++)P(white,0.42+nz*0.12,1.02,-HD+0.6,0.04,0.08,0.04);
        P(glassD,HW-0.45,1.11,-HD+0.38,0.68,1.9,0.6);                      // glass-door fridge
        P(steel,HW-0.45,1.11,-HD+0.69,0.7,1.92,0.03);
        P(glassD,HW-0.45,1.11,-HD+0.705,0.56,1.72,0.01);
        P(dark,-1.3,1.16,HD-0.02,0.34,0.12,0.28);                          // till on the counter
        P(white,0.4,1.15,HD+0.05,0.12,0.1,0.1);                            // napkins
        P(redP,0.62,1.17,HD+0.05,0.05,0.14,0.05);                          // sauce bottles
        P(gold,0.72,1.17,HD+0.05,0.05,0.14,0.05);
      } else {
        P(wood,0,1.25,-HD+0.25,W-0.6,0.04,0.3);                            // cap shelf
        for(var cp=0;cp<6;cp++)P(cp%2?T2:dark,-1.25+cp*0.5,1.32,-HD+0.25,0.26,0.1,0.22);
        P(steel,0,2.02,-HD+0.3,W-0.6,0.03,0.03);                           // hanging rail
        for(var sh=0;sh<6;sh++){
          var sp=[T,white,dark,T2,white,T][sh];
          P(sp,-1.25+sh*0.5,1.72,-HD+0.3,0.42,0.56,0.04);                  // a shirt on a hanger
          P(steel,-1.25+sh*0.5,1.99,-HD+0.3,0.02,0.06,0.02);
        }
        for(var st=0;st<3;st++)P(st%2?white:T,-0.8+st*0.55,1.17,HD-0.05,0.38,0.12+st*0.03,0.3);  // folded stacks
        P(dark,1.3,1.16,HD-0.02,0.34,0.12,0.28);                           // till
      }
      solid(sx2-1.9,sz2-1.3,sx2+1.9,sz2+1.3,PY,PY+2.8);
      solid(sx2-1.85,sz2+face*1.3,sx2+1.85,sz2+face*1.48,PY,PY+1.12);    // counter lip
      // the vendor stands BEHIND the counter, facing the customer side
      return {x:sx2,z:sz2+face*0.85,face:face>0?0:Math.PI};
    }
    var merch=stall(CX-95,CZ+16,1,true,"merch");
    var food =stall(CX-95,CZ+25,1,false,"food");
    if(ctex&&CBZ.arenaVenue&&CBZ.arenaVenue.quads&&stallSigns.length){
      var sgTex=ctex(512,128,function(c,w,h){
        var cells=[["FIGHT MERCH","#c22333"],["FOOD & DRINK","#2246c2"]];
        for(var i=0;i<2;i++){
          var x0=i*w/2;
          c.fillStyle="#14161b"; c.fillRect(x0,0,w/2,h);
          c.strokeStyle=cells[i][1]; c.lineWidth=8; c.strokeRect(x0+6,6,w/2-12,h-12);
          c.fillStyle="#fff2d0"; c.font="bold 40px Arial"; c.textAlign="center"; c.textBaseline="middle";
          c.fillText(cells[i][0],x0+w/4,h/2,w/2-30);
        }
      });
      if(sgTex){
        var sq=CBZ.arenaVenue.quads();
        for(var si=0;si<stallSigns.length;si++){
          var sg=stallSigns[si], u0=sg.kind==="food"?0.5:0;
          sq.add(sg.x,sg.y,sg.z,2.9,0.54,sg.yaw,u0+0.004,0.02,u0+0.496,0.98);
        }
        var sgg=sq.geo();
        if(sgg){
          var sgm=new THREE.Mesh(sgg,new THREE.MeshBasicMaterial({map:sgTex}));
          sgm.userData.arenaStallSigns=true;
          root.add(sgm);
        }
      }
    }
    if(CBZ.furnish){
      // benches face the entry axis; the boxes go into THIS file's root and
      // this file's collider ledger, never materials.js's global scene.
      var furnBox=function(fx,fy,fz,fw,fh,fd,fc,fo){
        fo=fo||{};
        var mo=(fo.emissive!=null)?{emissive:fo.emissive,ei:fo.ei!=null?fo.ei:0.5}:null;
        var mm=new THREE.Mesh(new THREE.BoxGeometry(fw,fh,fd),mat(fc,mo));
        mm.position.set(fx,fy,fz); mm.castShadow=!!fo.cast; mm.receiveShadow=true;
        // deliberately NO userData: these are plain static scenery, so
        // core/batch.js is allowed to fold all of them into the city merge
        // (a bench is ~5 boxes and 4 benches spared would be 20 draw calls).
        root.add(mm);
        if(fo.solid){var sc=solid(fx-fw/2,fz-fd/2,fx+fw/2,fz+fd/2,fo.y0,fo.y1);if(sc&&fo.noStep)sc.noStep=true;}
        return mm;
      };
      // The north forecourt is the one part of the ring the car park does NOT
      // want, so it gets the seating: four benches facing back down the entry
      // axis, between the stalls and the facade.
      for(var bi=0;bi<4;bi++){
        var byz=CZ+13+bi*8;
        try{ CBZ.furnish.bench(CX-86,PY,byz,Math.PI,
          {box:furnBox,solid:true,len:2.2,tone:{wood:0x6b5a42,frame:0x3a3f47}}); }catch(e){}
      }
    }
    // planters, in a straight run down the forecourt's west edge — inside the
    // 107-unit apron band, so every one of them stands on real platform
    var PLANT=[-22,-14,14,22,29];
    // A PLANTER HOLDS A PLANT. These were a concrete block with a grey slab
    // on top. Now: four walls with a coping, soil sunk below the rim, and a
    // shrub of leaf clumps (one instanced draw for all of them).
    for(var pl2=0;pl2<PLANT.length;pl2++){
      var px2=CX-97, pz2=CZ+PLANT[pl2];
      for(var pw=-1;pw<=1;pw+=2){
        concrete.push({x:px2+pw*0.98,y:PY+0.35,z:pz2,sx:0.24,sy:0.7,sz:2.2});
        concrete.push({x:px2,y:PY+0.35,z:pz2+pw*0.98,sx:1.72,sy:0.7,sz:0.24});
        concrete.push({x:px2+pw*1.0,y:PY+0.73,z:pz2,sx:0.32,sy:0.07,sz:2.3});      // coping
        concrete.push({x:px2,y:PY+0.73,z:pz2+pw*1.0,sx:1.68,sy:0.07,sz:0.32});
      }
      soil.push({x:px2,y:PY+0.55,z:pz2,sx:1.74,sy:0.1,sz:1.74});
      var nClump=5+((CBZ.hash01(px2,pz2,0x3C)*3)|0);
      for(var lc=0;lc<nClump;lc++){
        var la=lc*2.4+CBZ.hash01(px2,pz2+lc,0x3D)*0.8, lr=lc?0.35+0.25*CBZ.hash01(px2+lc,pz2,0x3E):0;
        var ls=lc?0.55+0.25*CBZ.hash01(px2,pz2,lc):0.95;
        leaf.push({x:px2+Math.cos(la)*lr,y:PY+0.62+ls*0.42+(lc?0:0.25),z:pz2+Math.sin(la)*lr,
                   sx:ls,sy:ls*0.85,sz:ls,ry:la});
      }
      solid(px2-1.1,pz2-1.1,px2+1.1,pz2+1.1,PY,PY+0.7);
    }
    yield;
    // ---- 8. THE BACK OF HOUSE. A venue whose every side looks like the front
    //         has no front. The east ring gets what an arena's east ring has:
    //         skips, stillages, a loading dock and nobody's idea of a plaza. --
    (function serviceYard(){
      // OUTBOARD OF THE FIRE LANE, and that is what moved it. The yard used to
      // start at FACE_X + 9, i.e. 9 m off a 26 m wall, which put its skips and
      // its slab squarely inside the aerial-apparatus zone the building is owed
      // — the one strip on the whole site that has to stay unobstructed. It now
      // begins where that hardstanding ends and stops 1.5 m short of the
      // perimeter, so back-of-house occupies exactly the band left over.
      var yx=CX+AER_OUT+2.5, yOut=CX+fenceHalf(CZ)-1.5;
      concrete.push({x:(yx-2.5+yOut)/2,y:PY+0.06,z:CZ,
                     sx:yOut-yx+2.5,sy:0.12,sz:30});                   // yard slab
      // SKIPS: open steel bins with sloped ends, a top rim, side ribs,
      // lifting lugs and runners, rubbish showing over the rim (they were a
      // dark box with a grey lid).
      for(var d2=0;d2<5;d2++){
        var dz2=CZ-13+d2*6.5;
        skipY.push({x:yx,y:PY+0.2,z:dz2,sx:1.9,sy:0.08,sz:3.2});                 // floor
        for(var sw=-1;sw<=1;sw+=2){
          skipY.push({x:yx+sw*1.0,y:PY+0.6,z:dz2,sx:0.06,sy:0.8,sz:3.3});        // sides, lower
          skipY.push({x:yx+sw*1.0,y:PY+1.4,z:dz2,sx:0.06,sy:0.8,sz:4.1});        // sides, upper
          skipY.push({x:yx,y:PY+1.0,z:dz2+sw*1.95,sx:2.0,sy:1.7,sz:0.06,rx:sw*0.36});   // sloped ends
          dark.push({x:yx+sw*1.04,y:PY+1.8,z:dz2,sx:0.1,sy:0.1,sz:4.5});          // top rim
          dark.push({x:yx,y:PY+1.8,z:dz2+sw*2.25,sx:2.1,sy:0.1,sz:0.1});
          for(var rb=-1;rb<=1;rb++)skipY.push({x:yx+sw*1.05,y:PY+1.0,z:dz2+rb*1.2,sx:0.06,sy:1.6,sz:0.12});   // ribs
          for(var lg=-1;lg<=1;lg+=2)steel.push({x:yx+sw*1.1,y:PY+1.55,z:dz2+lg*1.7,sx:0.12,sy:0.22,sz:0.1});  // lugs
          dark.push({x:yx+sw*0.6,y:PY+0.08,z:dz2,sx:0.16,sy:0.16,sz:3.4});        // runners
        }
        // what was thrown in: flattened boxes and a sack, over the rim
        card.push({x:yx-0.3,y:PY+1.62,z:dz2-0.6,sx:0.9,sy:0.5,sz:0.7,ry:0.3});
        card.push({x:yx+0.35,y:PY+1.7,z:dz2+0.7,sx:0.7,sy:0.4,sz:0.9,ry:-0.5,rz:0.2});
        dark.push({x:yx+0.1,y:PY+1.6,z:dz2+0.05,sx:0.6,sy:0.45,sz:0.5,ry:0.8});
        solid(yx-1.2,dz2-2.3,yx+1.2,dz2+2.3,PY,PY+1.9);
      }
      // PALLETS AND ROLL CAGES where the deliveries are dropped (they were
      // seven concrete blocks of random height): a timber pallet with its
      // boxes stacked on it, or a steel roll cage on castors with stock in it.
      for(var cr=0;cr<7;cr++){
        var cx2=yx+4+(cr%3)*2.4, cz2=CZ-9+Math.floor(cr/3)*7.5;
        var ch2=0.9+CBZ.hash01(cx2,cz2,0x2B)*0.7, cyaw=CBZ.hash01(cx2,cz2,0x2C)*0.5-0.25;
        var cc=Math.cos(cyaw), cs=Math.sin(cyaw);
        var LP=function(pool,lx,y,lz,w,h,d){
          pool.push({x:cx2+lx*cc+lz*cs,y:PY+y,z:cz2-lx*cs+lz*cc,sx:w,sy:h,sz:d,ry:cyaw});
        };
        if(cr%3!==1){
          LP(wood,0,0.135,0,1.2,0.03,1.0);                                    // pallet deck
          for(var pr=-1;pr<=1;pr++){
            LP(wood,0,0.06,pr*0.44,1.2,0.1,0.1);                              // stringers
            LP(wood,pr*0.55,0.02,0,0.1,0.04,1.0);
          }
          var layers=Math.max(2,Math.round(ch2/0.4));
          for(var ly=0;ly<layers;ly++)for(var bx2=0;bx2<4;bx2++){
            LP(card,(bx2%2?0.29:-0.29),0.15+0.2+ly*0.4,(bx2<2?0.24:-0.24),0.56,0.38,0.46);
          }
          LP(white,0,0.15+layers*0.4+0.01,0,1.18,0.02,0.98);                  // wrap over the top
          solid(cx2-0.75,cz2-0.75,cx2+0.75,cz2+0.75,PY,PY+0.15+layers*0.4);
        } else {
          for(var cxp=-1;cxp<=1;cxp+=2)for(var czp=-1;czp<=1;czp+=2){
            LP(steel,cxp*0.38,0.95,czp*0.33,0.04,1.6,0.04);                   // corner uprights
            LP(dark,cxp*0.32,0.06,czp*0.28,0.1,0.12,0.1);                     // castors
          }
          LP(steel,0,0.17,0,0.8,0.04,0.7);                                    // base
          for(var mh=0;mh<5;mh++){                                            // mesh sides
            var my=0.45+mh*0.3;
            LP(steel,0,my,0.33,0.76,0.02,0.02); LP(steel,0,my,-0.33,0.76,0.02,0.02);
            LP(steel,0.38,my,0,0.02,0.02,0.66);
          }
          for(var mv=-2;mv<=2;mv++){ LP(steel,mv*0.15,0.95,0.33,0.02,1.56,0.02); LP(steel,mv*0.15,0.95,-0.33,0.02,1.56,0.02); }
          LP(card,0,0.42,0,0.66,0.46,0.56); LP(card,0.05,0.88,0.02,0.6,0.4,0.5);
          solid(cx2-0.5,cz2-0.45,cx2+0.5,cz2+0.45,PY,PY+1.75);
        }
      }
      // Loading dock: a raised platform OUTSIDE the facade with a roller door
      // on it. It has to stand clear of CX+FACE_X — that is the facade's OUTER
      // face and the concourse begins 2 units behind it, so a dock authored
      // inward would be a truck bay inside the building.
      concrete.push({x:CX+FACE_X+2.4,y:PY+0.6,z:CZ,sx:4.4,sy:1.2,sz:9});
      plat(CX+FACE_X+0.2,CZ-4.5,CX+FACE_X+4.6,CZ+4.5,PY+1.2);
      solid(CX+FACE_X+0.2,CZ-4.5,CX+FACE_X+4.6,CZ+4.5,PY,PY+1.14);
      // A 1.2 m dock is well over physics.js's 0.45 STEP_UP, so it needs steps
      // or it is a platform nothing can reach. Three treads at 0.4 each — and
      // they climb INWARD, alongside the dock, instead of marching east out of
      // the standoff and into the fire lane where they used to end up.
      // The treads are drawn; the walk surface is ONE CBZ.stairs flight from
      // the first riser (x+3.05, apron) to the top tread's nosing (x+1.25,
      // dock height) — three 0.4 m hops became a slope an AI can plan — and
      // the top tread stays a flat platform beside the dock.
      for(var tr=0;tr<3;tr++){
        var ty=PY+0.4*(tr+1), tx2=CX+FACE_X+2.6-tr*0.9;
        concrete.push({x:tx2,y:ty-0.2,z:CZ+5.6,sx:0.9,sy:0.4,sz:2.6});
        if(tr===2)plat(tx2-0.45,CZ+4.3,tx2+0.45,CZ+6.9,ty);
      }
      if(SOLID&&CBZ.stairs)CBZ.stairs.flight({
        bottom:{x:CX+FACE_X+3.05,y:PY,z:CZ+5.6},top:{x:CX+FACE_X+1.25,y:PY+1.2,z:CZ+5.6},
        width:2.6,overlap:0.3,kind:"stair",owner:"arena-dock"});
      // THE DOCK DOOR STANDS UP, and one walks through the wall by it: the
      // facade has a portal here, two metres deep, onto the concourse. The
      // dock's floor runs on through it, and beside that steps go down.
      var DX=CX+FACE_X, DH=3.4, DW=6.0;
      for(var dj=-1;dj<=1;dj+=2){
        concrete.push({x:DX+0.35,y:PY+1.2+DH/2,z:CZ+dj*(DW/2+0.95),sx:0.7,sy:DH+0.2,sz:1.9});  // jambs (fill the facade portal to its edge)
        steel.push({x:DX+0.12,y:PY+1.2+DH/2,z:CZ+dj*(DW/2-0.04),sx:0.12,sy:DH,sz:0.08});       // guide rails
        dark.push({x:DX+4.68,y:PY+0.85,z:CZ+dj*2.6,sx:0.16,sy:0.45,sz:0.3});                    // bumpers on the dock face
        solid(DX,CZ+dj*DW/2,DX+0.7,CZ+dj*(DW/2+1.9),PY,PY+1.2+DH);
      }
      concrete.push({x:DX+0.35,y:PY+1.2+DH+0.35,z:CZ,sx:0.7,sy:0.5,sz:DW+3.8});              // lintel
      var top=PY+1.2+DH;
      steel.push({x:DX+0.05,y:top-0.18,z:CZ,sx:0.06,sy:0.44,sz:DW});                         // the last of the leaf, under its box
      concrete.push({x:DX+0.1,y:top-0.15,z:CZ,sx:0.03,sy:0.05,sz:DW-0.1});                   // a slat joint
      dark.push({x:DX+0.06,y:top-0.42,z:CZ,sx:0.1,sy:0.1,sz:DW});                            // bottom bar
      // through the wall: the landing, its edge and rail, six steps down to the concourse
      concrete.push({x:DX-0.9,y:PY+0.6,z:CZ-1.5,sx:2.2,sy:1.2,sz:3.0});
      plat(DX-2.0,CZ-3.0,DX+0.2,CZ,PY+1.2); solid(DX-2.0,CZ-3.0,DX+0.2,CZ,PY,PY+1.14);
      gold.push({x:DX-1.96,y:PY+1.205,z:CZ-1.5,sx:0.1,sy:0.02,sz:3.0});
      for(var st2=0;st2<6;st2++){ var sh2=1.2-st2*0.2; concrete.push({x:DX+0.05-st2*0.3,y:PY+sh2/2,z:CZ+1.5,sx:0.3,sy:sh2,sz:3.0}); }
      if(SOLID&&CBZ.stairs)CBZ.stairs.flight({
        bottom:{x:DX-1.8,y:PY,z:CZ+1.5},top:{x:DX+0.05,y:PY+1.2,z:CZ+1.5},
        width:3.0,overlap:0.3,kind:"stair",owner:"arena-dock"});
      for(var rl=0;rl<2;rl++)steel.push({x:DX-1.0,y:PY+1.72+rl*0.5,z:CZ-0.05,sx:2.0,sy:0.05,sz:0.05});
      for(var rp=0;rp<3;rp++)steel.push({x:DX-1.95+rp*0.95,y:PY+1.71,z:CZ-0.05,sx:0.05,sy:1.02,sz:0.05});
      solid(DX-2.0,CZ-0.1,DX,CZ,PY+1.2,PY+2.25);
      glowW.push({x:DX-0.9,y:top+0.05,z:CZ,sx:0.24,sy:0.08,sz:3.0});
      dark.push({x:DX+0.55,y:PY+1.2+DH+0.95,z:CZ,sx:0.7,sy:0.6,sz:DW+0.4});                  // coil box
      steel.push({x:DX+0.9,y:PY+5.0,z:CZ+DW/2+0.9,sx:1.1,sy:0.06,sz:0.06});                  // lamp arm
      glowW.push({x:DX+1.4,y:PY+4.94,z:CZ+DW/2+0.9,sx:0.3,sy:0.08,sz:0.3});
    })();
    yield;
    // ---- 9. queue switchbacks feeding arena_venue.js's ticket booths -------
    // The booths are at CX - MARQ + 2.5 and their rails now run OUTWARD (see
    // arena_venue.js); this adds the cross-runs that turn two straight rails
    // into a queue, on the gate side where the people arriving actually are.
    for(var qs=0;qs<3;qs++){
      var qx2=CX-MARQ-4.4-qs*4.8;
      steel.push({x:qx2,y:PY+0.55,z:CZ-3.1,sx:0.09,sy:1.1,sz:0.09});
      steel.push({x:qx2,y:PY+0.55,z:CZ+3.1,sx:0.09,sy:1.1,sz:0.09});
      gold.push({x:qx2,y:PY+1.0,z:CZ-4.65,sx:0.07,sy:0.07,sz:3.1});
      gold.push({x:qx2,y:PY+1.0,z:CZ+4.65,sx:0.07,sy:0.07,sz:3.1});
    }
    yield;
    // ---- 10. the people who work the front door ---------------------------
    if(CBZ.cityStaffVenue&&CBZ.cityStaffPost){
      var posts=[];
      if(gate&&gate.boothAt){
        posts.push({id:"ironjaw:gate",job:"security guard",archetype:"security",
          x:gate.boothAt.x,z:gate.boothAt.z,face:gate.boothAt.face,
          opts:{wealth:0.3,aggr:0.2,floorY:PY}});
      }
      // AT the booths arena_venue.js already drew, not near them: the booth
      // bodies are at mx + 2.5 (its own marquee solve), so the clerk stands on
      // the plaza side of the window.
      for(var tb2=-1;tb2<=1;tb2+=2){
        posts.push({id:"ironjaw:tickets:"+(tb2>0?"n":"s"),job:"ticket seller",
          archetype:"worker",x:CX-MARQ+2.5,z:CZ+tb2*13.5,
          face:-Math.PI/2,pose:"table",           // facing the queue, out at -x
          opts:{wealth:0.32,aggr:0.05,floorY:PY}});
      }
      posts.push({id:"ironjaw:merch",job:"street vendor",archetype:"merchant",
        x:merch.x,z:merch.z,face:merch.face,pose:"table",
        opts:{wealth:0.4,aggr:0.05,floorY:PY}});
      posts.push({id:"ironjaw:food",job:"street vendor",archetype:"merchant",
        x:food.x,z:food.z,face:food.face,pose:"table",
        opts:{wealth:0.36,aggr:0.05,floorY:PY}});
      for(var lq=0;lq<lots.length;lq++){
        // at the lot MOUTH — the inboard kerb, where the ring road feeds it —
        // rather than standing in the middle of somebody's stall.
        var lql=lots[lq], lqf=(lql.zIn>CZ)?1:-1;
        posts.push({id:"ironjaw:park:"+(lqf>0?"n":"s"),job:"security guard",
          archetype:"worker",x:lql.x0+lql.w+2.4,z:lql.zIn-lqf*2.2,
          face:lqf>0?Math.PI:0,opts:{wealth:0.24,aggr:0.06,floorY:PY}});
      }
      CBZ.cityStaffVenue("ironjaw",{stations:posts.length,
        note:"gate booth, 2 ticket windows, merch + food stalls, car park"});
      for(var pi2=0;pi2<posts.length;pi2++){
        posts[pi2].venue="ironjaw";
        try{ CBZ.cityStaffPost(posts[pi2]); }catch(e){}
      }
    }
  })();

  // Snapshot the authored transforms before the pools are flushed. Only items
  // tagged by the three surface blocks above participate; arrival/site props
  // have a separate ownership problem and cannot hide a disconnected ring part
  // by touching it accidentally. The bowl's declared floor is the physical
  // anchor all three surfaces stand on; read its dimensions from the building
  // owner so a future resize cannot leave this audit checking the old room.
  var realityFloorX=(venue&&venue.metrics&&venue.metrics.floorX)||52;
  var realityFloorZ=(venue&&venue.metrics&&venue.metrics.floorZ)||70;
  fightRealityData={
    pools:realityPools,
    extras:fightRealityExtras,
    surfaces:[{
      minX:CX-realityFloorX/2,maxX:CX+realityFloorX/2,
      minZ:CZ-realityFloorZ/2,maxZ:CZ+realityFloorZ/2,top:PY
    }]
  };

  yield;
  // ---- flush the shared instanced pools -----------------------------------
  instBoxes(concrete,mat(0x9aa0aa));
  yield;
  instBoxes(gold,mat(0xd8a020));
  yield;
  instBoxes(white,mat(0xeeeeee));
  yield;
  instBoxes(redP,mat(0xaa2233));
  yield;
  instBoxes(blueP,mat(0x2244aa));
  yield;
  instBoxes(dark,mat(0x22262c));
  yield;
  instBoxes(rail,mat(0x992222));
  yield;
  instBoxes(steel,mat(0x2a2f38));
  yield;
  instBoxes(sandBits,mat(0xbba46a));
  yield;
  instBoxes(cream,mat(0xe6dfcc));
  yield;
  instBoxes(wood,mat(0x7a5432));
  yield;
  instBoxes(soil,mat(0x3b2c20));
  yield;
  instBoxes(leaf,mat(0x2c5226),new THREE.IcosahedronGeometry(0.5,1));
  yield;
  instBoxes(skipY,mat(0xd49a1c));
  yield;
  instBoxes(card,mat(0xb08a5a));
  yield;
  instBoxes(glowW,mat(0xfff2d0,{emissive:0xfff2d0,ei:0.6}));
  yield;
  instBoxes(glassD,mat(0x2c3a44,{emissive:0x9fc4d8,ei:0.25}));
  yield;
  // No face of one box in the plane of another's, whichever of the two files laid them (facade_openings.js apartMeshes).
  // Not the 38,000 boxes of the seats: arena_venue.js keeps those clear of their rails itself.
  if(CBZ.facadeOpenings){
    if(venue&&venue.root)venue.root.traverse(function(o){if(o.isInstancedMesh&&/^arena-(?!seat|glass)/.test(o.name))instMade.push(o);});
    let t0=performance.now();
    yield* CBZ.facadeOpenings.apartMeshesSteps(root,{only:instMade,tired:function(again){if(again)t0=performance.now();return performance.now()-t0>3;}});
  }
  instMade=null;
  if(typeof CBZ.markCollidersDirty==="function")CBZ.markCollidersDirty();

  // ---- live spectators in REAL seats --------------------------------------
  // Standard city actors fixed to seat anchors the bowl actually produced, so a
  // geometry change can never leave a fan sitting in mid air. The instanced
  // proxy crowd (arena_venue.js) fills every seat these don't. The population
  // is now RE-DEFINED whenever the house flips between "card on" and "dark" —
  // see setAudience() below — so an empty arena really is empty.
  arenaRootRef=root;
  seatSlotsRef=(venue&&venue.seatSlots)||[];
  setAudience(0, true);

  // ---- the live seats join the SHARED seat kit -----------------------------
  // Only the live slots (tens, not the twenty thousand): CBZ.propSeats is a
  // linear registry and stuffing a whole bowl into it would tax every
  // propSeatNpc/propSeatsIn query in the game for no gain. These few DECLARE
  // their geometry, so they can only push propUseAudit().noGeom's ratio down,
  // and `requireEntry` means an anchor nothing can walk to is refused outright
  // rather than added to propUseAudit().blocked.
  if(CBZ.propRegisterSeat){
    for(var qi=0;qi<seatSlotsRef.length;qi++){
      var qa=seatSlotsRef[qi];
      try{
        CBZ.propRegisterSeat(qa.x,qa.y-(qa.floorBelow||0),qa.z,qa.yaw,"seat",null,
          {cushion:qa.cushionH!=null?qa.cushionH:0.45,floorBelow:0,requireEntry:true});
      }catch(e){}
    }
  }
  } // end buildArenaBody

  // On phone, Ironjaw Arena sits ~1.15 km from downtown spawn and allocates
  // ~12.6 MB of InstancedMesh bowl geometry + 42 parked cars. Keep the island,
  // causeway, map regions, and road record at boot, and build the bowl lazily
  // when the player comes within 520 m (mirroring island_speedway.js).
  if(CBZ.deviceClass==="phone"){
    instBoxes(concrete,mat(0x9aa0aa)); concrete.length=0;
    instBoxes(dark,mat(0x22262c)); dark.length=0;
    pendingArenaBuild=buildArenaBody();
  } else {
    runAll(buildArenaBody());
  }

  // (the ring's fighters, referee, judges and corner men are real people:
  //  games/boxing.js casts them through core/packages.js ctx.npc)

  // ---- map regions ---------------------------------------------------------
  // games/boxing.js mounts on the ring through CBZ.arenaRing, and looks for
  // this region's name to know the arena was built in this world: keep it.
  if(typeof CBZ.registerCityRegion==="function"){
    CBZ.registerCityRegion(city,{name:"Ironjaw Arena",subtitle:"Fight Complex",biome:"arena",
      kind:"circle",cx:CX,cz:CZ,r:R,pad:6});
    CBZ.registerCityRegion(city,{name:"Ironjaw Causeway",subtitle:"Arena Approach",biome:"arena",
      kind:"rect",minX:RAMP_X0,maxX:CW_X1,minZ:CZ-10,maxZ:CZ+10,cx:CW_CX,cz:CZ,pad:4});
  }

  // ---- the approach becomes a ROAD ----------------------------------------
  // ONE record, and it buys everything a record buys in this codebase: ambient
  // traffic through roadPick, a DERIVED T-junction with the Mercy Causeway
  // (roadrules.js pairs a vertical and a horizontal record that overlap — the
  // highway spans x 458..482 and this starts at its centreline, so the
  // junction, its kerb returns and its stop bars are drawn for free by
  // props.js), a posted limit, and the utility/lamp walk that only ever
  // followed roads. It is legal by construction under the roads-connect-places
  // law: its far end sits inside the venue's OWN region, which is the
  // destination rule, and both causeway regions are CONNECTORS by name.
  if(CFG.ARENA_SITE&&city.roads){
    // ONE lane each way with a WIDE median, and both numbers are load-bearing
    // rather than taste: CBZ.roadLanes puts lane 0 at medianHalf + laneW/2, so
    // a 3.6 m median holds the gate's control island (half-width 2.5) clear of
    // the innermost lane centre at 3.5 — an ordinary 1.2 m median would have
    // traffic driving through the booth. Two lanes each way would not fit the
    // 16 m deck at that median, and a venue approach does not need them.
    city.roads.push({x:(ROAD_X0+ROAD_X1)/2,z:CZ,vertical:false,len:ROAD_X1-ROAD_X0,
      district:"causeway",w:12,lanesPerDir:1,laneW:3.4,median:true,medianW:3.6,
      venueSite:"ironjaw"});
  }
  return null;
},40);

// ------------------------------------------------- the shared site census
// One function pushed into CBZ.venueSite, which is what CBZ.venueSiteAudit()
// reads — so a third venue never costs an edit to the audit (same shape as
// CBZ.heliFleet). Everything here is a LIVE read off cityCars /
// cityStaffPosts / city.noSpawn / city.roads: a counter kept by a build loop
// would keep passing after the build stopped running.
if(CBZ.venueSite&&CBZ.venueSite.census){
  CBZ.venueSite.census("ironjaw",function(){
    var i,parked=0,staff=0,posts=0,keepouts=0,roads=0;
    var cars=CBZ.cityCars||[], LB=(siteInfo&&siteInfo.lots)||[];
    for(i=0;i<cars.length;i++){
      var cr=cars[i]; if(!cr||!cr.pos||cr.dead)continue;
      for(var k=0;k<LB.length;k++)if(cr.pos.x>LB[k].x0&&cr.pos.x<LB[k].x1&&cr.pos.z>LB[k].z0&&cr.pos.z<LB[k].z1){parked++;break;}
    }
    var sp=CBZ.cityStaffPosts?CBZ.cityStaffPosts():[];
    for(i=0;i<sp.length;i++){
      if(!sp[i]||sp[i].venue!=="ironjaw")continue;
      posts++; if(sp[i].ped&&!sp[i].ped.dead)staff++;
    }
    var A=CBZ.city&&CBZ.city.arena;
    var ns=(A&&A.noSpawn)||[];
    for(i=0;i<ns.length;i++)if(ns[i]&&/^ironjaw-/.test(ns[i].label||""))keepouts++;
    var rd=(A&&A.roads)||[];
    for(i=0;i<rd.length;i++)if(rd[i]&&rd[i].venueSite==="ironjaw")roads++;
    return {parked:parked,bays:siteInfo?siteInfo.bays:0,staff:staff,posts:posts,
      keepouts:keepouts,roadRecords:roads,gates:siteInfo?siteInfo.gates:0,
      fencePanels:siteInfo?siteInfo.fencePanels:0,
      // THE PERIMETER'S WORST STANDOFF FROM THE BUILDING, in metres, measured
      // over the real polyline at build time. It shipped at 2.30 against a 26 m
      // wall and nothing could see it; it is a NUMBER now and it may only ever
      // go UP. Below FIRE_STANDOFF (4.6) the site is standing in the fire lane.
      faceClear:siteInfo?siteInfo.faceClear:0,
      fenceVerts:siteInfo?siteInfo.fenceVerts:0,
      // The pit/cage/ring panels that carry a real yaw, and the metres of
      // solid air they used to add as bounding boxes. Slack is a RATCHET and
      // may only go down. (The perimeter fence is a STAIRCASE — every segment
      // axis-aligned — so it contributes nothing here and never did.)
      orientedPanels:yawOriented, aabbSlackSaved:+yawSlack.toFixed(1),
      onSiteBays:siteInfo?siteInfo.onSiteBays:0,
      overflowWhy:siteInfo?(siteInfo.overflowWhy||null):null,
      overflowBays:siteInfo?siteInfo.overflowBays:0,
      // `parked` is every car standing in the two car parks now (the shared
      // filler caps a lot and fills it only while the eye is near)
      fill:(siteInfo&&siteInfo.bays)?+(parked/siteInfo.bays).toFixed(2):0};
  });
}

// ============================================================ BET SLIP
// The pit writes its ticket on THE one slip (city/betslip.js); this venue only
// knows the two sides, their odds and when it is over. (The ring's book is the
// bookmaker's, games/boxing.js, on the same slip.)
// cfg={title, aLabel,bLabel, aOdds,bOdds, onPlace(side,stake,odds), onDone()}
// side="a"|"b". onDone: the slip left your hands, bet or no bet.
function openBetOverlay(cfg){
  if(!CBZ.betSlip)return false;
  var done=function(){ if(cfg.onDone){ var f=cfg.onDone; cfg.onDone=null; f(); } };
  return CBZ.betSlip.open({
    key:"ironjaw", title:cfg.title, sub:"Ironjaw Arena, pit rail",
    min:25, max:2500, step:25, stake:50,
    picks:[{id:"a",label:cfg.aLabel,odds:cfg.aOdds},
           {id:"b",label:cfg.bLabel,odds:cfg.bOdds}],
    onPlace:function(p,stake,odds){ cfg.onPlace(p.id,stake,odds); done(); },
    skip:{label:"Skip bet",fn:done},
    onClose:done
  });
}
function settleTicket(t,won){ return CBZ.betSlip?CBZ.betSlip.settle(t,won):0; }

// ============================================================ THE FIGHTERS
var NAMES=["Rico \"Hammer\" Vega","Sonny Malone","Dee \"Cobra\" Kane","Marek Stone",
  "Otis Braddock","\"Iron\" Ada Cole","Felix Marrow","Juno Blackwood","Big Tam Docherty",
  "Ray \"Cyclone\" Ito","Vusi Dlamini","Karla \"Nitro\" Reyes"];
var PUNCHES=["jab","cross","hook","upper"];

// ================================================================ FIGHTER CAREER
// PURSES ARE LOGIC, NOT NUMBERS. There is no purse table and no cap. A purse
// is what the gate + broadcast would pay for THIS matchup: computed from YOUR
// drawing power (fame), your OPPONENT's fame and record, the stakes (title
// fights x3) and the discipline's economics (boxing pays far beyond MMA at
// the top — real life). Fame is earned the real way: beat a man and you
// absorb a cut of HIS fame — beat nobodies and stay a nobody, beat a star
// and become one; a loss slashes your drawing power. Club fights pay ~$500;
// a legend-vs-legend boxing title fight pays nine figures because the
// formula says so, and nothing stops it climbing past that.
function careerState(){
  var w=(g&&g.cityWorld)||g;
  if(!w.fighterCareer)w.fighterCareer={fame:0,wins:0,losses:0,kos:0,streak:0,beltMMA:false,beltBox:false,defenses:0};
  return w.fighterCareer;
}
function commitCareer(){ if(typeof CBZ.cityWorldCommit==="function"){try{CBZ.cityWorldCommit();}catch(e){}} }
function rankLabel(f){
  return f<200?"club fighter":f<2000?"prospect":f<20000?"contender":
         f<200000?"headliner":f<5000000?"superstar":"living legend";
}
// The belt is slot zero. Moving a fighter moves one id, keeping opponents,
// records and rematches stable across saves and arena rebuilds.
const STABLE = [
  // wins, losses, draws, stoppages, style, skill, following
  [31,1,1,23,"Counter",.94,850000], [26,2,0,20,"Pressure",.90,385000],
  [23,2,1,14,"Outside",.86,185000], [21,4,0,17,"Puncher",.82,82000],
  [18,3,2,10,"Pressure",.76,42000], [16,3,0,9,"Counter",.73,21000],
  [14,4,1,11,"Puncher",.68,11000], [12,4,0,7,"Outside",.63,5900],
  [9,3,1,6,"Pressure",.58,3100], [7,2,0,3,"Counter",.53,1500],
  [5,3,0,2,"Outside",.45,720], [3,2,0,2,"Puncher",.38,320]
];
function league(){
  const c=careerState();
  if(!c.boxing){
    const order=STABLE.map((_,i)=>i);
    order.splice(c.beltBox?0:order.length,0,-1);
    c.boxing={order, serial:0, cards:0, history:[], defenses:c.beltBox?c.defenses||0:0,
      you:{wins:0,losses:0,draws:0,kos:0,earnings:0,streak:0},
      fighters:STABLE.map(([wins,losses,draws,kos])=>({wins,losses,draws,kos}))};
  }
  return c.boxing;
}
function standing(L,rank){
  const id=L.order[rank], serial=L.serial;
  if(id===-1)return {...L.you,id,rank,serial,name:"You"};
  const f=STABLE[id];
  return {...L.fighters[id],id,rank,serial,name:NAMES[id],style:f[4],skill:f[5],fame:f[6],box:true};
}
function ladder(){ const l=league(); return l.order.map((_,r)=>standing(l,r)); }
function match(step){
  const L=league(), rank=L.order.indexOf(-1);
  if(rank===0){
    // A defeated challenger has to wait behind the next contender.
    return standing(L,1);
  }
  if(rank===1)return standing(L,0);
  return standing(L,Math.max(1,rank-(step?3:rank>4?2:1)));
}
function contract(opp){
  const L=league(), rank=L.order.indexOf(-1), title=rank<=1;
  if(!opp || opp.serial!==L.serial || L.order[opp.rank]!==opp.id ||
     (opp.id!==match(false).id && opp.id!==match(true).id))return null;
  const c=careerState(), rounds=title?5:opp.rank<=3?4:3;
  const following=title?Math.max(opp.fame,STABLE[0][6]):opp.fame;
  const gate=Math.round((620+Math.min(c.fame,30000000)*1.65+following*.72)*(title?3:1));
  const guarantee=Math.round(gate*(rank===0?.76:title?.6:.52));
  return {opp,rank,title,rounds,purse:gate,guarantee,serial:L.serial};
}
function recordBox(offer,result,method,round,war){
  const L=league(), c=careerState();
  const deal=offer&&contract(offer.opp);
  if(!deal||offer.serial!==deal.serial||!["win","loss","draw"].includes(result))return null;
  const me=L.you, rival=L.fighters[deal.opp.id], ko=method==="TKO"||method==="KO";
  let paid=deal.guarantee;
  if(result==="win"){
    paid=deal.purse;
    if(war)paid+=Math.round(paid*.12);
    me.wins++; me.streak++; rival.losses++; c.wins++;
    if(ko){me.kos++; c.kos++;}
    c.fame+=(60+deal.opp.fame*.28)*(ko?1.3:1)*(deal.title?1.35:1)*Math.max(.02,1-c.fame/AUDIENCE);
    if(deal.rank===0){
      L.defenses++;
      L.order.splice(4,0,L.order.splice(1,1)[0]);
    }else{
      L.order.splice(deal.opp.rank,0,L.order.splice(deal.rank,1)[0]);
      if(deal.title)L.defenses=0;
    }
    CBZ.city?.addRespect?.(deal.title?12:6);
  }else if(result==="loss"){
    if(method==="DQ"||method==="RTD")paid=0;
    me.losses++; me.streak=0; rival.wins++; c.losses++;
    if(ko)rival.kos++;
    c.fame*=.88;
    if(deal.rank===0){ L.order.splice(0,2,deal.opp.id,-1); L.defenses=0; }
    else if(deal.rank>1&&deal.rank+1<L.order.length)L.order.splice(deal.rank+1,0,L.order.splice(deal.rank,1)[0]);
  }else{
    me.draws++; rival.draws++; paid+=Math.round((deal.purse-paid)*.5);
  }
  c.beltBox=L.order[0]===-1;
  const receipt={id:deal.opp.id,method,round,result,paid,rank:L.order.indexOf(-1),title:deal.title};
  L.serial++; me.earnings+=paid; L.history.unshift(receipt); if(L.history.length>12)L.history.pop();
  if(paid)CBZ.city?.addCash?.(paid);
  if(result!=="draw"&&g.cityWorld?.records?.fights) CBZ.cityEvent?.("fight-result",{fight:"boxing",win:result==="win",profit:paid},{silent:true});
  commitCareer();
  return receipt;
}
// Real undercards use the same fighters. Reserve both of the promoter's
// possible bookings so that a card cannot silently change a standing offer.
function undercard(){
  const L=league(), a=match(false).id, b=match(true).id;
  const entries=ladder().filter(f=>f.rank&&f.id>=0&&f.id!==a&&f.id!==b);
  const i=(L.cards*5+3)%(entries.length-1);
  return L.cards%2?[entries[i+1],entries[i]]:[entries[i],entries[i+1]];
}
function scoreCard(pair,winner,method){
  const L=league(), [a,b]=pair;
  if(!a||!b||a.id===b.id||a.serial!==L.serial||L.order[a.rank]!==a.id||L.order[b.rank]!==b.id)return;
  const red=L.fighters[a.id], blue=L.fighters[b.id];
  if(winner==="draw"){red.draws++;blue.draws++;}
  else{
    const w=winner==="red"?a:b, l=winner==="red"?b:a;
    L.fighters[w.id].wins++; L.fighters[l.id].losses++;
    if(method==="KO"||method==="TKO")L.fighters[w.id].kos++;
    if(w.rank>l.rank&&w.rank===l.rank+1){ L.order[l.rank]=w.id; L.order[w.rank]=l.id; }
  }
  L.cards++;
  CBZ.cityWorldMarkDirty?.();
}

function makeOpponent(box){
  var c=careerState();
  // the matchmaker books around YOUR level — sometimes a tune-up, sometimes a
  // step-up (bigger name, bigger purse, harder night).
  var f=c.fame*(0.35+Math.random()*1.35)+40+Math.random()*160;
  var wins=Math.max(1,Math.round(3+Math.log(1+f)*2.1+Math.random()*5));
  var losses=Math.round(Math.random()*5);
  return {name:NAMES[(Math.random()*NAMES.length)|0],fame:f,wins:wins,losses:losses,
          skill:0.35+Math.min(0.55,Math.log(1+f)/26),box:!!box};
}
function isTitle(c,box){ return box?(c.beltBox||c.streak>=5):(c.beltMMA||c.streak>=5); }
function purseFor(c,opp,box){
  var draw=c.fame+opp.fame*0.7;                 // combined drawing power
  var p=500+draw*(box?2.6:0.9);                 // boxing economics >> MMA at the top
  if(isTitle(c,box))p*=3;                       // title stakes
  return Math.round(p);
}
// the NEXT booked opponent per discipline (so the prompt shows the actual card)
var nextOpp={mma:null,box:null};
function bookedOpp(box){ var k=box?"box":"mma"; if(!nextOpp[k])nextOpp[k]=makeOpponent(box); return nextOpp[k]; }
// The one law that keeps nine figures MEANING something: the paying fight
// audience is finite (real earth: ~$300M was the ceiling of PPV economics —
// Mayweather couldn't have earned $5B because the buyers don't exist). Fame
// growth saturates asymptotically as you approach "everyone who pays for
// fights already knows you". NOT a cap — purses keep inching up forever, but
// the days of doubling every win end once you're a household name.
var AUDIENCE=30000000;
function recordWin(opp,box,ko,war,purse){
  var c=careerState(), title=isTitle(c,box), oldRank=rankLabel(c.fame);
  c.wins++; c.streak++; if(ko)c.kos++;
  var room=Math.max(0.02,1-c.fame/AUDIENCE);      // market saturation, never quite zero
  c.fame+=(30+opp.fame*0.28)*(ko?1.3:1)*(title?1.35:1)*room;
  if(title){
    if(box){ if(c.beltBox){c.defenses++;} else {c.beltBox=true;c.defenses=0;note("NEW "+(box?"BOXING":"MMA")+" CHAMPION OF IRONJAW!",6,{urgent:true});} }
    else { if(c.beltMMA){c.defenses++;} else {c.beltMMA=true;c.defenses=0;note("New MMA champion at Ironjaw",6,{urgent:true});} }
  }
  if(CBZ.city&&CBZ.city.addCash)CBZ.city.addCash(purse);
  if(CBZ.city&&CBZ.city.addRespect)CBZ.city.addRespect(title?12:6);
  // Fight of the Night: not a fixed bonus — it fires when the bout was a WAR
  // and scales with the size of the event (a cut of the purse).
  if(war&&Math.random()<0.55){
    var bonus=Math.max(1500,Math.round(purse*0.45));
    if(CBZ.city&&CBZ.city.addCash)CBZ.city.addCash(bonus);
    note("FIGHT OF THE NIGHT, bonus "+money(bonus),5,{urgent:true});
  }
  var newRank=rankLabel(c.fame);
  if(newRank!==oldRank)note("Your name is growing, the papers call you a "+newRank.toUpperCase()+".",5,{urgent:true});
  nextOpp[box?"box":"mma"]=null;
  commitCareer();
}
function recordLoss(box){
  var c=careerState();
  c.losses++; c.streak=0; c.fame*=0.68;         // the market stops believing
  if(box&&c.beltBox){c.beltBox=false;note("You LOST THE BOXING TITLE.",5,{urgent:true});}
  if(!box&&c.beltMMA){c.beltMMA=false;note("You LOST THE MMA TITLE.",5,{urgent:true});}
  nextOpp[box?"box":"mma"]=null;
  commitCareer();
}

/* EVERY BLOW HERE IS CBZ.verbs (systems/verbs_strike.js): a fighter is an
   actor the verbs can read ({char, group, pos, hp}); his punches are real
   strikes that land where the fist lands, his cover is his forearms, his
   KO is a fall in his own rig. */
function VB(){ return (CBZ.verbs&&CBZ.verbs.strike)?CBZ.verbs:null; }

/* THE RING IS BOXED BY games/boxing.js. This file builds the ring and keeps
   what the whole house shares: the fighter's career (one record, one fame,
   two belts, with the cage), the big screen and whether the house is in.
   The boxing card reads the ring's own numbers from here so nothing is typed
   twice, and says when YOUR bout is on (event) so the bowl fills for it. */
var RING=CBZ.arenaRing={
  x:RX, z:RZ, y:RY, deck:PY, half:RING_HALF, fight:RING_FIGHT, apron:RING_APRON,
  names:NAMES,
  event:null, card:null, undercard:false,                                   // "box" while your boxing bout is on
  board:function(a,b,c){ board(a,b,c); },
  houseIn:function(){ return !!EVENT.active; },
  career:{
    state:function(){ return careerState(); },
    rank:function(){ return rankLabel(careerState().fame); },
    ladder, booked:match, contract, settle:recordBox, undercard, scoreCard,
    title:function(){ return league().order.indexOf(-1)<=1; },
    purse:function(opp){ return contract(opp||match())?.purse||0; },
    win:function(opp,ko,war){ return recordBox(contract(opp),"win",ko?"KO":"UD",0,war); },
    loss:function(){ return recordBox(contract(match()),"loss","UD",0,false); }
  }
};

// ============================================================ PLAYER v CAGE
var pfight=null;
/* THE MAN ON THE CARD stands in his corner from before you see the cage, and goes on standing there until you sign. After a bout he gets
   up and goes out by the tunnel, and the next one on the card comes in by it. He is a man of the town like any other (city/occupy.js):
   the same face every time he is booked, and a gun is a gun to him. */
var CORNER=[CGX+CAGE_FIGHT*0.7,CGZ], man=null, leaving=[], manT=0;
function tunnelX(far){ var M=venue&&venue.metrics, fx=M&&M.faceX||76.7; return far?CX-fx-3:CX-(26+fx)/2; }
function wayIn(){ return [[CX-24,CZ+0.5],[CX-14,CGZ+0.5],[CGX-9.4,CGZ+0.5],[CGX-5.2,CGZ+0.4],CORNER]; }
function wayOut(){ return [[CGX-5.2,CGZ-0.5],[CGX-9.4,CGZ-0.5],[CX-14,CGZ-0.5],[CX-24,CZ-0.5],[tunnelX(true),CZ-0.5]]; }
function cageFloor(x,z){
  var x0=CGX-CAGE_MAT_R-2.4, x1=CGX-CAGE_MAT_R+0.4;
  if(Math.abs(z-CGZ)<1.6&&x>x0&&x<x1)return PY+(CGY-PY)*(x-x0)/(x1-x0);      // the ramp at the door
  return Math.hypot(x-CGX,z-CGZ)<CAGE_MAT_R?CGY:PY;
}
// his own feet along his way; true: he is there
function stride(p,way,v,dt){
  var q=way[0], mv=0;
  if(q){
    var dx=q[0]-p.pos.x, dz=q[1]-p.pos.z, d=Math.hypot(dx,dz), st=Math.min(d,v*dt), G=p.group;
    if(d>0.01){ p.pos.x+=dx/d*st; p.pos.z+=dz/d*st; G.rotation.y+=wrapA(Math.atan2(dx,dz)-G.rotation.y)*Math.min(1,7*dt); mv=v; }
    if(d-st<0.12)way.shift();
  }
  p.pos.y=cageFloor(p.pos.x,p.pos.z);
  anim(p.char,mv,dt); if(CBZ.bodyTeleported)CBZ.bodyTeleported(p);
  return !way.length;
}
function mine(p,on){ p._boardOwn=on; if(on&&CBZ.cityFloorPed)CBZ.cityFloorPed(p,null); }
function onPost(p){
  var yaw=-Math.PI/2;
  p.pos.set(CORNER[0],CGY,CORNER[1]); p.group.rotation.y=yaw; p.staffPost={x:CORNER[0],z:CORNER[1],face:yaw};
  if(CBZ.cityFloorPed)CBZ.cityFloorPed(p,CGY);
  if(CBZ.bodyTeleported)CBZ.bodyTeleported(p);
  mine(p,false);
}
function gone(p){ return p.dead||p.collected||!p.group||!p.group.parent; }
// shorts, bare feet, and a man bare to the waist
function stripped(p){
  var sk=p.skin!=null?p.skin:0xba8b6f, top=CBZ.nameIsHers&&CBZ.nameIsHers(p.name)?0x20242c:sk;
  var c={cut:"tank",shorts:1,sheer:1,torso:top,collar:top,legs:0x14161b,arms:sk,forearms:sk,shoes:sk,gloves:0x1b1d22};
  if(CBZ.cityRecolorRig&&p.char)CBZ.cityRecolorRig(p.char,c,{id:"trade",colors:c,leg:"loose",footwear:"barefoot"});
  p._castFit=null; p._iOnly=true;
}
function nameRng(name){ var h=2166136261, i; for(i=0;i<name.length;i++)h=Math.imul(h^name.charCodeAt(i),16777619);
  return function(){ h=Math.imul(h^(h>>>15),0x2c1b3c6d); h=Math.imul(h^(h>>>12),0x297a2d39); h^=h>>>15; return (h>>>0)/4294967296; }; }
/* Where he can be without having come from nowhere: in his corner if nobody sees it and nobody else is in there, else down the tunnel.
   `now`: you have signed and there is nobody yet, so he comes in from its far end whoever looks. */
function bringMan(card,now){
  if(!CBZ.cityPostBeat)return null;
  var spots=[[CORNER[0],CORNER[1],CGY],[tunnelX(false),CZ+0.5,PY],[tunnelX(true),CZ+0.5,PY]], at=null, i;
  for(i=pfight||leaving.length?1:0;i<3&&!at;i++)if(!CBZ.unseen||CBZ.unseen({x:spots[i][0],z:spots[i][1],y:spots[i][2],r:0.6,h:2}))at=spots[i];
  if(!at){ if(!now)return null; at=spots[2]; }
  var p=(now?CBZ.cityPostBeat.now:CBZ.cityPostBeat)("cage:"+card.name,at[0],at[1],{name:card.name,gender:CBZ.nameIsHers&&CBZ.nameIsHers(card.name)?"f":"m",
    age:21+card.wins%16,job:"boxer",armed:false,pin:true,floorY:at[2],face:Math.PI/2,allowVisibleSpawn:true,rng:card.rng||(card.rng=nameRng(card.name)),src:"cage",after:stripped});
  if(!p)return null;
  var m={p:p,card:card,way:[]};
  if(at===spots[0])onPost(p);
  else { mine(p,true); p.pos.set(at[0],at[2],at[1]); m.way=wayIn(); stride(p,m.way,0,0); }
  return m;
}
function sendOff(m){ mine(m.p,true); m.p.meleeHit=null; m.p._iBout=false; m.p.hp=m.p.maxHp; m.way=wayOut(); if(m.p.pos.x<CGX-CAGE_MAT_R)m.way.splice(0,m.p.pos.x<CX-23?4:3); m.t=0; leaving.push(m); }
function tickMen(dt,dist){
  for(var i=leaving.length-1;i>=0;i--){
    var m=leaving[i], p=m.p;
    if(gone(p)){ leaving.splice(i,1); continue; }
    if((m.t-=dt)<=0){ m.t=0.5; if(CBZ.unseen?CBZ.unseen(p.group):true){ CBZ.cityUnpostNpc(p); leaving.splice(i,1); continue; } }
    if(p.char.fall&&p.char.fall.on||p.ko>0)anim(p.char,0,dt); else stride(p,m.way,1.6,dt);      // (he gets up first)
  }
  var f=pfight;
  if(f&&gone(f.m.p)){ nextOpp.mma=null; f.m=null; endCageFight(); }                             // somebody shot him: there is no bout
  if(man&&gone(man.p)){ man=null; nextOpp.mma=null; }
  if(man&&!man.way.length&&Math.hypot(man.p.pos.x-CORNER[0],man.p.pos.z-CORNER[1])>2){           // frightened off: he is not on tonight's card
    man.p.staffPost=null; (function(p){ if(CBZ.unseen)CBZ.unseen(p.group,function(){ if(!p.dead)CBZ.cityUnpostNpc(p); }); })(man.p); man=null; nextOpp.mma=null;
  }
  if(man&&(dist>190||man.card!==nextOpp.mma)){ sendOff(man); man=null; }
  if(man){ if(man.way.length&&stride(man.p,man.way,2.6,dt))onPost(man.p); return; }
  if(dist>150||f&&!(f.over>0)||(manT-=dt)>0)return;
  manT=0.3; man=bringMan(bookedOpp(false));
}
function startCageFight(){
  if(pfight){ note("You're already in a bout.",2); return; }
  if(CBZ.player&&CBZ.player.dead){ return; }
  var c=careerState(), card=bookedOpp(false), m=arenaRoot?man&&man.card===card?man:bringMan(card,true):null;
  if(!m){ note("The card is closed tonight.",3); return; }
  man=null;
  var p=m.p, purse=purseFor(c,card,false);
  mine(p,true); p._iBout=true; p.staffPost=null;
  // You go in by the door on your own feet (at the boxing ring too, games/boxing.js): he waits in his corner, or runs in if he is not there yet.
  pfight={m:m,opp:p.char,card:card,purse:purse,t:0,on:false,
    oppHp:100*(0.75+card.skill*0.8),oppHpMax:100*(0.75+card.skill*0.8),
    myHp:60,ocd:1.4,over:0,won:false,name:card.name};
  // HE IS A BODY YOUR FISTS CAN FIND. The only damage he takes is a blow of
  // yours that lands (city/combat.js swings through CBZ.verbs and hands a
  // landed one to meleeHit); nothing is dealt on a timer.
  pfight.oppA=p; p.hp=p.maxHp; p.meleeHit=cageLanded;
  board("MMA"+(isTitle(c,false)?" TITLE BOUT":" BOUT"),
        "YOU  vs  "+card.name,"purse "+money(purse));
  note("MMA"+(isTitle(c,false)?" TITLE":"")+" bout vs "+card.name+" ("+card.wins+"-"+card.losses+
    "), purse "+money(purse)+".",6,{urgent:true});
}
function endCageFight(){
  var f=pfight; if(!f)return;
  pfight=null;
  if(f.m){
    if(VB())VB().guard(f.m.p,false);
    if(nextOpp.mma===f.card&&!man){ man=f.m; mine(man.p,true); man.p.meleeHit=null; man.p._iBout=false; if(!man.way.length)man.way=[CORNER]; }      // nobody fought: back to his corner
    else sendOff(f.m);
  }
  board("IRONJAW ARENA","FIGHT NIGHT","BOXING / MMA / BEAST PIT");
}
function clampCage(p){
  var dx=p.x-CGX,dz=p.z-CGZ,d=Math.hypot(dx,dz);
  if(d>CAGE_FIGHT){p.x=CGX+dx/d*CAGE_FIGHT;p.z=CGZ+dz/d*CAGE_FIGHT;}
  p.y=CGY;
}
CBZ.arenaFightSite={x:CX,z:CZ,name:"Ironjaw Arena"};  // shop counters point here (shops.js fightCard)
// the cage as a probe drives it
CBZ.arenaFightProbe={
  root:function(r){ if(r)arenaRoot=r; return arenaRoot; },
  startCage:function(){ startCageFight(); return pfight; },
  endCage:function(){ endCageFight(); },
  tickCage:function(dt,pp){ tickCage(dt,pp||CBZ.player.pos); return pfight; }
};
// one of YOUR blows landed on him (res from CBZ.verbs, dmg already scaled by
// where it landed): that is the only way his health goes down
var _koDir={x:0,z:1};
function cageLanded(res,dmg){
  var f=pfight; if(!f||f.over>0){ res.reaction="none"; return; }
  f.on=true;
  f.oppHp-=dmg; f.oppA.hp=Math.max(1,f.oppA.maxHp*f.oppHp/f.oppHpMax);
  if(f.oppHp<=0){ res.reaction="none"; _koDir.x=res.dir.x; _koDir.z=res.dir.z; f.koDir=_koDir; }
}
function tickCage(dt,pp){
  var f=pfight; if(!f)return;
  var opp=f.opp, og=opp.group;
  if(f.over>0){
    f.over-=dt; anim(opp,0,dt);
    if(f.over<=0)endCageFight();
    return;
  }
  var d=Math.hypot(pp.x-og.position.x,pp.z-og.position.z), dc=Math.hypot(pp.x-CGX,pp.z-CGZ);
  if(!f.on){
    if(dc>24){ endCageFight(); return; }              // you never went in: nobody won and nobody lost
    var way=f.m.way, there=way.length?stride(f.oppA,way,4.6,dt):true;
    if(!there&&Math.hypot(og.position.x-CGX,og.position.z-CGZ)>CAGE_FIGHT)return;
    if(dc>CAGE_POST_R-0.3||pp.y<CGY-0.4){
      if(there){ if(VB())VB().guard(f.oppA,true); face(opp,pp.x,pp.z); og.position.y=CGY; anim(opp,0,dt); if(CBZ.bodyTeleported)CBZ.bodyTeleported(f.oppA); }
      return;
    }
    way.length=0; f.on=true; if(VB())VB().guard(f.oppA,true);
  }
  if(dc>22){ note("You fled the cage. No purse for runners.",4); recordLoss(false); endCageFight(); return; }
  f.t+=dt;
  if(CBZ.bodyTeleported)CBZ.bodyTeleported(f.oppA);
  var sk=(f.card&&f.card.skill)||0.45;
  var Vb=VB(), oa=f.oppA;
  var pa=(CBZ.city&&CBZ.city.playerActor)||(Vb&&Vb.playerActor&&Vb.playerActor());
  var mv=0.3;
  // Drive the MMA cage opponent with the shared melee.js Fighter (real spacing,
  // feints, counters, kicks, guard reads) instead of raw position lerps.
  if(Vb&&pa&&CBZ.melee&&CBZ.melee.fighter){
    if(!f.F){
      var oh=6+sk*10;
      f.F=CBZ.melee.fighter(oa,{
        skill:Math.min(1,0.35+sk*0.65), aggression:0.72,
        onLand:function(res){
          if(!pfight||pfight.over>0){ res.reaction="none"; return; }
          var took=res.blocked?oh*0.3:oh*res.dmgMul;
          if(typeof CBZ.cityHurtPlayer==="function"){try{CBZ.cityHurtPlayer(took,og.position.x,og.position.z,"beaten in the cage",false,oa,false,{melee:true});}catch(e){}}
          f.myHp-=took;
        },
      });
    }
    var st=f.F.tick(dt,pa,{});
    if(st&&st.goal){
      var gx=st.goal.x-og.position.x, gz=st.goal.z-og.position.z, gd=Math.hypot(gx,gz);
      if(gd>0.12){
        var sp=(st.speed||2.1)*dt;
        og.position.x+=gx/gd*Math.min(sp,gd);
        og.position.z+=gz/gd*Math.min(sp,gd);
        mv=st.speed||1.8;
      }
    }
    clampCage(og.position);
    if(!(Vb.strikeOf&&Vb.strikeOf(oa)))face(opp,pp.x,pp.z);
  }else{
    if(d>1.5){
      var s=(1.8+sk*1.1)*dt;
      og.position.x+=(pp.x-og.position.x)/d*s;
      og.position.z+=(pp.z-og.position.z)/d*s;
      mv=1.6;
    }
    clampCage(og.position);
    if(!(Vb&&Vb.strikeOf(oa)))face(opp,pp.x,pp.z);
    if(Vb&&Math.random()<dt*(0.3+sk*0.6))Vb.block(oa,0.5);
    f.ocd-=dt;
    if(Vb&&d<2.0&&f.ocd<=0){
      f.ocd=Math.max(0.55,1.35-sk*0.9)+Math.random()*0.7;
      var oh2=6+sk*10;
      var hit=function(res){
        if(!pfight||pfight.over>0){ res.reaction="none"; return; }
        var took=res.blocked?oh2*0.3:oh2*res.dmgMul;
        if(typeof CBZ.cityHurtPlayer==="function"){try{CBZ.cityHurtPlayer(took,og.position.x,og.position.z,"beaten in the cage",false,oa,false,{melee:true});}catch(e){}}
        f.myHp-=took;
      };
      if(pa){
        if(Math.random()<0.25)Vb.kick(oa,pa,{kind:Math.random()<0.5?"roundKick":"lowKick",onLand:hit});
        else Vb.strike(oa,pa,{kind:PUNCHES[(Math.random()*PUNCHES.length)|0],onLand:hit});
      }
    }
  }
  anim(opp,mv,dt);
  if(f.oppHp<=0){
    if(Vb)Vb.knockdown(oa,{dir:f.koDir||null,ko:true,dur:5,power:0.8});
    f.oppA.meleeHit=null;
    var war=f.t>30&&f.myHp<=24;                              // a genuine WAR, not a walkover
    board("WINNER BY KO","YOU","purse "+money(f.purse));
    note("You KO "+f.name+"! Purse +"+money(f.purse)+".",5,{urgent:true});
    recordWin(f.card,false,true,war,f.purse);
    f.won=true; f.over=4;
  }else if(f.myHp<=0||(CBZ.player&&CBZ.player.dead)){
    board("WINNER BY KO",f.name,"no purse tonight");
    note(f.name+" leaves you folded. No purse tonight, and your stock just dropped.",5,{urgent:true});
    recordLoss(false);
    f.over=3;
  }
}

// ================================================================ BEAST PIT
var pitBout=null, pitBet=null;
function speciesPool(){
  var reg=CBZ.WILDLIFE_SPECIES||{}, out=[], k;
  var prefs=["lion","brown_bear","tiger","wolf","boar","hyena","black_bear","panther",
    "bull","gorilla","cougar","croc","crocodile","jaguar","leopard","bison","elk","moose","warthog"];
  for(var i=0;i<prefs.length;i++){k=prefs[i];if(reg[k]&&typeof reg[k].build==="function")out.push(k);}
  if(out.length<2){for(k in reg){if(reg[k]&&typeof reg[k].build==="function"&&out.indexOf(k)<0)out.push(k);}}
  return out;
}
function prettySpecies(id){ return String(id||"beast").replace(/_/g," "); }
/* THE BEASTS WAIT IN THE HOLDING PENS (shut, roofed sheds against the pit's wall) from when you come onto the floor. On the word the gates
   swing and they walk out; the one that wins walks back in, and the one that lost lies on the sand until nobody sees it. */
function polar(a,r){ return [PX+Math.cos(a)*r,PZ+Math.sin(a)*r]; }
function pitR(b){ return Math.hypot(b.pos.x-PX,b.pos.z-PZ); }
function spawnBeast(id,pen){
  var sp=(CBZ.WILDLIFE_SPECIES||{})[id], grp=null; if(!sp)return null;
  try{grp=sp.build({THREE:THREE,mat:mat,rng:Math.random});}catch(e){}
  if(!grp)return null;
  var k=sp.scale||1, at=polar(pen.a,11.7), h=pen.a+Math.PI;
  grp.scale.setScalar(k); grp.position.set(at[0],PY,at[1]); grp.rotation.y=-h; grp.userData.dynamic=true; grp.visible=false;
  arenaRoot.add(grp);
  return {group:grp,pos:grp.position,hp:140,maxHp:140,dead:false,species:sp,id:id,kind:"animal",heading:h,faceH:h,state:"idle",stateT:0,
    spd:sp.spd||1.4,home:{x:at[0],z:at[1]},_sizeMul:1,_sizeEff:k,_baseScale:k,pen:pen};
}
function fillPen(pen){
  var pool=speciesPool(), other=PENS[0]===pen?PENS[1]:PENS[0], n=pool.length, i, id;
  if(!n)return null;
  for(i=(Math.random()*n)|0, id=pool[i]; n>1&&other.beast&&other.beast.id===id;)id=pool[i=(i+1)%n];
  return pen.beast=spawnBeast(id,pen);
}
function emptyPen(pen){ var b=pen.beast; pen.beast=null; if(b&&b.group.parent)b.group.parent.remove(b.group); }
function swing(G,open,dt){
  if(!G)return;
  var k=Math.max(0,Math.min(1,G.k+(open?dt:-dt)/0.8)); if(k===G.k)return;
  G.k=k; G.g.rotation.y=G.shut+G.d*k*k*(3-2*k);
}
function shutPen(pen){ return !(pen.gate&&pen.gate.k>0)&&!(pen.door&&pen.door.k>0); }
// does the next leg of his way go through the line at `at` (a gate, the door at the back)
function before(pen,x,z,by){ return Math.abs(wrapA(Math.atan2(z-PZ,x-PX)-pen.a))<by; }
function through(w,at){ var q=w.way[0], r=pitR(w.b), p=w.b.pos; return !!q&&(r<at)!==(Math.hypot(q[0]-PX,q[1]-PZ)<at)&&before(w.pen,q[0],q[1],0.15)&&(r<7||before(w.pen,p.x,p.z,0.3)); }
var penT=0;
function tickPens(dt,dist){
  var P=pitBout, i, n, pen, w, r;
  for(i=0;i<2;i++){
    pen=PENS[i]; var gate=false, door=false;
    if(P)for(n=0;n<P.walk.length;n++){
      w=P.walk[n]; if(w.pen!==pen)continue;
      r=before(pen,w.b.pos.x,w.b.pos.z,0.2)?pitR(w.b):0;
      gate=gate||through(w,PEN_IN)||r>7.6&&r<10.9;            // (it is going through, or stands in it)
      door=door||pen.back&&(through(w,PEN_OUT)||r>13&&r<16);
    }
    swing(pen.gate,gate,dt); swing(pen.door,door,dt);
  }
  if(P){ if(P.kind==="pet"&&dist>PIT_SIM)endPit(); return; }          // (you have gone: yours comes after you)
  if((penT-=dt)>0)return;
  penT=0.6;
  if(dist>130){ emptyPen(PENS[0]); emptyPen(PENS[1]); }
  else if(dist<80)for(i=0;i<2;i++)if(!PENS[i].beast){ fillPen(PENS[i]); break; }      // (one at a time)
}
function gait(b,dt){
  if(b.pet)return;                                        // (city/wildlife.js moves his legs)
  var sp=b.species; if(sp&&sp.animate&&sp.animate(b,dt))return;
  if(CBZ.wildlifeRig){ try{CBZ.wildlifeRig.animateGait(b,dt);}catch(e){} }
}
// an animal along its way: it goes where its nose points. True: it is there
function pace(w,dt){
  var b=w.b, q=w.way[0]; if(!q)return true;
  if(through(w,PEN_IN)&&w.pen.gate&&w.pen.gate.k<0.75||through(w,PEN_OUT)&&w.pen.door&&w.pen.door.k<0.75)return false;
  var dx=q[0]-b.pos.x, dz=q[1]-b.pos.z, d=Math.hypot(dx,dz), e=wrapA(Math.atan2(dz,dx)-b.heading), t=2.8*dt, v=w.v*Math.max(0.12,Math.cos(e))*dt;
  b.heading+=Math.max(-t,Math.min(t,e)); b.faceH=b.heading;
  b.pos.x+=Math.cos(b.heading)*Math.min(v,d); b.pos.z+=Math.sin(b.heading)*Math.min(v,d); b.pos.y=pitR(b)<PIT_SAND_R?PITY:PY;
  CBZ.faceAnimalHeading(b,b.heading);
  if(d<0.6)w.way.shift();
  return !w.way.length;
}
/* Your own animal goes round to the back of the first pen and through it. While it is down there it is the pit's (`_jawHeld`, city/wildlife.js:
   somebody else has the body); what it loses there is not its life. */
var THEPIT={name:"pit"};
function findPet(){
  var ws=CBZ.cityWildlife, i, a;
  if(ws)for(i=0;i<ws.length;i++){ a=ws[i]; if(a&&a.tamed&&!a.dead&&a.group&&!a.ridden&&!a._seizedBy&&!a._jawHeld&&!(a.species&&a.species.aquatic)&&!a.snake&&pitR(a)<60)return a; }
  return null;
}
function petWay(a){
  var b=Math.atan2(a.pos.z-PZ,a.pos.x-PX), way=[], t;
  if(Math.abs(b)<0.72)way.push(polar(b,Math.max(16.5,pitR(a))));
  else { var sg=b>0?1:-1; for(t=Math.abs(b);t>0.72;t-=0.35)way.push(polar(sg*t,10.7)); way.push(polar(sg*0.72,10.7),polar(sg*0.62,16.5)); if(sg<0)way.push(polar(0,18)); }
  way.push(polar(PENS[0].a,18.8),polar(PENS[0].a,11.7),polar(PENS[0].a,5.4),polar(0.95,5));
  return way;
}
function clampPitXZ(p){
  var dx=p.x-PX,dz=p.z-PZ,d=Math.hypot(dx,dz);
  if(d>PIT_FIGHT){p.x=PX+dx/d*PIT_FIGHT;p.z=PZ+dz/d*PIT_FIGHT;}
  p.y=PITY;
}
function outOfPen(pen,v){ var b=pen.beast, sg=pen===PENS[0]?1:-1; pen.beast=null; b.group.visible=true; return {b:b,pen:pen,v:v,way:[polar(pen.a,5.4),polar(sg*0.95,5)]}; }
function startWildPit(){
  if(pitBout){ note("A pit bout is already running, watch the rail.",3); return; }
  if(!arenaRoot){ return; }
  if(speciesPool().length<2||!(PENS[0].beast||fillPen(PENS[0]))||!(PENS[1].beast||fillPen(PENS[1]))){ note("No beasts in the holding pens tonight.",3); return; }
  var wa=outOfPen(PENS[0],2.8), wb=outOfPen(PENS[1],2.8), A=wa.b, B=wb.b;
  var P0=pitBout={a:A,b:B,kind:"wild",walk:[wa,wb],coming:true,done:false,over:0,held:0};
  board("THE BEAST PIT",prettySpecies(A.id).toUpperCase()+"  vs  "+prettySpecies(B.id).toUpperCase(),
        "both @1.88");
  note("PIT BOUT: "+prettySpecies(A.id)+" vs "+prettySpecies(B.id)+"!",4,{urgent:true});
  // THE BEASTS ARE HELD AT THEIR GATES WHILE THE SLIP IS IN YOUR HANDS. The
  // slip is a paper you hold now, not a card that stops the world: let loose
  // at once, the bout was often over (and the book shut) before you had marked
  // it, and a ticket handed in after the finish paid on the NEXT pair.
  var opened=openBetOverlay({
    title:"Beast Pit, place your money",
    aLabel:prettySpecies(A.id), bLabel:prettySpecies(B.id),
    aOdds:1.88, bOdds:1.88,
    onPlace:function(side,stake,odds){
      if(pitBout!==P0||P0.done){             // too late: the money goes back
        if(CBZ.city&&CBZ.city.addCash)CBZ.city.addCash(stake);
        note("Too late, that one is over. Your "+money(stake)+" is back.",3); return;
      }
      pitBet={side:side,stake:stake,odds:odds};
      note("Pit bet down: "+money(stake)+" on the "+
        prettySpecies(side==="a"?A.id:B.id)+".",3);
    },
    onDone:function(){ if(pitBout===P0)P0.held=0; }
  });
  if(opened)P0.held=40;                      // the handlers wait this long, no longer
}
function startPetPit(){
  if(pitBout){ note("A pit bout is already running.",3); return; }
  var pet=findPet();
  if(!pet){ note("You have no tamed beast following you.",3); return; }
  if(!(PENS[1].beast||fillPen(PENS[1]))){ note("No wild challenger available.",3); return; }
  emptyPen(PENS[0]);                          // (shut, and the way in for yours)
  // what the blows are counted on: the bout never permanently harms your pet
  var h=pet.faceH==null?pet.heading||0:pet.faceH, sp=pet.species||{};
  var wrap={group:pet.group,pos:pet.group.position,hp:140,maxHp:140,dead:false,species:sp,id:sp.id||"beast",isPet:true,pet:pet,heading:h,faceH:h,_baseScale:pet._baseScale,_sizeMul:pet._sizeMul,_sizeEff:pet._sizeEff};
  pet._jawHeld=THEPIT;
  var wild=PENS[1].beast;
  pitBout={a:wrap,b:wild,kind:"pet",walk:[{b:wrap,pen:PENS[0],v:Math.max(3.4,(sp.spd||1.6)*1.8),way:petWay(pet)}],coming:true,done:false,over:0,held:0};
  board("THE BEAST PIT","YOUR "+prettySpecies(wrap.id).toUpperCase()+"  vs  "+prettySpecies(wild.id).toUpperCase(),
        "purse "+money(600));
  note("Your "+prettySpecies(wrap.id)+" steps into the pit! Purse "+money(600)+".",4,{urgent:true});
}
function finishPit(w,l){
  var P=pitBout; if(!P||P.done)return;
  P.done=true; P.over=3;
  if(CBZ.creatureEndAttack){ CBZ.creatureEndAttack(w); CBZ.creatureEndAttack(l); }
  l.hp=0; l.dead=!l.isPet;
  w._prey=l._prey=null; w.state="idle";
  // The one that lost dies the way every animal in the game now dies — through the
  // shared death physics (quad ragdoll or rigid tumble), never a pose snap.
  if(!l.isPet&&CBZ.wildlifeDeathPhysics)CBZ.wildlifeDeathPhysics(l,{x:l.pos.x-w.pos.x,y:0.1,z:l.pos.z-w.pos.z},5.4,null);
  board("PIT WINNER",(w.isPet?"YOUR ":"")+prettySpecies(w.id).toUpperCase(),"IRONJAW ARENA");
  note((w.isPet?"YOUR ":"")+prettySpecies(w.id).toUpperCase()+" WINS THE PIT!",4,{urgent:true});
  if(P.kind==="pet"){
    if(w.isPet){
      if(CBZ.city&&CBZ.city.addCash)CBZ.city.addCash(600);
      if(CBZ.city&&CBZ.city.addRespect)CBZ.city.addRespect(4);
      note("Pit purse +"+money(600)+".",4,{urgent:true});
    }else{
      note("Your beast lost. It'll recover.",4);
    }
  }
  if(pitBet){
    var winSide=(w===P.a)?"a":"b";
    var pwon=pitBet.side===winSide, ppay=settleTicket(pitBet,pwon);
    if(pwon)note("Pit bet cashed: +"+money(ppay),4,{urgent:true});
    else note("Pit bet lost, "+money(pitBet.stake)+" gone.",4);
    pitBet=null;
  }
}
// off the sand: the winner into its pen, yours out at the back of the other, and the dead one stays
function offSand(P){
  P.home=true; P.walk=[];
  [P.a,P.b].forEach(function(b,i){
    var pen=PENS[i];
    if(b.isPet)P.walk.push({b:b,pen:pen,v:3,way:[polar(pen.a,5),polar(pen.a,11.7),polar(pen.a,18)]});
    else if(!b.dead)P.walk.push({b:b,pen:pen,v:2.4,way:[polar(pen.a,5),polar(pen.a,11.9)]});
    else if(CBZ.unseen){ var J=CBZ.unseen(b.group,function(){ b.group.parent&&b.group.parent.remove(b.group); }); if(!J.done)lain.push(b); CBZ.unseenThin(lain,3,function(q){return q.group.parent&&q.group;},function(q){q.group.parent&&q.group.parent.remove(q.group);},5); }
    else arenaRoot.remove(b.group);
  });
}
var lain=[];
function endPit(){
  var P=pitBout; if(!P)return;
  [P.a,P.b].forEach(function(b){
    if(b.isPet){ b.pet._jawHeld=null; b.pet._atkAnim=-1; }
    else if(!b.dead){ var at=polar(b.pen.a,11.7); b.hp=b.maxHp; b.pos.set(at[0],PY,at[1]); b.heading=b.faceH=b.pen.a+Math.PI; CBZ.faceAnimalHeading(b,b.heading); b.pen.beast=b; b.group.visible=false; if(Math.random()<0.5)emptyPen(b.pen); }      // (behind a shut gate)
  });
  pitBout=null; pitBet=null;
  if(!pfight&&!RING.event)board("IRONJAW ARENA","FIGHT NIGHT","BOXING / MMA / BEAST PIT");
}
function bite(at){ return function(dmg){ at.hp-=dmg; if(CBZ.creatureFlinch)CBZ.creatureFlinch(at); }; }
function eye(b,o,dt){ var e=wrapA(Math.atan2(o.pos.z-b.pos.z,o.pos.x-b.pos.x)-b.heading); b.heading+=Math.max(-1.6*dt,Math.min(1.6*dt,e)); b.faceH=b.heading; CBZ.faceAnimalHeading(b,b.heading); }
function tickPit(dt){
  var P=pitBout; if(!P)return;
  var A=P.a,B=P.b, i, all=true;
  if(!P.home&&P.over>0){ if((P.over-=dt)<=0)offSand(P); }
  else if(P.coming||P.home){
    for(i=0;i<P.walk.length;i++)if(!pace(P.walk[i],dt))all=false;
    // the wild one is let out when yours is in the pen
    if(P.kind==="pet"&&P.coming&&P.walk.length<2){ all=false; if(pitR(A)<13&&P.walk[0].way.length<4)P.walk.push(outOfPen(PENS[1],2.8)); }
    if(all&&P.home&&shutPen(PENS[0])&&shutPen(PENS[1])){ endPit(); return; }
    if(all&&P.coming){ P.coming=false; A._prey=B; B._prey=A; A.state=B.state="charge"; }
  }else if(P.held>0){ P.held-=dt; eye(A,B,dt); eye(B,A,dt); }                // on the sand, each before its gate, until your slip is in (or torn up)
  else if(!P.done){
    if(typeof CBZ.creatureFight==="function"){
      // (even money: they bite alike)
      try{
        CBZ.creatureFight(A,B,dt,{reach:2.4,speed:2.6,dmg:13,seize:false,onHit:bite(B)});
        CBZ.creatureFight(B,A,dt,{reach:2.4,speed:2.6,dmg:13,seize:false,onHit:bite(A)});
      }catch(e){}
    }
    clampPitXZ(A.pos); clampPitXZ(B.pos);
    A.faceH=A.heading; B.faceH=B.heading;
    if(A.hp<=0||A.dead)finishPit(B,A);
    else if(B.hp<=0||B.dead)finishPit(A,B);
  }
  if(A.isPet){ var pet=A.pet; pet.heading=pet.faceH=A.heading; pet._atkAnim=A._atkAnim; pet._atkStyle=A._atkStyle; pet.state="wander"; A._jawL=pet._jawL; A._jawGripL=pet._jawGripL; }
  gait(A,dt); gait(B,dt);
}

// ============================================================ ON-MAP PROMPTS
// Every radius here is derived from the GEOMETRY LAW block, so moving or
// resizing a fight surface moves its prompt with it — automatically.
// (one stable token per zone: the card compares targets by identity, and a
//  fresh object every frame was a new target every frame)
var CAGE_TOK={x:CGX,z:CGZ}, PIT_TOK={x:PX,z:PZ};
// WIRED ON THE FIRST TICK, NOT AT PARSE. This file loads before
// city/interactions.js (index.html), so the `CBZ.interactions` test that used
// to guard this block at parse time was always false: the cage and the pit
// (and the ring's old Bet / Fight) never had a prompt at all, on any key.
var promptsWired=false;
function wirePrompts(){
if(promptsWired||!CFG.ARENA_FIGHTS||!CBZ.interactions||typeof CBZ.interactions.registerZone!=="function")return;
promptsWired=true;
{
  CBZ.interactions.registerZone({
    id:"arena_cage", kind:"arena_cage", prio:4, thumb:"last", look:false,
    find:function(px,pz){ return Math.hypot(px-CGX,pz-CGZ)<CAGE_ZONE?CAGE_TOK:null; },
    options:[{
      id:"arena_cage_fight", slot:"i",
      canShow:function(){ return !pfight; },
      label:function(){
        var c=careerState(),o=bookedOpp(false);
        return "Fight "+money(purseFor(c,o,false));
      },
      onSelect:startCageFight
    }]
  });
  CBZ.interactions.registerZone({
    id:"arena_pit", kind:"arena_pit", prio:4, thumb:"last", look:false,
    find:function(px,pz){ return Math.hypot(px-PX,pz-PZ)<PIT_ZONE?PIT_TOK:null; },
    options:[
      {
        id:"arena_pit_wild", slot:"j",
        canShow:function(){ return !pitBout; },
        label:function(){ return "Stage"; },
        onSelect:startWildPit
      },
      {
        id:"arena_pit_pet", slot:"i",
        canShow:function(){ return !!findPet(); },   // no tamed beast with you: nothing to enter
        label:function(){ return "Enter $600"; },
        onSelect:startPetPit
      }
    ]
  });
  if(typeof CBZ.interactions.describe==="function"){
    CBZ.interactions.describe("arena_cage",function(){
      var c=careerState();
      return {label:"Ironjaw Cage"+(c.beltMMA?" · MMA CHAMP":""),
        note:c.wins+c.losses>0?("You: "+c.wins+"-"+c.losses+" ("+c.kos+" KO) · "+rankLabel(c.fame)):"Open card, step in"};
    });
    CBZ.interactions.describe("arena_pit",function(){return{label:"Beast Pit",note:"Where animals settle it"};});
  }
}
}

// ============================================ A SEATED BODY CAN GET UP AND RUN
// OWNER: "right now NPCs can't stand up and run away. Yes, with a gun pointed
// some should [put] hands up, but some should stand up and run away."
//
// A seated body is HELD by npclife's syncAttached, which re-asserts the seat
// transform every frame — so nothing can nudge, shove or scare one out of a
// chair. Detaching is the only exit, and CBZ.cityUnseat is the shared call that
// does it. The BRANCH (freeze vs. bolt) is not a coin flip and is not decided
// here: peds.js's CBZ.cityScare owns it, reading sizeup.js's fight-or-fold
// maths, whether the person is armed, how close the threat is and how many
// people have ALREADY run — panic is contagious, which is what makes a bowl
// read as a crowd instead of N independent dice.
//
// Costs nothing when nothing is happening: one gate on the shared threat flag.
var panicT=0;
function tickPanic(dt,pp){
  if(!CFG.ARENA_CROWD_PANIC||!CBZ.cityScare)return;
  panicT-=dt; if(panicT>0)return;
  panicT=0.22;
  var P=CBZ.player;
  if(!P||P.dead)return;
  var armed=!!(CBZ.cityHasGun&&CBZ.cityHasGun());
  var threat=armed||(CBZ.game&&(CBZ.game.wanted|0)>=2);
  if(!threat)return;
  var peds=CBZ.cityPeds; if(!peds)return;
  var act=CBZ.city&&CBZ.city.playerActor;
  for(var i=0;i<peds.length;i++){
    var p=peds[i];
    if(!p||p.dead||p._venueRole!=="arena-spectator")continue;
    var dx=p.pos.x-pp.x, dz=p.pos.z-pp.z;
    if(dx*dx+dz*dz>34*34)continue;               // the ripple has a radius
    CBZ.cityScare(p,act||P,{seat:true});
  }
}

// ============================================================ CBZ.arenaAudit()
// THE RATCHET (BLOCK LAW #5). `misposed` and `shrugRoles` are pinned at 0 and
// may only ever stay there:
//   misposed   — a seated spectator whose body disagrees with the cushion its
//                seat DECLARED. Measured two ways, because one alone lies: the
//                seat must carry a seatRef at all (an undeclared anchor is the
//                legacy squat by definition), AND the rig's hip must sit within
//                a tolerance of where character.js's own closed form puts it.
//                That is what "knees at the chest" reads as, numerically.
//   shrugRoles — a spectator whose DISPLAYED title is an activity ("Fight Fan",
//                "Spectator") or a shrug, rather than a trade / org / condition.
//   spawnsInView — a spectator rig that became visible inside the camera's
//                padded screen area. Never let the player watch a body appear.
CBZ.arenaFightSupportAudit=function(force){
  if(!force&&fightSupportCache)return fightSupportCache;
  var reality=CBZ.reality;
  if(!fightRealityData||!reality||typeof reality.boxFromTransform!=="function"||
     typeof reality.supportAudit!=="function"){
    return {available:false,reason:"arena fight geometry/support audit unavailable"};
  }
  var boxes=[],pools=fightRealityData.pools||{};
  for(var poolName in pools){
    var items=pools[poolName]||[];
    for(var pi=0;pi<items.length;pi++){
      var it=items[pi],kind=it&&it._arenaRealityKind;
      if(!kind)continue;
      boxes.push(reality.boxFromTransform(it,{
        id:kind+":"+pi,
        kind:kind
      }));
    }
  }
  var extras=fightRealityData.extras||[];
  for(var ei=0;ei<extras.length;ei++){
    var ex=extras[ei];
    boxes.push(reality.boxFromTransform(ex.it,{
      id:ex.kind+":"+ei,
      kind:ex.kind
    }));
  }
  fightSupportCache=reality.supportAudit(boxes,{
    surfaces:fightRealityData.surfaces,
    surfaceEps:0.12,
    surfacePenetration:0.12,
    contactEps:0.08,
    cell:2,
    surfaceCell:4,
    sampleLimit:24,
    componentSampleLimit:32
  });
  fightSupportCache.available=true;
  fightSupportCache.scope="boxing ring, MMA cage and beast pit static geometry";
  return fightSupportCache;
};
function combineSupportAudits(building,fights){
  var list=[],i,k;
  if(building&&building.available)list.push({name:"venue",audit:building});
  if(fights&&fights.available)list.push({name:"fights",audit:fights});
  if(!list.length){
    return {available:false,reason:(building&&building.reason)||
      (fights&&fights.reason)||"arena support audits unavailable"};
  }
  var out={
    available:true,
    scope:"arena building plus fight surfaces",
    total:0,supportedCount:0,unsupportedCount:0,
    components:0,unsupportedComponents:0,directAnchors:0,
    contacts:0,candidatePairs:0,buckets:0,large:0,ms:0,
    unsupportedByKind:{},samples:[],sampleByKind:{},componentSamples:[],
    venue:building,fights:fights
  };
  for(i=0;i<list.length;i++){
    var name=list[i].name,a=list[i].audit;
    out.total+=a.total|0;
    out.supportedCount+=a.supportedCount|0;
    out.unsupportedCount+=a.unsupportedCount|0;
    out.components+=a.components|0;
    out.unsupportedComponents+=a.unsupportedComponents|0;
    out.directAnchors+=a.directAnchors|0;
    out.contacts+=a.contacts|0;
    out.candidatePairs+=a.candidatePairs|0;
    out.buckets+=a.buckets|0;
    out.large+=a.large|0;
    out.ms+=+a.ms||0;
    for(k in a.unsupportedByKind)
      out.unsupportedByKind[k]=(out.unsupportedByKind[k]||0)+a.unsupportedByKind[k];
    var ss=a.samples||[];
    for(var si=0;si<ss.length&&out.samples.length<32;si++){
      var sample={scope:name};
      for(k in ss[si])sample[k]=ss[si][k];
      out.samples.push(sample);
    }
    for(k in a.sampleByKind)if(!out.sampleByKind[k])
      out.sampleByKind[k]=a.sampleByKind[k];
    var cs=a.componentSamples||[];
    for(var ci=0;ci<cs.length&&out.componentSamples.length<40;ci++){
      var component={scope:name};
      for(k in cs[ci])component[k]=cs[ci][k];
      out.componentSamples.push(component);
    }
  }
  out.ms=+out.ms.toFixed(2);
  return out;
}
CBZ.arenaSupportAudit=function(force){
  ensureArenaBuilt();
  var building=(venue&&typeof venue.supportAudit==="function")
    ?venue.supportAudit(!!force)
    :{available:false,reason:"arena venue/support audit unavailable"};
  return combineSupportAudits(building,CBZ.arenaFightSupportAudit(!!force));
};
CBZ.arenaAudit=function(){
  ensureArenaBuilt();
  var M=(venue&&venue.metrics)||{};
  var cs=(venue&&venue.crowdState)?venue.crowdState():{fill:0,shown:0,total:0};
  var reality=CBZ.arenaSupportAudit(false);
  var fightReality=reality.fights||{available:false};
  var peds=CBZ.cityPeds||[];
  var rigs=0,seated=0,misposed=0,shrugs=0,inView=0,attending=0;
  var ACT={"Fight Fan":1,"Race Fan":1,"Spectator":1,"Fan":1,"Audience":1,
           "Attendee":1,"Crowd":1,"Punter":1,"Passenger":1,
           "Psycho":1,"Crook":1,"Old Money":1,"Drifter":1,"Civilian":1};
  for(var i=0;i<peds.length;i++){
    var p=peds[i];
    if(!p||p._venueRole!=="arena-spectator")continue;
    rigs++;
    if(p._attending)attending++;
    var t=CBZ.cityTitle?CBZ.cityTitle(p):"";
    if(!t||ACT[t])shrugs++;
    var ch=p.char;
    if(!ch||!ch.sitting)continue;
    seated++;
    var ref=ch.seatRef;
    // TWO independent reads, because either alone lies. (a) the seat must
    // DECLARE a cushion at all — an undeclared anchor IS the legacy squat, by
    // definition, and that is what put the knees at the chest. (b) the V2 solve
    // must actually be RUNNING: character.js sets ch._seatSunk = 1 on every
    // frame it sinks the model onto the cushion, and clears it when the body
    // stands, so a body posed by the legacy branch can never show it.
    if(!ref||ref.cushion==null||!ch._seatSunk)misposed++;
  }
  inView+=arenaSpawnSeen;
  var live=rigs*16;                       // ~16 draw calls per full rig
  return {
    tiers:M.tiers|0, rowsPerTier:M.rowsPerTier|0, rows:M.rows|0,
    bowlHeight:M.bowlHeight||0, rakeDeg:M.rakeDeg||0, rakeTopDeg:M.rakeTopDeg||0,
    minCValue:M.minCValue||0, targetC:M.targetC||0,
    floor:[M.floorX||0,M.floorZ||0],
    seats:M.seats|0,
    occupied:(cs.shown|0)+rigs,
    occupancyPct:M.seats?+(((cs.shown+rigs)/M.seats)*100).toFixed(1):0,
    eventActive:!!EVENT.active, event:EVENT.kind,
    instanced:cs.shown|0, instancedCap:M.crowdCap|0, rigs:rigs, seated:seated,
    misposed:misposed, shrugRoles:shrugs, attending:attending,
    spawnsInView:inView, spawnsDeferred:arenaSpawnBlocked,
    colliders:M.colliders|0, standColliders:M.standColliders|0,
    // THE BOWL'S INVISIBLE WALL, AS A NUMBER. Every ring in this venue is an
    // arc walked as short rotated chords; `orientedColliders` counts the ones
    // on a corner, and `aabbSlackSaved` is the metres of solid air they added
    // back when each was registered as its own bounding box. Slack is a
    // RATCHET (down only), and orientedColliders reading 0 on a bowl that has
    // corners means somebody re-typed a rotated chord as an AABB.
    orientedColliders:M.orientedColliders|0,
    aabbSlackSaved:+(M.aabbSlackSaved||0),
    platforms:M.platforms|0, aisleRamps:M.aisleRamps|0,
    seatCushion:M.seatCushion||0,
    realityBoxes:reality.available?(reality.total|0):0,
    floatingGeometry:reality.available?(reality.unsupportedCount|0):-1,
    floatingComponents:reality.available?(reality.unsupportedComponents|0):-1,
    floatingKinds:reality.available?reality.unsupportedByKind:{},
    realityMs:reality.available?(reality.ms||0):0,
    fightRealityBoxes:fightReality.available?(fightReality.total|0):0,
    fightFloatingGeometry:fightReality.available?(fightReality.unsupportedCount|0):-1,
    fightFloatingComponents:fightReality.available?(fightReality.unsupportedComponents|0):-1,
    fightFloatingKinds:fightReality.available?fightReality.unsupportedByKind:{},
    drawCallEst:(M.drawCallEst|0)+live
  };
};

// ================================================================ MAIN TICK
CBZ.onUpdate(40,function(dt){
  if(CBZ.game&&CBZ.game.mode!=="city")return;
  if(!dt||dt>0.5)dt=0.05;
  if(!arenaRoot||!CBZ.player||!CBZ.player.pos)return;
  var pp=CBZ.player.pos;
  var dist=Math.hypot(pp.x-CX,pp.z-CZ);
  if(pendingArenaBuild){
    /* THE BOWL STANDS BEFORE THE AIR LETS IT BE SEEN. It was raised in one frame (121 ms) at 520 m, and never for a man at the
       wheel: he drove up to an island with a road on it and nothing else, and the arena came when he got out. Now it is raised
       a few milliseconds a frame from beyond the haze, driving or not; from the air a little sooner. */
    var SG=CBZ.sight?CBZ.sight():null, clear=(SG?(SG.horizonReach||SG.reach):520)+R+60;
    // (once begun it goes on to its end wherever he is: left half raised it held its whole worksheet, 25 MB of lists and
    // numbers, until he came back, and for a man who only passed by that was never)
    if(!pendingArenaBuild.begun&&dist>Math.min(1500,Math.max(700,clear)))return;
    if(CBZ.cardUp){ ensureArenaBuilt(); }
    else {
      pendingArenaBuild.begun=true;
      var t0=performance.now(),q;
      do q=pendingArenaBuild.next(); while(!q.done&&performance.now()-t0<3);
      if(!q.done)return;
      pendingArenaBuild=null;
    }
  }
  if(!promptsWired)wirePrompts();
  // ---- THE HOUSE: full when a card is on, near-empty when it is dark -------
  if(CFG.ARENA_CROWD_EVENT!==false&&venue&&venue.crowdFill){
    var kind=eventNow();
    var on=!!kind;
    EVENT.kind=kind||"dark";
    // Re-cast ONLY on the dark<->live edge. Stepping into the cage during a
    // live card is not a reason to destroy and rebuild 28 bodies — the kind
    // changes, the house does not.
    const fight=kind==="box"&&RING.card;
    const fill=fight ? (fight.title ? 1 : Math.min(.94,.44+.05*(12-fight.rank))) :
      kind==="matinee" ? .36 : on ? FILL_ON : FILL_OFF;
    if(!EVENT.init||on!==EVENT.active||EVENT.fill!==fill){
      // SNAP the very first time (you may have loaded in mid-card and a bowl
      // visibly filling from zero on arrival is its own fourth-wall break);
      // every later change RAMPS, so you watch the house come in.
      var snap=!EVENT.init;
      EVENT.init=true;
      EVENT.active=on; EVENT.kind=kind||"dark"; EVENT.t=0;
      venue.crowdFill(fill,snap);
      EVENT.fill=fill;
      setAudience(on?LIVE_ON:LIVE_OFF,snap);
      if(!fight&&!RING.undercard)board(on?"TONIGHT · FIGHT NIGHT":"IRONJAW ARENA",
            on?"THE HOUSE IS IN":"DARK TONIGHT",
            on?"BOXING / MMA / BEAST PIT":"next card at dusk");
    }
    EVENT.t+=dt;
  }
  // The building's own per-frame work: switch the real light rig + instanced
  // crowd by distance, and repaint the jumbotron when the card changed.
  if(venue&&venue.tick)venue.tick(Math.hypot(pp.x-CX,pp.z-CZ),dt);
  tickPanic(dt,pp);
  if(CFG.ARENA_FIGHTS){ tickMen(dt,dist); tickPens(dt,dist); }
  // player cage bout: only exists after [I] at the cage
  if(pfight)tickCage(dt,pp);
  // pit bout: only exists after [J]/[I] at the pit; frozen if you wander far
  if(pitBout&&Math.hypot(pp.x-PX,pp.z-PZ)<PIT_SIM)tickPit(dt);
});

})();

// ============================================================================
// THE COLISEUM FIGHT CLUB (the downtown "arena" shop lot, where the fight
// card is sold). Its ground floor used to be fitted out as a corner shop:
// rows of empty white gondola shelving with a cold case and a coffee station
// (city/storegoods.js ran the "arena" kind through its store profile). A fight
// club is a boxing gym: a raised ring with ropes and corner pads, bleacher
// benches for the people who come to watch, a line of heavy bags, speed bags
// on the wall, a mirror wall over floor mats, a judges' table. The counter
// the fit-out stood (where the card is sold) stays where it is.
// Drawn lazily like a casino floor: built within ~60 m, freed past ~110 m.
// ============================================================================
(function(){
"use strict";
var CBZ=window.CBZ, THREE=window.THREE;
if(!CBZ||!THREE||typeof CBZ.addLandmass!=="function"||typeof CBZ.onUpdate!=="function")return;
var BUILD_R=CBZ.isMobileDevice?42:60, FREE_R=CBZ.isMobileDevice?66:110;
var CLUBS=[];
function frameOf(lot){
  var b=lot.building, ox=b.ox!=null?b.ox:lot.cx, oz=b.oz!=null?b.oz:lot.cz;
  var dr=b.door||{nx:0,nz:1}, ax=Math.abs(dr.nx||0)>Math.abs(dr.nz||0), sg;
  if(dr.x!=null&&dr.z!=null){var d=ax?(ox-dr.x):(oz-dr.z); sg=Math.abs(d)>0.05?Math.sign(d):-Math.sign(ax?dr.nx:(dr.nz||1));}
  else sg=-Math.sign(ax?dr.nx:(dr.nz||1));
  var inx=ax?sg:0, inz=ax?0:sg, wt=b.wt!=null?b.wt:0.3;
  var tops=b.floorTops, slab=tops&&tops[0]!=null?tops[0]:0.14, next=tops&&tops[1]!=null?tops[1]:slab+3.2;
  return {ox:ox,oz:oz,inx:inx,inz:inz,tx:-inz,tz:inx,ff:slab+0.04,ceil:next-0.212,
    hD:(ax?b.w:b.d)/2-wt, hL:(ax?b.d:b.w)/2-wt};
}
function W(F,dep,lat){ return {x:F.ox+F.inx*dep+F.tx*lat, z:F.oz+F.inz*dep+F.tz*lat}; }
function yawTo(F,dDep,dLat){ return Math.atan2(F.inx*dDep+F.tx*dLat, F.inz*dDep+F.tz*dLat); }
function layout(lot){
  var b=lot.building; if(!b||!b.w||!b.d)return;
  var F=frameOf(lot); if(F.hD<7||F.hL<7)return;
  var clearAt=function(dep,lat){
    if(typeof b.clearFloorPoint!=="function")return true;
    var p=W(F,dep,lat); try{return !!b.clearFloorPoint(p.x-F.ox,p.z-F.oz,0.05);}catch(e){return true;}
  };
  var rectClear=function(d0,d1,l0,l1){
    for(var a=0;a<=3;a++)for(var c=0;c<=3;c++)if(!clearAt(d0+(d1-d0)*a/3,l0+(l1-l0)*c/3))return false;
    return true;
  };
  // the side whose back half is free (the stair core takes a back corner)
  var s=rectClear(F.hD*0.35,F.hD-0.3,-F.hL+0.3,-F.hL+4.5)?-1:1;
  var L={F:F,s:s,lot:lot,group:null};
  var col=function(d0,d1,l0,l1,y1){
    var a=W(F,d0,l0), q=W(F,d1,l1);
    if(CBZ.colliders)CBZ.colliders.push({minX:Math.min(a.x,q.x),maxX:Math.max(a.x,q.x),minZ:Math.min(a.z,q.z),maxZ:Math.max(a.z,q.z),y0:0,y1:F.ff+y1});
  };
  // the ring: centred a little to the free side, clear of the counter at the back
  var RH=0.9, RS=2.75, AP=3.05;
  var rd=Math.min(1.6,F.hD-8.2), rl=s*Math.min(2.4,F.hL-AP-6.2);
  L.ring={dep:rd,lat:rl};
  col(rd-AP,rd+AP,rl-AP,rl+AP,RH-0.05);
  if(CBZ.platforms){var a1=W(F,rd-AP,rl-AP),a2=W(F,rd+AP,rl+AP);
    CBZ.platforms.push({minX:Math.min(a1.x,a2.x),maxX:Math.max(a1.x,a2.x),minZ:Math.min(a1.z,a2.z),maxZ:Math.max(a1.z,a2.z),top:F.ff+RH});
    // THE STEPS UP TO THE APRON ARE STEPS. They were drawn and nothing else:
    // the apron is 0.9 m up (twice a step), so the ring could be stood on
    // and never reached. Three 0.3 m treads at the near corner, each a walk
    // top (build() draws them as a steel ring stair with its rails).
    for(var st=0;st<3;st++){
      var t0=W(F,rd-RS+0.3-0.5,rl+AP+0.9-st*0.3), t1=W(F,rd-RS+0.3+0.5,rl+AP+0.6-st*0.3);
      CBZ.platforms.push({minX:Math.min(t0.x,t1.x),maxX:Math.max(t0.x,t1.x),minZ:Math.min(t0.z,t1.z),maxZ:Math.max(t0.z,t1.z),top:F.ff+0.3*(st+1)});
    }
    if(CBZ.markPlatformsDirty)CBZ.markPlatformsDirty();}
  // bleachers: three rows on the door side of the ring, facing it
  L.bleach={dep:rd-AP-3.0,lat:rl,len:Math.min(9,2*F.hL-6)};
  col(L.bleach.dep-1.2,L.bleach.dep+1.2,rl-L.bleach.len/2,rl+L.bleach.len/2,1.3);
  // heavy bags: a row along the other wall's front half
  L.bags=[]; for(var i=0;i<6;i++){var bd=-F.hD+3.0+i*1.55; if(bd>F.hD*0.2)break; if(rectClear(bd-0.5,bd+0.5,-s*(F.hL-2.3),-s*(F.hL-1.0)))L.bags.push(bd);}
  for(i=0;i<L.bags.length;i++)col(L.bags[i]-0.25,L.bags[i]+0.25,-s*(F.hL-1.4),-s*(F.hL-1.9),1.9);
  // the mats and the mirror wall: the free side's back half
  L.mats={d0:Math.max(rd+AP+1.0,F.hD*0.35),d1:F.hD-0.4,l:s*(F.hL-0.02)};
  // speed bags on the other wall behind the heavy bags
  L.speed=[]; for(i=0;i<3;i++){var sd=(L.bags.length?L.bags[L.bags.length-1]:-F.hD+2)+1.6+i*1.2; if(rectClear(sd-0.4,sd+0.4,-s*(F.hL-0.9),-s*(F.hL-0.1)))L.speed.push(sd);}
  // the judges' table on the ring's open side
  L.judges={dep:rd,lat:rl-s*(AP+1.6)};
  col(rd-1.0,rd+1.0,L.judges.lat-0.35,L.judges.lat+0.35,0.8);
  if(CBZ.propRegisterSeat){
    for(var r=0;r<3;r++)for(var q2=0;q2<6;q2++){
      var p=W(F,L.bleach.dep+0.8-r*0.8,rl-L.bleach.len/2+0.75+q2*(L.bleach.len-1.5)/5);
      try{CBZ.propRegisterSeat(p.x,F.ff+r*0.42,p.z,yawTo(F,1,0),"bench",lot,{cushion:0.45,floorBelow:0});}catch(e){}
    }
  }
  if(CBZ.cityStaffPost){
    var key=Math.round(lot.cx)+"_"+Math.round(lot.cz), tp=W(F,rd+0.6,rl-s*0.4);
    try{CBZ.cityStaffPost({venue:"coliseum",id:"coliseum:"+key+":trainer",job:"boxing trainer",archetype:"worker",
      x:W(F,rd-AP-0.6,rl+s*(AP-0.6)).x,z:W(F,rd-AP-0.6,rl+s*(AP-0.6)).z,face:yawTo(F,1,0),pose:"foldarms"});}catch(e){}
    void tp;
  }
  lot._coliseum=L; CLUBS.push(lot);
}
function build(lot){
  var L=lot._coliseum, KIT=CBZ.storeFixtureKit; if(!L||L.group||!KIT)return;
  var F=L.F, ff=F.ff, s=L.s, k=KIT.create();
  var at=function(dep,lat,dDep,dLat,y){var p=W(F,dep,lat); k.frame(p.x,y==null?ff:y,p.z,yawTo(F,dDep,dLat)); return p;};
  var RH=0.9, RS=2.75, AP=3.05, rd=L.ring.dep, rl=L.ring.lat;
  // ---- the ring: steel stage, padded apron skirt, canvas, posts, ropes ----
  at(rd,rl,1,0);
  k.box(0,RH/2,0,2*AP-0.1,RH-0.04,2*AP-0.1,0x14161a,"solid");                        // skirt
  for(var e=-1;e<=1;e+=2){
    k.box(e*(AP-0.02),RH/2,0,0.04,RH-0.1,2*AP-0.4,0x1d3f6e,"solid");                  // skirt panels
    k.box(0,RH/2,e*(AP-0.02),2*AP-0.4,RH-0.1,0.04,0x8c1f2c,"solid");
  }
  k.box(0,RH-0.02,0,2*AP,0.06,2*AP,0x2a2c30,"metal");                                // deck edge
  k.box(0,RH+0.03,0,2*AP-0.12,0.05,2*AP-0.12,0xd8d4c4,"solid");                     // canvas
  k.box(0,RH+0.056,0,2*RS-0.6,0.004,2*RS-0.6,0xb8b2a0,"solid");                     // the worn middle
  var CORN=[0x8c1f2c,0xe8e4da,0x1d3f6e,0xe8e4da];
  for(var c=0;c<4;c++){
    var cx=(c===0||c===3?-1:1)*RS, cz=(c<2?-1:1)*RS;
    k.cyl(cx,RH+0.75,cz,0.06,0.07,1.5,0x2a2c30,"metal",0,0,0,10);                  // post
    k.box(cx,RH+0.85,cz,0.26,1.25,0.26,CORN[c],"gloss");                              // corner pad
    for(var t=0;t<3;t++)k.cyl(cx,RH+0.42+t*0.42,cz,0.045,0.045,0.16,0xb8bcc2,"metal",0,0,0,8);   // turnbuckles
  }
  for(t=0;t<3;t++){
    var ry=RH+0.42+t*0.42, rc=[0xe8e4da,0x8c1f2c,0xe8e4da][t];
    for(e=-1;e<=1;e+=2){
      k.cyl(0,ry,e*RS,0.022,0.022,2*RS,rc,"gloss",0,0,Math.PI/2,6);                // ropes along x
      k.cyl(e*RS,ry,0,0.022,0.022,2*RS,rc,"gloss",Math.PI/2,0,0,6);                // ropes along z
    }
  }
  for(e=-1;e<=1;e+=2)for(var sp=-1;sp<=1;sp++)k.box(e*RS,RH+0.63,sp*1.4,0.03,0.42,0.02,0xe8e4da,"solid");   // rope spacers
  // steps at the near corner, corner stools and buckets
  // the ring stair at the near corner: two raked steel stringers, three
  // chequer-plate treads on open risers, a kick plate under each nose, a
  // rail either side on its posts (it was three stacked black blocks)
  (function(){
    var z0=-RS+0.3, SW=0.9, sl=Math.atan2(0.9,0.9);
    for(var e2=-1;e2<=1;e2+=2){
      k.box(-AP-0.45,0.45,z0+e2*(SW/2+0.02),1.27,0.2,0.035,0x2a2c30,"metal",0,0,sl);       // stringer
      k.box(-AP-0.88,0.04,z0+e2*(SW/2+0.02),0.12,0.08,0.06,0x2a2c30,"metal");               // its foot
      // the rail: a post at the foot and one at the apron, the rail raked between
      k.cyl(-AP-0.82,0.74,z0+e2*(SW/2+0.06),0.02,0.02,0.88,0x9aa0a6,"metal",0,0,0,8);
      k.cyl(-AP-0.08,1.41,z0+e2*(SW/2+0.06),0.02,0.02,1.02,0x9aa0a6,"metal",0,0,0,8);
      k.cyl(-AP-0.45,1.55,z0+e2*(SW/2+0.06),0.022,0.022,1.05,0xb8bcc2,"metal",0,0,-sl,8);
    }
    for(var t2=0;t2<3;t2++){
      var tx=-AP-0.75+t2*0.3, ty=0.3*(t2+1);
      k.box(tx,ty-0.02,z0,0.3,0.04,SW,0x5a5e64,"metal");                                     // tread
      for(var g2=0;g2<4;g2++)k.box(tx-0.1+g2*0.065,ty+0.002,z0,0.02,0.006,SW-0.08,0x6c7076,"metal");   // its chequer ribs
      k.box(tx-0.14,ty-0.1,z0,0.02,0.16,SW,0x2a2c30,"metal");                                  // kick plate
    }
  })();
  [[-1,-1,0x8c1f2c],[1,1,0x1d3f6e]].forEach(function(q){
    var x=q[0]*(RS-0.45), z=q[1]*(RS-0.45);
    k.cyl(x,RH+0.36,z,0.2,0.2,0.05,q[2],"gloss",0,0,0,14);                          // stool seat
    for(var l=0;l<3;l++){var a=l*2.1; k.cyl(x+Math.cos(a)*0.14,RH+0.18,z+Math.sin(a)*0.14,0.015,0.015,0.36,0x6a6e74,"metal",0,0,0,6);}
    k.cyl(x+q[0]*0.4,RH+0.17,z,0.13,0.11,0.28,0x2a3a6a,"gloss",0,0,0,12);           // bucket
  });
  // ---- the bleachers: aluminium planks on steel frames, three rows up ----
  var B=L.bleach;
  at(B.dep,B.lat,1,0);
  for(var r=0;r<3;r++){
    var bz=0.8-r*0.8, by=0.42+r*0.42;                                                 // the back row is the high one
    k.box(0,by,bz,B.len,0.05,0.3,0xb8bcc2,"metal");                                  // seat plank
    if(r>0)k.box(0,by-0.35,bz+0.22,B.len,0.04,0.24,0xb8bcc2,"metal");               // foot plank
  }
  for(var f=0;f<=Math.round(B.len/2.2);f++){
    var fx=-B.len/2+0.2+f*(B.len-0.4)/Math.round(B.len/2.2);
    k.box(fx,0.65,-0.8,0.06,1.3,0.06,0x3a3e44,"metal");                              // back leg
    k.box(fx,0.2,0.8,0.06,0.4,0.06,0x3a3e44,"metal");                                // front leg
    k.box(fx,0.45,-0.2,0.05,0.05,1.75,0x3a3e44,"metal",0.5,0,0);                    // raked stringer
  }
  for(f=0;f<=Math.round(B.len/2.2);f++)k.box(-B.len/2+0.2+f*(B.len-0.4)/Math.round(B.len/2.2),1.45,-1.0,0.04,0.9,0.04,0x3a3e44,"metal");
  k.box(0,1.9,-1.0,B.len,0.04,0.04,0x3a3e44,"metal");                                // back rail
  // ---- heavy bags on chains from a ceiling beam ----
  var bl=-s*(F.hL-1.65);
  for(var i=0;i<L.bags.length;i++){
    at(L.bags[i],bl,0,s);
    var top=F.ceil-ff;
    k.box(0,top-0.08,0,0.2,0.12,1.2,0x2a2c30,"metal");                               // beam stub
    k.cyl(0,top-0.4,0,0.012,0.012,0.6,0x9aa0a6,"metal",0,0,0,5);                   // chain
    k.cyl(0,top-0.75,0,0.05,0.12,0.1,0x2a2c30,"metal",0,0,0,10);                   // swivel cap
    k.cyl(0,top-1.35,0,0.18,0.18,1.1,i%2?0x8c1f2c:0x2a2018,"gloss",0,0,0,14);      // the bag
    k.cyl(0,top-1.92,0,0.17,0.12,0.06,0x14161a,"gloss",0,0,0,14);
  }
  if(L.bags.length){var bb=L.bags; at((bb[0]+bb[bb.length-1])/2,bl,0,s); k.box(0,F.ceil-ff-0.05,0,0.16,0.1,bb[bb.length-1]-bb[0]+1.4,0x2a2c30,"metal");}
  // ---- speed bags on wall platforms ----
  var wl=-s*(F.hL-0.05);
  for(i=0;i<L.speed.length;i++){
    at(L.speed[i],wl,0,s);
    k.box(0,1.95,0.04,0.7,1.1,0.06,0x2a2c30,"metal");                                 // back board
    k.box(0,2.06,0.32,0.62,0.05,0.62,0x4a3020,"gloss");                              // rebound board
    for(e=-1;e<=1;e+=2)k.box(e*0.26,2.02,0.18,0.04,0.06,0.3,0x2a2c30,"metal");
    k.cyl(0,1.95,0.32,0.006,0.006,0.12,0x9aa0a6,"metal",0,0,0,5);
    k.sphere(0,1.83,0.32,0.1,0x8c1f2c,"gloss",0.85,1.2,0.85);                       // the bag
  }
  // ---- mats and the mirror wall ----
  var M=L.mats, md=(M.d0+M.d1)/2;
  if(M.d1-M.d0>2){
    at(md,s*(F.hL-1.8),1,0);
    k.box(0,0.02,0,M.d1-M.d0,0.04,3.4,0x1c2a3a,"solid");                              // rubber mat
    for(var mi=0;mi<Math.floor((M.d1-M.d0)/1.0);mi++)k.box(-(M.d1-M.d0)/2+0.5+mi*1.0,0.042,0,0.01,0.004,3.4,0x10161e,"solid");
    at(md,M.l,0,-s);
    k.box(0,1.35,0.02,M.d1-M.d0-0.4,1.9,0.02,0,"glass");                             // mirror
    k.box(0,0.38,0.03,M.d1-M.d0-0.3,0.04,0.04,0x9aa0a6,"metal");
    k.box(0,2.32,0.03,M.d1-M.d0-0.3,0.04,0.04,0x9aa0a6,"metal");
    // a skipping-rope hook and a medicine ball rack under the mirror
    at(md,s*(F.hL-0.4),0,-s);
    k.box(0,0.5,0,1.6,0.04,0.4,0x2a2c30,"metal");
    for(e=-1;e<=1;e+=2)k.box(e*0.75,0.25,0,0.04,0.5,0.4,0x2a2c30,"metal");
    for(i=0;i<3;i++)k.sphere(-0.5+i*0.5,0.66,0,0.14,[0x8c1f2c,0x2a2c30,0x1d3f6e][i],"solid");
  }
  // ---- the judges' table ----
  at(L.judges.dep,L.judges.lat,0,-s);
  k.box(0,0.74,0,2.0,0.04,0.7,0x2a1c14,"gloss");
  k.box(0,0.38,0.3,1.96,0.72,0.03,0x14161a,"solid");                                 // modesty panel (ring side)
  for(e=-1;e<=1;e+=2)k.box(e*0.96,0.37,0,0.04,0.74,0.66,0x14161a,"solid");
  k.cyl(0.6,0.83,0.1,0.07,0.08,0.14,0xc9a227,"metal",0,0,0,12);                     // the bell
  for(i=0;i<3;i++){
    k.box(-0.6+i*0.6,0.77,-0.05,0.3,0.01,0.22,0xf4f2ec,"solid");                      // score cards
    k.box(-0.6+i*0.6,0.46,-0.6,0.44,0.05,0.42,0x1d2129,"solid");                       // chairs
    k.box(-0.6+i*0.6,0.72,-0.8,0.44,0.5,0.04,0x1d2129,"solid");
    for(var lg=0;lg<4;lg++)k.box(-0.6+i*0.6+(lg%2?0.19:-0.19),0.22,-0.6+(lg<2?0.18:-0.18),0.03,0.44,0.03,0x3a3e44,"metal");
  }
  var grp=new THREE.Group(); grp.name="coliseum-gym";
  k.build(grp);
  var root=(CBZ.city&&CBZ.city.arena&&CBZ.city.arena.root)||CBZ.scene;
  root.add(grp); L.group=grp;
  if(CBZ.interiorTrackFixture){try{CBZ.interiorTrackFixture("coliseum-gym",lot.building,grp);}catch(e2){}}
}
function free(lot){
  var L=lot._coliseum; if(!L||!L.group)return;
  if(L.group.parent)L.group.parent.remove(L.group);
  L.group.traverse(function(o){if(o.isMesh&&o.geometry)o.geometry.dispose();});
  L.group=null;
}
CBZ.addLandmass(function(city){
  var A=city||(CBZ.city&&CBZ.city.arena)||null; if(!A)return;
  for(var i=0;i<CLUBS.length;i++)free(CLUBS[i]);
  CLUBS.length=0;
  var seen={};
  var scan=function(arr){
    if(!arr)return;
    for(var j=0;j<arr.length;j++){
      var lot=arr[j];
      if(!lot||lot.kind!=="arena"||!lot.building||!lot.building.w)continue;
      var key=Math.round(lot.cx)+","+Math.round(lot.cz); if(seen[key])continue; seen[key]=1;
      try{ if(CBZ.interiorBounded)CBZ.interiorBounded(lot.building,function(){layout(lot);return 1;},"coliseum-gym"); else layout(lot); }catch(e){}
    }
  };
  scan(A.shopLots); scan(A.lots);
  if(CBZ.markCollidersDirty)CBZ.markCollidersDirty();
},90.2);
CBZ.onUpdate(38.8,function(){
  var P=CBZ.player, g=CBZ.game;
  if(!P||!P.pos||!g||g.mode!=="city"||!CLUBS.length)return;
  var skipBuild=!!(P._aircraft||P.driving||P.pos.y>25);
  for(var i=0;i<CLUBS.length;i++){
    var lot=CLUBS[i], L=lot._coliseum; if(!L)continue;
    var dx=Math.abs(P.pos.x-lot.cx), dz=Math.abs(P.pos.z-lot.cz), bb=lot.building;
    // (a phone's reach is short: from the walls of a house wider than 26 m, not from its middle)
    if(CBZ.isMobileDevice&&bb&&bb.w>26)dx=Math.max(0,dx-(bb.w-26)/2);
    if(CBZ.isMobileDevice&&bb&&bb.d>26)dz=Math.max(0,dz-(bb.d-26)/2);
    var d2=dx*dx+dz*dz;
    if(!L.group&&!L.failed&&!skipBuild&&d2<BUILD_R*BUILD_R){ try{build(lot);}catch(e){L.failed=true;} }
    else if(L.group&&d2>FREE_R*FREE_R)free(lot);
  }
});
})();
