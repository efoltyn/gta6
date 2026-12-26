// Run both city modes with node tools/test-player-armor-routing.mjs [--desktop].
// Exercise the public damage entry point with the game's actual script order.
// An earlier duplicate cityArmorHit export made a bare player's every hit zero.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const device=process.argv.includes("--desktop")?"desktop":"phone";
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+" != "+expected);
for(const frontier of [false,true]){
  const G=loadGame({device,frontier,search:"seed=90210"});
  const {CBZ:C,THREE:T}=G,{player:P,game:g}=C;
  assert.equal(!!C.FRONTIER,frontier);
  Object.assign(g,{mode:"city",state:"playing",cityInv:{},invuln:0});
  C.loopHold=true;C.studio||={};C.studio.root="src/";
  const pending=C.milModels.load(["m1_abrams"]);
  for(let n=0;n<130&&!C.milModels.has("m1_abrams");n++)await G.play(1);
  await pending;
  const root=new T.Group();C.scene.add(root);
  C.city.arena={root,minX:-500,maxX:500,minZ:-500,maxZ:500,roads:[],xLines:[],zLines:[],lots:[],shopLots:[],groundHeightAt:()=>0};
  C.cityWorldEnsure();
  C.playerChar=C.human.build({build:"m"});
  P.pos.set(10,0,20);
  Object.assign(P,{hp:100,maxHp:100,dead:false,driving:false,grounded:true});
  C.cityArmorResetPlayer();
  // Nonzero source X is deliberate. It used to be mistaken for a headshot flag.
  const shoot=(head=false,extra={})=>{
    const hp=P.hp;
    C.cityHurtPlayer(20,10,-30,"shot",head,null,false,
      {kind:"bullet",zone:head?"head":"body",point:P.pos.clone().add(new T.Vector3(0,head?1.7:1.2,0)),...extra});
    return hp-P.hp;
  };
  const bare=shoot();near(bare,12);near(P.hp,88);
  assert.equal(P._armor,0);
  assert.equal(C.cityVehicleArmorHit(20,10,-30,"shot",{}),null);
  assert.notEqual(C.cityArmorHit,C.cityVehicleArmorHit);
  assert(C.cityEquipArmor("softVest"));
  const vest=shoot();near(vest,5.4);near(P._armorLeft.chest,43.4);
  const uncovered=shoot(true);near(uncovered,36);near(P._armorLeft.chest,43.4);
  assert(C.cityEquipArmor("helmet"));
  const helmet=shoot(true);near(helmet,11);near(P._armorLeft.head,0);
  assert.equal(P._armorKit.head,null);near(P._armorLeft.chest,43.4);

  // The hull resolves before wearable armor, including hits flagged as headshots.
  const tank=C.citySpawnMilitaryUnit("m1_abrams",10,20,0,{hot:true,y:0});
  assert(tank && C.cityDriveArmor(tank));
  assert.equal(C.cityArmorRec(),tank);
  const {veh}=C.cityArmorProtection(),start=veh.vs.hp;
  assert(start>0);
  near(shoot(true),0);assert.equal(tank.hitN,1);assert(!tank.penN);
  near(veh.vs.hp,start);near(P._armorLeft.chest,43.4);
  // A controlled penetrating hit exercises the real hull solver. Only the
  // transmitted damage reaches the vest, which absorbs 55% of that remainder.
  const through=shoot(true,{threat:{cls:"small",pen:2000,beh:1}});
  assert.equal(tank.hitN,2);assert.equal(tank.penN,1);
  near(start-veh.vs.hp,20);assert(through>0&&through<vest);
  near(43.4-P._armorLeft.chest,through*55/45);
  C.cityExitArmor();
  assert(!C.cityArmorActive());
  near(shoot(),vest);assert.equal(tank.hitN,2);
  process.stdout.write(JSON.stringify({frontier,device,bare,vest,uncovered,helmet,through,hullLoss:start-veh.vs.hp})+"\n");
}
