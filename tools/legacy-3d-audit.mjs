#!/usr/bin/env node
/**
 * tools/legacy-3d-audit.mjs — Static scorer for old-era primitive 3D builders.
 *
 * Scans src/city/ and src/world/ for files that build 3D meshes using untextured
 * flat MeshLambertMaterial + raw BoxGeometry/CylinderGeometry/ConeGeometry stacking
 * with low/zero PBR/texture/kit usage. Outputs a ranked hit-list and writes
 * artifacts/legacy-3d-audit.md.
 *
 * Usage:
 *   node tools/legacy-3d-audit.mjs [--json] [--top N]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const AS_JSON = args.includes("--json");
const topIdx = args.indexOf("--top");
const TOP_N = topIdx >= 0 ? Math.max(5, Number(args[topIdx + 1]) || 30) : 30;

function walkJs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(p));
    else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}

function count(src, re) {
  const m = src.match(re);
  return m ? m.length : 0;
}

function gitLastDate(rel) {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cs", "--", rel], { cwd: ROOT, encoding: "utf8" }).trim() || "unknown";
  } catch {
    return "unknown";
  }
}

const files = [
  ...walkJs(path.join(ROOT, "src/city")),
  ...walkJs(path.join(ROOT, "src/world")),
];

const rows = [];
for (const abs of files) {
  const rel = path.relative(ROOT, abs);
  if (rel.includes("slice_manifest.js") || rel.includes("facades/")) continue;
  const src = fs.readFileSync(abs, "utf8");
  const lines = src.split("\n").length;

  const boxCalls = count(src, /\b(BoxGeometry|bx\(|fbox\(|H\.box\(|addBox\()/g);
  const cylCalls = count(src, /\b(CylinderGeometry|ConeGeometry)\b/g);
  const primTotal = boxCalls + cylCalls;
  if (primTotal < 6) continue; // not a geometry builder

  const lambert = count(src, /\b(MeshLambertMaterial|cmat\(|cm\()/g);
  const pbr = count(src, /\b(MeshStandardMaterial|MeshPhysicalMaterial|surfaceMaps|roughnessMap|normalMap|envMap)\b/g);
  const tex = count(src, /\b(CanvasTexture|canvasTex|lazyCanvasTexture|DataTexture)\b/g);
  const modernKit = count(src, /\b(rbGeo|ExtrudeGeometry|LatheGeometry|TubeGeometry|cityCarKit|buildFuelStation|bldMasonryDress|water_hulls|hull_loft|cityBuildFireEngine)\b/g);

  // Higher score = more primitive/untextured box-stacking relative to modern PBR/kit usage
  const pbrRatio = (pbr + tex * 1.5 + modernKit * 2) / Math.max(1, primTotal);
  const lambertRatio = lambert / Math.max(1, lambert + pbr);
  const score = Math.round((primTotal * (0.4 + lambertRatio)) / (1 + pbrRatio * 3.5));

  rows.push({
    file: rel,
    lines,
    score,
    primTotal,
    boxCalls,
    cylCalls,
    lambert,
    pbr,
    tex,
    modernKit,
    lastEdit: gitLastDate(rel),
  });
}

rows.sort((a, b) => b.score - a.score);
const top = rows.slice(0, TOP_N);

if (AS_JSON) {
  console.log(JSON.stringify(top, null, 2));
} else {
  const md = [
    "# Legacy 3D Primitive Builder Audit",
    "",
    `Scanned ${files.length} JS files in \`src/city/\` and \`src/world/\`; found ${rows.length} geometry builders.`,
    "",
    "| Rank | Score | File | Primitives (Box/Cyl) | Lambert | PBR | Tex | ModernKit | Last Git Edit |",
    "|---:|---:|---|---:|---:|---:|---:|---:|---|",
    ...top.map((r, i) =>
      `| ${i + 1} | **${r.score}** | \`${r.file}\` | ${r.primTotal} (${r.boxCalls}/${r.cylCalls}) | ${r.lambert} | ${r.pbr} | ${r.tex} | ${r.modernKit} | ${r.lastEdit} |`
    ),
    "",
  ].join("\n");

  const outPath = path.join(ROOT, "artifacts/legacy-3d-audit.md");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, md, "utf8");

  console.log(`Wrote ${outPath}\n`);
  console.log("Top 20 highest legacy-3D primitive scores:");
  for (let i = 0; i < Math.min(20, top.length); i++) {
    const r = top[i];
    console.log(
      `${String(i + 1).padStart(2)}. [score ${String(r.score).padStart(3)}] ${r.file.padEnd(36)} prim=${String(r.primTotal).padStart(3)} (box=${r.boxCalls}, cyl=${r.cylCalls}) lambert=${r.lambert} pbr=${r.pbr} tex=${r.tex} kit=${r.modernKit} (${r.lastEdit})`
    );
  }
}
