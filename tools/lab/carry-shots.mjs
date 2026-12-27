/* The pictures of how things are held (src/entities/carry.js), shot again from the checkout this file is in.

     node tools/lab/carry-shots.mjs [--out <dir>] [--only umbrella,briefcase]

   Each picture is <subject>.jpg: a few views side by side, or a few moments. They come out of the lab kit "carry"
   (src/lab/kits/carry.js) in one headless Chrome, page by page; nothing of the game is run. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome, serve } from "../testbus/browser.mjs";
import { buildManifest } from "./deps.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg("--out", path.join(os.tmpdir(), "carry-shots"))), only = (arg("--only", "") || "").split(",").filter(Boolean);

// a page: what it is asked for, the size of one picture, and its sheets: how many across and [thing, view, second]s
const one = (thing, views, t = 0.9) => views.split(" ").map((v) => [thing, v, t]);
const film = (thing, view, times) => times.map((t) => [thing, view, t]);
const OBJ = "m_phone,m_briefcase,m_attache,m_suitup,m_moneybag,m_backpack,m_boutique,m_handbag,m_cardbox,m_crate,m_parceloop,m_toolbag,m_gascan,m_coffeecup,m_portrait,m_crowbar,m_guitarcase,m_guitaropen,m_umbrella,m_tray";
const EYES = "parceloop,backpack,tray,umbrella,guitarcase,guitar,item_toolbag,item_paperbag,item_beer,item_clipboard,item_portrait,item_medbag";
const PAGES = [
  // (who somebody is goes by his place in the list)
  { q: { things: "phoneread,carton,briefcase,duffel,worn_rucksack,backpack,gascan,crate,tray" }, size: [480, 640], sheets: {
    "phone-looking": one("phoneread", "f34 left hand"), "cardboard-box": one("carton", "f34 left hand"), crate: one("crate", "f34 left handl"), briefcase: one("briefcase", "f34 left handl"), duffel: one("duffel", "f34 b34 right"),
    "backpack-on": one("worn_rucksack", "b34 right f34"), "backpack-in-the-hand": one("backpack", "f34 left handl") } },
  { q: { things: "phoneear,shopping,coffee,tray,arm_Crowbar,arm_Bat,gascan" }, size: [480, 640], sheets: {
    "phone-calling": one("phoneear", "f34 right hand"), "shopping-bag": one("shopping", "f34 right hand"), "coffee-cup": one("coffee", "f34 right hand"), "waiter-tray": one("tray", "f34 right hand"), crowbar: one("arm_Crowbar", "f34 right hand"), "gas-can": one("gascan", "f34 left handl") } },
  { q: { things: "suitpull", act: "walk", floor: 300 }, size: [480, 640], sheets: { "suitcase-pulled": one("suitpull", "right b34 hand", 1.1) } },
  { q: { things: "umbrella,brolly" }, size: [480, 640], sheets: { umbrella: one("umbrella", "f34 right handl", 1.6) } },
  { q: { things: "guitarcase,guitar" }, size: [480, 640], sheets: { "guitar-case": one("guitarcase", "f34 right hand"), "guitar-played": one("guitar", "f34 left handl", 2.4) } },
  { q: { things: "carton,briefcase", act: "take", away: 0.62, gap: 6 }, size: [420, 560], sheets: { "pick-up": film("carton", "left", [0.8, 1.27, 1.9]), "set-down": film("carton", "left", [2.78, 3.14, 3.8]), "pick-up-a-case": film("briefcase", "low", [0.75, 1.1, 1.9]) } },
  { q: { things: "parceloop,carton", act: "give", gap: 6 }, size: [560, 560], sheets: { giving: film("parceloop", "two", [0.15, 1.1, 1.58, 2.8]), "giving-a-box": film("carton", "two", [0.15, 0.62, 1.1, 2.4]) } },
  { q: { things: "mbag5,duffel", act: "off", side: "r", now: 1 }, size: [300, 450], sheets: { "bag-coming-off": [...film("mbag5", "right", [0.15, 0.35, 0.48, 0.6, 0.72, 0.84, 1.2]), ...film("mbag5", "b34", [0.15, 0.35, 0.48, 0.6, 0.72, 0.84, 1.2])] }, cols: 7 },
  { q: { things: "carton,briefcase,coffee,crate,gascan,shopping" }, size: [640, 400], sheets: { "first-person": "carton,briefcase,coffee,crate,gascan,shopping".split(",").map((m) => [m, "eyes-0.45", 0.9]) }, cols: 3 },
  { q: { things: EYES }, size: [640, 400], sheets: { "first-person-more": EYES.split(",").map((m) => [m, "eyes-0.45", 0.9]) }, cols: 4 },
  { q: { things: OBJ, floor: 200 }, size: [520, 420], sheets: { objects: OBJ.split(",").map((m) => [m, "obj35", 0.05]) }, cols: 4 },
];
// where the camera stands: degrees round him from straight ahead, its height, how far off, the height it looks at (eyes-0.45: out of
// his own eyes, first person, looking so far down)
const VIEW = { f34: [35, 1.3, 2.35, 0.93], left: [90, 1.15, 2.35, 0.93], right: [-90, 1.15, 2.35, 0.93], back: [180, 1.4, 2.35, 0.93], b34: [145, 1.4, 2.35, 0.93], low: [35, 1.3, 2.7, 0.80], two: [-68, 1.35, 2.9, 1.0] };

// in the page: the picture of rig i from a view, nobody else about; kept there until its sheet is put together
const SHOOT = `(i,v,w,h)=>{const r=__lab.W.rigs[i],g=r.ch?r.ch.group:r.obj;g.updateMatrixWorld(true);const p=g.position,y=g.rotation.y,V=(${JSON.stringify(VIEW)})[v],hm=/^hand(l?)$/.exec(v);let c;
  if(V){const a=(v==="two"?0:y)+V[0]*Math.PI/180,q=v==="two"&&r.to?r.to.group.position:p,x=(p.x+q.x)/2,z=(p.z+q.z)/2;c=[x+Math.sin(a)*V[2],p.y+V[1],z+Math.cos(a)*V[2],x,p.y+V[3],z];}
  else if(hm){const l=!!hm[1],q=r.ch.parts[l?"la":"ra"].userData.cap.localToWorld(new THREE.Vector3(0,-0.02,-0.08)),a=y+(l?60:-60)*Math.PI/180;c=[q.x+Math.sin(a)*0.5,q.y+0.14,q.z+Math.cos(a)*0.5,q.x,q.y-0.02,q.z];}
  else if(v.slice(0,4)==="eyes")c=null;
  else{const b=new THREE.Box3().setFromObject(r.obj),m=b.getCenter(new THREE.Vector3()),R=Math.max(0.05,b.getSize(new THREE.Vector3()).length()/2),a=(+v.slice(3)||35)*Math.PI/180,d=R/Math.sin(25*Math.PI/180)*1.02;c=[m.x+Math.sin(a)*Math.cos(.45)*d,m.y+Math.sin(.45)*d,m.z+Math.cos(a)*Math.cos(.45)*d,m.x,m.y,m.z];}
  const hid=[];for(const o of __lab.W.rigs)if(o!==r)for(const q of [o.ch&&o.ch.group,o.obj,o.to&&o.to.group])if(q&&q.visible){q.visible=false;hid.push(q);}
  const k=__lab.capture(c?"at:"+c.slice(0,3).map(n=>n.toFixed(4))+":"+c.slice(3).map(n=>n.toFixed(4)):__lab.W.eyes(i,+v.slice(4)),w,h,"image/jpeg");if(!c)__lab.W.eyesOff(i);for(const q of hid)q.visible=true;return k&&k.url||null;}`;
const SHEET = `(L,cols,w,h)=>Promise.all(L.map(u=>new Promise((y,n)=>{const m=new Image();m.onload=()=>y(m);m.onerror=n;m.src=u;}))).then(P=>{const c=document.createElement("canvas");c.width=cols*(w+2)-2;c.height=Math.ceil(P.length/cols)*(h+2)-2;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality="high";P.forEach((m,i)=>x.drawImage(m,(i%cols)*(w+2),Math.floor(i/cols)*(h+2),w,h));return c.toDataURL("image/jpeg",0.92);})`;

// (every page of the lab writes its list of files anew: the checkout keeps the one it had)
const DEPS = path.join(ROOT, "src/lab/deps.json"), deps = readFileSync(DEPS);
buildManifest(); mkdirSync(out, { recursive: true });
const srv = await serve(ROOT), chrome = await launchChrome(); let bad = 0, n = 0;
try {
  for (const P of PAGES) {
    const names = Object.keys(P.sheets).filter((k) => !only.length || only.includes(k)); if (!names.length) continue;
    const pg = await chrome.newPage(), u = new URL("lab.html", srv.origin); u.searchParams.set("kit", "carry"); for (const [k, v] of Object.entries(P.q)) u.searchParams.set(k, v);
    await pg.send("Page.navigate", { url: u.href }); let r = null;
    for (let i = 0; i < 1500 && !r; i++) { r = await pg.evl("window.__lab&&__lab.boot?{ready:__lab.ready,error:__lab.error}:null", 60e3).catch(() => null); if (!r) await new Promise((q) => setTimeout(q, 80)); }
    if (!r || !r.ready) { console.log(names.join(", ") + ": the lab did not start", JSON.stringify(r)); bad++; continue; }
    const ids = await pg.evl("__lab.W.rigs.map(r=>r.id)"), [w, h] = P.size, got = new Map(), cells = names.flatMap((k) => P.sheets[k]), key = (c) => c.join("|");
    for (const t of [...new Set(cells.map((c) => c[2]))].sort((a, b) => a - b)) {
      await pg.evl(`__lab.runTo(${t})`, 300e3);
      for (const c of cells) if (c[2] === t && !got.has(key(c))) got.set(key(c), await pg.evl(`(${SHOOT})(${ids.indexOf(c[0])},${JSON.stringify(c[1])},${w},${h})`, 120e3));
    }
    for (const k of names) {
      const L = P.sheets[k].map((c) => got.get(key(c))); if (L.some((x) => !x)) { console.log(k + ": a picture is missing"); bad++; continue; }
      const cols = P.cols || L.length, cw = Math.min(w, Math.max(Math.round(1278 / cols), P.cols ? 0 : 420)), url = await pg.evl(`(${SHEET})(${JSON.stringify(L)},${cols},${cw},${Math.round(cw * h / w)})`, 120e3);
      writeFileSync(path.join(out, k + ".jpg"), Buffer.from(url.split(",")[1], "base64")); n++; console.log(path.join(out, k + ".jpg"));
    }
    const p = await pg.evl("__lab.probe()", 60e3); if (!p.ok || p.errors.length || pg.errors.length) { bad++; console.log("  " + p.summary, p.errors.concat(pg.errors).slice(0, 5).join(" | ")); }
    await pg.send("Page.navigate", { url: "about:blank" }).catch(() => {});
  }
} finally { srv.close(); await chrome.close().catch(() => {}); writeFileSync(DEPS, deps); }
console.log(n + " pictures" + (bad ? ", " + bad + " pages or pictures failed" : ""));
process.exitCode = bad ? 1 : 0;
