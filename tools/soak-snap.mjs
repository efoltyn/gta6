/* tools/soak-snap.mjs — a heap snapshot boiled down to a table of record kinds, and two of them compared.
     node tools/soak-snap.mjs A.json B.json     what grew, by bytes, with the path that keeps an example
   The kind of an object is its class and first field names; of anything else, its class and the edge that holds it. */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export async function snapTable(snap, out) {
  const M = snap.meta.meta, nf = M.node_fields.length, ef = M.edge_fields.length, NF = M.node_fields, EF = M.edge_fields;
  const oT = NF.indexOf("type"), oN = NF.indexOf("name"), oS = NF.indexOf("self_size"), oE = NF.indexOf("edge_count"), oI = NF.indexOf("id"), eT = EF.indexOf("type"), eN = EF.indexOf("name_or_index"), eTo = EF.indexOf("to_node");
  const NT = M.node_types[0], ET = M.edge_types[0], S = snap.strings, nodes = snap.nodes.a, edges = snap.edges.a, N = snap.nodes.n / nf;
  const WEAK = ET.indexOf("weak"), ELEM = ET.indexOf("element"), HID = ET.indexOf("hidden"), PROP = ET.indexOf("property"), CTX = ET.indexOf("context"), SHORT = ET.indexOf("shortcut");
  const first = new Uint32Array(N + 1); for (let i = 0, e = 0; i < N; i++) { first[i] = e; e += nodes[i * nf + oE] * ef; first[i + 1] = e; }
  const nm = (n) => S[nodes[n * nf + oN]] || "";
  // breadth first from the window, so that a path is the shortest one
  const par = new Int32Array(N).fill(-1), parE = new Int32Array(N).fill(-1), q = new Uint32Array(N), seen = new Uint8Array(N); let qh = 0, qt = 0;
  for (let e = first[0]; e < first[1]; e += ef) { const t = edges[e + eTo] / nf; if (/^Window\b/.test(nm(t)) || edges[e + eT] === SHORT) if (!seen[t]) { seen[t] = 1; q[qt++] = t; } }
  if (!seen[0]) { seen[0] = 1; q[qt++] = 0; }
  while (qh < qt) { const n = q[qh++]; for (let e = first[n]; e < first[n + 1]; e += ef) { if (edges[e + eT] === WEAK) continue; const t = edges[e + eTo] / nf; if (seen[t]) continue; if (edges[e + eT] === PROP && S[edges[e + eN]] === "__soak") continue; seen[t] = 1; par[t] = n; parE[t] = e; q[qt++] = t; } }
  const seg = (e) => { const t = edges[e + eT], v = edges[e + eN]; return t === ELEM ? "[]" : t === HID ? "{}" : t === CTX ? "::" + S[v] : t === PROP ? "." + S[v] : "<" + String(S[v]).replace(/\d+/g, "#") + ">"; };
  const pathTo = (n) => { const p = []; let c = n, k = 0; while (c >= 0 && par[c] >= 0 && k++ < 60) { p.push(seg(parE[c])); c = par[c]; } return p.reverse().join("").replace(/(\.children\[\])+/g, ".children*"); };
  const kind = (n) => { const t = NT[nodes[n * nf + oT]], s = nm(n).slice(0, 50);
    if (t === "object") { const p = []; for (let e = first[n]; e < first[n + 1] && p.length < 8; e += ef) if (edges[e + eT] === PROP) { const v = S[edges[e + eN]]; if (v !== "__proto__" && v !== "constructor") p.push(v); }
      if (s === "Array") { const pn = par[n]; return "Array in " + (pn >= 0 ? nm(pn).slice(0, 40) + (parE[n] >= 0 ? seg(parE[n]) : "") : "?"); }
      return s + " {" + p.join(",").slice(0, 90) + "}"; }
    if (t === "closure") return "closure " + s;
    if (t === "string" || t === "concatenated string" || t === "sliced string") return "(string) in " + (par[n] >= 0 ? nm(par[n]).slice(0, 40) + seg(parE[n]) : "?");
    if (t === "native") return "native " + s; if (t === "code") return "(code)"; return "(" + t + ") " + s + (par[n] >= 0 ? " in " + nm(par[n]).slice(0, 40) + seg(parE[n]) : ""); };
  const K = new Map(), paths = new Map(); let total = 0;
  for (let i = 0; i < qt; i++) { const n = q[i], s = nodes[n * nf + oS]; total += s; const k = kind(n); let r = K.get(k); if (!r) K.set(k, r = [0, 0, new Map()]); r[0]++; r[1] += s;
    if (r[0] < 400 || r[0] % 97 === 0) { const p = pathTo(n).slice(-260); if (r[2].size < 60 || r[2].has(p)) r[2].set(p, (r[2].get(p) || 0) + 1); } }
  // what hangs directly on each closure variable and CBZ field: how many nodes are first reached through it
  const top = new Map(), own = new Int32Array(N).fill(-1), names = [];
  for (let i = 0; i < qt; i++) { const n = q[i], p = par[n]; if (p < 0) continue; const e = parE[n], t = edges[e + eT];
    if (own[p] >= 0 && !(names[own[p]].d < 3 && (t === PROP || t === CTX))) { own[n] = own[p]; } else { const d = own[p] >= 0 ? names[own[p]].d + 1 : 1; const s = (own[p] >= 0 ? names[own[p]].s : "") + seg(e); own[n] = names.length; names.push({ s, d, n: 0, b: 0 }); }
    }
  for (let i = 0; i < qt; i++) { const n = q[i]; let o = own[n]; if (o >= 0) { names[o].n++; names[o].b += nodes[n * nf + oS]; } }
  for (const r of names) { const c = top.get(r.s) || [0, 0]; c[0] += r.n; c[1] += r.b; top.set(r.s, c); }
  fs.writeFileSync(out + ".json", JSON.stringify({ total, nodes: qt, kinds: [...K].filter(([, r]) => r[0] > 3 || r[1] > 4096).map(([k, r]) => [k, r[0], r[1], [...r[2]].sort((a, b) => b[1] - a[1]).slice(0, 4)]), top: [...top].filter(([, r]) => r[1] > 4096).map(([k, r]) => [k, r[0], r[1]]) }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [a, b] = process.argv.slice(2, 4).map((f) => JSON.parse(fs.readFileSync(f, "utf8"))), n = +(process.argv[4] || 40);
  console.log(`${(a.total / 1048576).toFixed(1)} -> ${(b.total / 1048576).toFixed(1)} MB, ${a.nodes} -> ${b.nodes} nodes`);
  const A = new Map(a.kinds.map((r) => [r[0], r])), d = b.kinds.map((r) => { const o = A.get(r[0]) || [0, 0, 0]; return [r[1] - o[1], r[2] - o[2], r]; });
  console.log("BY KIND"); for (const [dn, db, r] of d.sort((x, y) => y[1] - x[1]).slice(0, n)) console.log(`${(db / 1024).toFixed(0).padStart(8)} KB ${String(dn).padStart(8)} (${r[1]})  ${r[0]}\n${r[3].slice(0, 2).map((p) => "              " + p[1] + " " + p[0]).join("\n")}`);
  const T = new Map(a.top.map((r) => [r[0], r])); console.log("BY HOLDER"); for (const [dn, db, k, nn] of b.top.map((r) => { const o = T.get(r[0]) || [0, 0, 0]; return [r[1] - o[1], r[2] - o[2], r[0], r[1]]; }).sort((x, y) => y[1] - x[1]).slice(0, n)) console.log(`${(db / 1024).toFixed(0).padStart(8)} KB ${String(dn).padStart(8)} (${nn})  ${k}`);
}
