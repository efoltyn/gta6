/* tools/test-two-lines.mjs: net/rooms.js pair() without a browser: an old game at the other end, a quick line that loses much or all, and nothing said twice. Two seconds. */
import { createRequire } from "node:module"; const R = createRequire(import.meta.url)("../src/net/rooms.js"), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (n, v) => { console.log(v ? "ok  " : "BAD ", n); if (!v) bad++; };
function two(loss) { const a = [], b = []; let A, B; const late = (f) => { setTimeout(f, 5 + Math.random() * 10); return true; };
  A = R.pair((s) => late(() => B.firm(s)), (s) => Math.random() < loss ? true : late(() => B.quick(s)), (s) => a.push(s)); B = R.pair((s) => late(() => A.firm(s)), (s) => Math.random() < loss ? true : late(() => A.quick(s)), (s) => b.push(s)); return { A, B, a, b }; }
const shot = (i) => JSON.stringify({ e: "pvp", to: 2, dmg: 9, i, t: "ev" }), place = (i) => JSON.stringify({ t: "state", p: [i, 0, 0], n: i }), chat = JSON.stringify({ t: "chat", text: "!1|x" });
const run = async (loss) => { const L = two(loss); await wait(500); for (let i = 0; i < 200; i++) { L.A.send(shot(i)); L.A.send(place(i)); } L.A.send(chat); await wait(300); L.A.stop(); L.B.stop(); return L; };
const [clean, rough, dead] = await Promise.all([run(0), run(0.3), run(1)]);
const shots = (L) => L.b.filter((s) => s.includes("pvp")).map((s) => JSON.parse(s).i), once = (L) => { const s = shots(L); return s.length === 200 && new Set(s).size === 200; };
ok("both ends found each other", clean.A.two() && clean.B.two()); ok("every shot once", once(clean)); ok("every place", clean.b.filter((s) => s.includes("state")).length === 200);
ok("30 % lost: every shot once", once(rough)); ok("30 % lost: places only lost, none twice", rough.b.filter((s) => s.includes("state")).length < 200); ok("chat untouched", clean.b.includes(chat) && rough.b.includes(chat));
ok("quick line dead: all by the firm one", !dead.A.two() && once(dead) && dead.b.filter((s) => s.includes("state")).length === 200);
{ const got = []; const N = R.pair((s) => got.push(s), () => false, () => {}); N.send(shot(1)); N.send(place(1)); N.stop(); ok("an older game at the other end gets plain words", got.length === 2 && got.every((s) => s[0] === "{")); }
process.exit(bad ? 1 : 0);
