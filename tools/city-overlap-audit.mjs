#!/usr/bin/env node
/**
 * tools/city-overlap-audit.mjs — Systemic spatial overlap detector for Gang City.
 *
 * Reads src/city/slice_manifest.js + src/world/worldplan.js (no browser needed)
 * and checks EVERY placed region & approach road against:
 *   1. Every other non-underlay region (including Downtown, East Annex, City Beach,
 *      Pier, Floating Dock, Gov Complexes, Precinct 13, Biomes, Metros).
 *   2. The Downtown Harbour Moat (continent.js BAY0=28..BAY1=95 around Downtown).
 *
 * Usage:
 *   node tools/city-overlap-audit.mjs [--json] [--strict]
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = new Set(process.argv.slice(2));
const AS_JSON = args.has("--json");
const STRICT = args.has("--strict");

// Load slice_manifest.js
const ctx = { window: {}, globalThis: {} };
ctx.window = ctx;
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "src/city/slice_manifest.js"), "utf8"), ctx);
const manifest = ctx.CBZ && ctx.CBZ.SLICE_MANIFEST;
if (!manifest || !manifest.builders) {
  console.error("Failed to load CBZ.SLICE_MANIFEST");
  process.exit(1);
}

// Known un-manifested core Downtown + Beach + Moat footprints (config.js, world.js, beach.js, continent.js)
const SYNTHETIC_REGIONS = [
  { builder: "world.js", name: "Downtown Mainland", kind: "rect", minX: -165, maxX: 165, minZ: -865, maxZ: -535, pad: 0 },
  { builder: "expansion.js", name: "East Annex", kind: "rect", minX: 260, maxX: 500, minZ: -820, maxZ: -580, pad: 0 },
  { builder: "beach.js", name: "City Beach & Boardwalk", kind: "rect", minX: -162, maxX: 22, minZ: -918, maxZ: -865, pad: 0 },
  { builder: "beach.js", name: "City Beach Pier & Head", kind: "rect", minX: -20.7, maxX: -11.3, minZ: -935, maxZ: -886, pad: 0 },
  { builder: "beach.js", name: "City Beach Floating Dock", kind: "rect", minX: -6.5, maxX: 0.5, minZ: -934.5, maxZ: -929.5, pad: 0 },
];

// Downtown Harbour Moat rings (continent.js: BAY0=28..BAY1=95 around Downtown -165..165, -865..-535)
const MOAT_STRIPS = [
  { name: "North Harbour Moat", minX: -260, maxX: 260, minZ: -960, maxZ: -893 },
  { name: "South Harbour Moat", minX: -260, maxX: 260, minZ: -507, maxZ: -440 },
  { name: "West Harbour Moat",  minX: -260, maxX: -193, minZ: -960, maxZ: -440 },
  { name: "East Harbour Moat",  minX: 193,  maxX: 260,  minZ: -960, maxZ: -440 },
];

// Collect all regions from manifest
const regions = [...SYNTHETIC_REGIONS];
for (const [bName, b] of Object.entries(manifest.builders)) {
  const regs = b && b.data && b.data.regions;
  if (!Array.isArray(regs)) continue;
  for (const r of regs) {
    if (!r || r.underlay) continue;
    let minX = r.minX, maxX = r.maxX, minZ = r.minZ, maxZ = r.maxZ;
    if (r.kind === "circle" && r.cx != null && r.cz != null && r.r != null) {
      minX = r.cx - r.r; maxX = r.cx + r.r;
      minZ = r.cz - r.r; maxZ = r.cz + r.r;
    }
    if (minX == null || maxX == null || minZ == null || maxZ == null) continue;
    regions.push({
      builder: bName,
      name: r.name || bName,
      kind: r.kind || "rect",
      road: !!r.road || /link|causeway|bridge|approach/i.test(r.name || ""),
      minX, maxX, minZ, maxZ,
      pad: r.pad || 0,
    });
  }
}

function intersectRect(a, b) {
  const x0 = Math.max(a.minX, b.minX);
  const x1 = Math.min(a.maxX, b.maxX);
  const z0 = Math.max(a.minZ, b.minZ);
  const z1 = Math.min(a.maxZ, b.maxZ);
  if (x1 <= x0 || z1 <= z0) return null;
  return { x0, x1, z0, z1, area: (x1 - x0) * (z1 - z0) };
}

function isExpectedNesting(a, b) {
  // Same builder (e.g. a complex and its own approach road, or a metro and its own link)
  if (a.builder === b.builder) return true;
  // Intentional documented pairs
  const pair = [a.name, b.name].sort().join(" || ");
  if (pair.includes("Precinct 13") && pair.includes("Gang City North")) return true;
  if (pair.includes("Ridge Line Station") && pair.includes("Mount Mercy")) return true;
  if (pair.includes("Station 9") && pair.includes("The Saltlands")) return true;
  if (a.builder === "lm:countries.js" || b.builder === "lm:countries.js") {
    // Villages nested inside their own parent nation
    if (a.builder === b.builder) return true;
  }
  return false;
}

const regionOverlaps = [];
for (let i = 0; i < regions.length; i++) {
  for (let j = i + 1; j < regions.length; j++) {
    const a = regions[i], b = regions[j];
    if (isExpectedNesting(a, b)) continue;
    // Skip tiny road-junction touches (< 400 m2) between two road links
    const hit = intersectRect(a, b);
    if (!hit) continue;
    if (a.road && b.road && hit.area < 450) continue;
    if (hit.area < 20) continue;
    // Intentional bridges/causeways crossing Downtown edge (< 800 m2)
    const isCausewayToDowntown =
      ((a.name === "Downtown Mainland" && b.road && /causeway/i.test(b.name)) ||
       (b.name === "Downtown Mainland" && a.road && /causeway/i.test(a.name)));
    if (isCausewayToDowntown) continue;
    regionOverlaps.push({
      severity: (a.name.includes("Beach") || b.name.includes("Beach") || (!a.road && !b.road)) ? "CRITICAL" : "WARN",
      a: `${a.name} (${a.builder})`,
      b: `${b.name} (${b.builder})`,
      areaM2: Math.round(hit.area),
      box: `X:[${hit.x0.toFixed(1)}..${hit.x1.toFixed(1)}] Z:[${hit.z0.toFixed(1)}..${hit.z1.toFixed(1)}]`,
    });
  }
}

const moatOverlaps = [];
for (const r of regions) {
  // Intentional bridge/causeway or beach/pier/dock sitting in moat
  if (r.builder === "beach.js") continue;
  if (/causeway|bridge/i.test(r.name)) continue;
  for (const m of MOAT_STRIPS) {
    const hit = intersectRect(r, m);
    if (!hit || hit.area < 50) continue;
    moatOverlaps.push({
      severity: "CRITICAL",
      region: `${r.name} (${r.builder})`,
      moat: m.name,
      areaM2: Math.round(hit.area),
      box: `X:[${hit.x0.toFixed(1)}..${hit.x1.toFixed(1)}] Z:[${hit.z0.toFixed(1)}..${hit.z1.toFixed(1)}]`,
    });
  }
}

regionOverlaps.sort((x, y) => y.areaM2 - x.areaM2);
moatOverlaps.sort((x, y) => y.areaM2 - x.areaM2);

const criticalCount =
  regionOverlaps.filter((x) => x.severity === "CRITICAL").length +
  moatOverlaps.filter((x) => x.severity === "CRITICAL").length;

if (AS_JSON) {
  console.log(JSON.stringify({ criticalCount, regionOverlaps, moatOverlaps }, null, 2));
} else {
  console.log(`=== Gang City Spatial Overlap Audit (seed ${manifest.seed}) ===`);
  console.log(`Checked ${regions.length} regions + ${MOAT_STRIPS.length} harbour moat strips.\n`);
  console.log(`--- Region-vs-Region Overlaps (${regionOverlaps.length}) ---`);
  for (const o of regionOverlaps) {
    console.log(`[${o.severity}] ${o.a}  <-->  ${o.b}  | ${o.areaM2} m2 | ${o.box}`);
  }
  console.log(`\n--- Region-vs-Harbour-Moat Overlaps (${moatOverlaps.length}) ---`);
  for (const o of moatOverlaps) {
    console.log(`[${o.severity}] ${o.region}  <-->  ${o.moat}  | ${o.areaM2} m2 | ${o.box}`);
  }
  console.log(`\nTotal CRITICAL overlaps: ${criticalCount}`);
}

if (STRICT && criticalCount > 0) process.exit(2);
