#!/usr/bin/env node
/* tools/npcwar-beast-portraits.mjs — EVERY ANIMAL, CLOSE: one picture a body, laid on a sheet.
     node tools/npcwar-beast-portraits.mjs --out <dir> [--ids lion,bison,...] [--arena dunes] [--yaw 0.9] [--fill 1]
       [--head] [--cols 4] [--w 640] [--h 440] [--eval "js with M = the animal, before its picture"] [--coat 0]
   --head frames the face. --yaw is measured from the animal's nose. */
import { launch } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; }, has = (k) => argv.includes("--" + k);
const OUT = arg("out", "/tmp/npcwar-portraits"), W = +arg("w", 640), H = +arg("h", 440), COLS = +arg("cols", 4), YAW = +arg("yaw", 0.9), FILL = +arg("fill", 1);
const IDS = arg("ids", "lion,bengal_tiger,cheetah,snow_leopard,brown_bear,polar_bear,gorilla,bison,african_elephant,white_rhino,gray_wolf,horse,wild_boar,zebra,moose,sheep").split(",");
mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, window: `${W},${H}` }), T0 = Date.now(), files = [];
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const half = Math.ceil(IDS.length / 2);
  await rig.open("games/battle.html", `auto=1&probe=1&slowmo=0&killcam=0&feel=0&cfg_GFX_SHADER_DIAGNOSTICS=1&arena=${arg("arena", "dunes")}&a=${IDS.slice(0, half).map((s) => s + "*1").join(",")}&b=${(IDS.slice(half).length ? IDS.slice(half) : ["men"]).map((s) => s + "*1").join(",")}`);
  if (!(await rig.wait("window.__battle && __battle.audit().started", 240000, 300))) { console.log("never started", rig.errors.slice(0, 4)); process.exit(1); }
  await rig.evl("__battle.freeze()");
  await rig.evl(`(() => { const s = document.createElement("style"); s.textContent = "body > *:not(canvas):not(#stage):not(#view){visibility:hidden!important} canvas{visibility:visible!important}"; document.head.appendChild(s); if ("${arg("coat", "1")}" === "0") CBZ.coat.near = 0; })()`, false);
  for (const id of IDS) {
    const say = await rig.evl(`(() => { const M = men.find(m => m.beast && m.species.id === "${id}"); if (!M) return "none"; ${arg("eval", "")};
      const V = THREE.Vector3, C = CBZ.camera, f = M.group.rotation.y; setCamMode("free"); cam.wFocus.set(M.pos.x, M.group.position.y, M.pos.z); cam.wDist = 6; cam.snap = true; __battle.advance(0.4, 1/60);
      let mesh = null; M.group.updateMatrixWorld(true); M.group.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
      const b = new THREE.Box3(), A = mesh.geometry.attributes, v = new V(), T = mesh.userData.boneTable, hb = T ? T.BN.head : CBZ.beastKit.BONE.head; mesh.skeleton.update();
      for (let i = 0; i < A.position.count; i += 2) { if (${has("head")} && A.skinIndex.getX(i) !== hb) continue; v.fromBufferAttribute(A.position, i); mesh.applyBoneTransform(i, v); b.expandByPoint(v.applyMatrix4(mesh.matrixWorld)); }
      const c = b.getCenter(new V()), R = b.getSize(new V()).length() * ${has("head")? 0.62 : 0.56}, g = M.group.rotation.y + ${YAW}, p = ${arg("pitch", "0.12")};
      C.fov = 34; C.near = 0.04; C.updateProjectionMatrix(); const d = R / Math.tan(C.fov * Math.PI / 360) / ${FILL};
      C.position.set(c.x + Math.sin(g) * d * Math.cos(p), c.y + d * Math.sin(p), c.z + Math.cos(g) * d * Math.cos(p)); C.lookAt(c); C.updateMatrixWorld(true);
      if (CBZ.coat) CBZ.coat.step(C, 0); CBZ.renderer.render(CBZ.scene, C);
      return "" + (mesh.geometry.index.count / 3) + " tris"; })()`, false);
    const p = await rig.send("Page.captureScreenshot", { format: "jpeg", quality: 90 }), f = `${OUT}/${id}.jpg`;
    writeFileSync(f, Buffer.from(p.result.data, "base64")); files.push(f); console.log(id, say, JSON.stringify(await rig.evl("CBZ.coat ? CBZ.coat.count() : 0", false)));
  }
  const py = `import sys
from PIL import Image
f=sys.argv[3:];c=min(len(f),int(sys.argv[2]));I=[Image.open(x) for x in f];w,h=I[0].size
S=Image.new('RGB',(w*c,h*((len(f)+c-1)//c)))
for i,m in enumerate(I): S.paste(m,(i%c*w,i//c*h))
S.save(sys.argv[1],quality=88)`;
  spawnSync("python3", ["-c", py, `${OUT}/sheet.jpg`, String(COLS), ...files]);
  console.log("head ms", await rig.evl("CBZ.coat ? CBZ.coat.ms.join(\", \") : 0", false)); console.log("errors", JSON.stringify(rig.errors.slice(0, 4)).slice(0, 2500), "total", ((Date.now() - T0) / 1000).toFixed(0), "s");
} finally { await rig.close(); }
