// Midgard Harvest world renderer: two top-down pixel islands (the shared Lobby and each farmer's own Field),
// drawn at 16 px per tile and scaled by a whole number so pixels stay crisp.
// Terrain (coast, cliffs, foam, paths, docks, soil) is drawn here; buildings, trees and characters come from the
// CC0 "Ninja Adventure" pack (web/assets/CREDITS.txt); crops, packs and icons come from art.js.
import { crop, stage, postbox, board, marker, heart, sparkle, coin, valhalla, yggdrasil, odinStatue, drakkar, brazier, mjolnir, raven, serpentCoil, serpentSegment, serpentFin, serpentHead, canopyCluster, leaf, perch, ravenSit, kegs, hat, pet, greetIcon } from "/art.js";

export const T = 16;
const IMG = {};
const SRC = { nature: "/assets/TilesetNature.png", house: "/assets/TilesetHouse.png", elem: "/assets/TilesetElement.png", pig: "/assets/pig.png",
  shadow: "/assets/shadow.png", heimdall: "/assets/chars/heimdall.png" };
export const AVATARS = 18;
/** Loads the tilesets; the farmers and emotes too unless { scenery: true } (the landing page only paints the map). */
export async function loadAssets({ scenery = false } = {}) {
  const load = (k, src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok((IMG[k] = i)); i.onerror = () => ok(null); i.src = src; });
  await Promise.all([...Object.entries(SRC).map(([k, s]) => load(k, s)), ...(scenery ? [] : [...Array.from({ length: AVATARS }, (_, i) => load("c" + i, `/assets/chars/${i}.png`)),
    ...Array.from({ length: 20 }, (_, i) => load("e" + (i + 1), `/assets/emote/${i + 1}.png`))])]);
  return IMG;
}
export const img = (k) => IMG[k];

// ---------- sprite catalogue (sheet, x, y, w, h in tiles) ----------
const S = {
  meadhall: ["house", 25, 14, 4, 5], barn: ["house", 16, 0, 3, 3], dwarf: ["house", 19, 0, 4, 3], vault: ["house", 23, 0, 3, 3],
  lands: ["house", 26, 0, 3, 3], home: ["house", 29, 0, 4, 3], well: ["house", 3, 15, 2, 2], statue: ["house", 1, 15, 2, 3],
  dock: ["house", 10, 15, 3, 3],
  tree: ["nature", 16, 0, 2, 2], tree2: ["nature", 18, 0, 2, 2], pine: ["nature", 2, 0, 2, 2], pink: ["nature", 14, 0, 2, 2], round: ["nature", 6, 8, 2, 2],
  bigtree: ["nature", 16, 2, 4, 3], cherry: ["nature", 0, 18, 3, 3], autumn: ["nature", 9, 18, 3, 3], greenbig: ["nature", 3, 18, 3, 3],
  bush: ["nature", 1, 10, 1, 1], bush2: ["nature", 2, 10, 1, 1], grass: ["nature", 4, 10, 1, 1], grass2: ["nature", 5, 10, 1, 1],
  sunflower: ["nature", 0, 11, 1, 1], sunflower2: ["nature", 1, 11, 1, 1], redflower: ["nature", 3, 11, 1, 1], daisy: ["nature", 6, 11, 1, 1],
  rock: ["nature", 16, 9, 2, 2], rock2: ["nature", 18, 9, 1, 1], stump: ["nature", 0, 8, 2, 2], log: ["nature", 9, 9, 1, 1],
  barrel: ["elem", 4, 0, 1, 1], crate: ["elem", 0, 0, 1, 1], sack: ["elem", 1, 1, 1, 1], stele: ["elem", 4, 2, 1, 1], stele2: ["elem", 5, 2, 1, 1],
  sign: ["elem", 0, 2, 1, 1], pot: ["elem", 3, 0, 1, 1], snowpine: ["nature", 8, 0, 2, 2], snowpine2: ["nature", 10, 0, 2, 2], frostbush: ["nature", 12, 0, 2, 2],
};
export const SPRITES = S;
const CUSTOM = { postbox: () => postbox(), board: () => board(), valhalla: () => valhalla(), yggdrasil: () => yggdrasil(), odin: () => odinStatue(), brazier: () => brazier(), mjolnir: () => mjolnir(), perch: () => perch(), kegs: () => kegs() };
const SIZE = { postbox: [12, 20], board: [22, 20], valhalla: [96, 84], yggdrasil: [128, 128], odin: [34, 52], brazier: [14, 20], mjolnir: [26, 30], heimdall: [16, 16], perch: [16, 28], kegs: [28, 24] };
const dims = (p) => (S[p.k] ? [S[p.k][3], S[p.k][4]] : [SIZE[p.k][0] / T, SIZE[p.k][1] / T]);
export { dims };

// ---------- maps ----------
// tile codes: 0 water, 1 grass, 2 path, 3 dock (walkable over water), 4 soil (field plots), 5 mountain, 6 Bifröst (rainbow bridge)
function grid(W, H, v = 0) { return Array.from({ length: H }, () => Array(W).fill(v)); }
function fill(g, x, y, w, h, v) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j]?.[i] !== undefined) g[j][i] = v; }

// The Lobby is Asgard: Valhalla under snowy peaks, Yggdrasil with Mímir's Well at its roots, Odin's statue,
// golden roads, and the Bifröst rainbow bridge guarded by Heimdall.
export function lobbyMap() {
  const W = 48, H = 34, g = grid(W, H);
  for (const r of [[3, 3, 42, 27], [1, 9, 3, 14], [44, 8, 3, 14], [8, 29, 32, 1]]) fill(g, ...r, 1);
  for (const r of [[3, 26, 3, 4], [42, 26, 3, 4]]) fill(g, ...r, 0);
  fill(g, 0, 0, W, 6, 5); fill(g, 3, 6, 13, 1, 5); fill(g, 31, 6, 14, 1, 5); fill(g, 0, 6, 3, 2, 5); fill(g, 45, 6, 3, 2, 5);   // the peaks
  fill(g, 22, 11, 3, 19, 2); fill(g, 19, 11, 9, 2, 2); fill(g, 4, 17, 40, 2, 2); fill(g, 17, 24, 13, 2, 2);   // golden roads
  fill(g, 22, 30, 3, 4, 6);   // Bifröst
  const props = [
    { k: "valhalla", x: 20.5, y: 5.75, act: "meadhall", label: "Valhalla · Mead Hall", door: [23.5, 11.6], block: [21, 9, 6, 2] },
    { k: "brazier", x: 19.6, y: 10.1, block: [19, 11, 1, 1] }, { k: "brazier", x: 26.6, y: 10.1, block: [27, 11, 1, 1] },
    { k: "yggdrasil", x: 3.2, y: 7.2, label: "Yggdrasil", block: [6, 12, 3, 3] },
    { k: "well", x: 9.4, y: 13.3, act: "well", label: "Mímir's Well", door: [10.4, 17.4] },
    { k: "barn", x: 13, y: 14, act: "barn", label: "Freyr's Barn", door: [14.5, 17.4] },
    { k: "odin", x: 17.6, y: 12.6, act: "ranks", label: "Odin · Ranks", door: [18.7, 17.4], block: [18, 15, 2, 1] },
    { k: "dwarf", x: 29.5, y: 14, act: "dwarf", label: "Dwarf Exchange", door: [31, 17.4] },
    { k: "vault", x: 35, y: 14, act: "vault", label: "Rune Vault", door: [36.5, 17.4] },
    { k: "lands", x: 39.5, y: 14, act: "lands", label: "Hearthlands Office", door: [41, 17.4] },
    { k: "stele", x: 34, y: 15.6 }, { k: "stele2", x: 38.3, y: 15.6 },
    { k: "mjolnir", x: 39.6, y: 9.2, act: "mjolnir", label: "Mjölnir", door: [40.4, 12], block: [40, 10, 1, 1] },
    { k: "board", x: 18.3, y: 22.6, act: "day", label: "Notice board", door: [19.2, 24.6] },
    { k: "postbox", x: 27.2, y: 22.4, act: "postcard", label: "Postcard", door: [27, 24.6] },
    { k: "brazier", x: 20.5, y: 27.6, block: [21, 28, 1, 1] }, { k: "brazier", x: 25.0, y: 27.6, block: [25, 28, 1, 1] },
    { k: "heimdall", x: 25.9, y: 28.2, act: "heimdall", label: "Heimdall", door: [25.5, 29.4], npc: true },
    { k: "snowpine", x: 13, y: 6 }, { k: "snowpine2", x: 16, y: 6.6 }, { k: "snowpine", x: 29, y: 6.4 }, { k: "snowpine2", x: 32, y: 6.6 },
    { k: "snowpine", x: 42, y: 7.4 }, { k: "snowpine2", x: 1, y: 8 }, { k: "frostbush", x: 36, y: 7.6 },
    { k: "pine", x: 1.5, y: 13 }, { k: "pine", x: 2, y: 18 }, { k: "pine", x: 44.5, y: 12 }, { k: "pine", x: 44, y: 18 },
    { k: "cherry", x: 5, y: 21 }, { k: "autumn", x: 39, y: 21 }, { k: "round", x: 12, y: 21.5 }, { k: "round", x: 33.5, y: 21.5 },
    { k: "tree", x: 7, y: 25.5 }, { k: "tree2", x: 36, y: 25.5 }, { k: "rock2", x: 15, y: 27.5 }, { k: "rock2", x: 31, y: 27.5 }, { k: "stump", x: 42, y: 22.5 },
    { k: "stele", x: 13.5, y: 9.5 }, { k: "stele2", x: 15.5, y: 10 }, { k: "stele", x: 28.5, y: 10.5 },
  ];
  const flowers = ["sunflower", "sunflower2", "redflower", "daisy", "bush", "bush2", "grass", "grass2"];
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) { const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H); if (g[y][x] === 1 && g[y + 1]?.[x] === 1 && !blocked(props, x, y)) props.push({ k: flowers[Math.floor(rnd() * flowers.length)], x, y, soft: true }); }
  return finish({ W, H, g, props, gold: true, spawn: [23.5, 27.5], dockAt: [23.5, 32.4], meadow: [29, 8, 9, 4], ravens: [7.2, 9.5] });
}

// Midgard, your Field: a fenced island in the world-sea. Jörmungandr swims round it, biting his tail.
export function fieldMap() {
  const O = 3, W = 36, H = 28, g = grid(W, H);   // O = sea margin added on every side for the serpent
  const F = (x, y, w, h, v) => fill(g, x + O, y + O, w, h, v);
  for (const r of [[3, 3, 24, 15], [5, 2, 20, 1], [2, 6, 1, 9], [27, 6, 1, 8], [8, 18, 14, 1]]) F(...r, 1);
  F(3, 3, 2, 2, 0); F(25, 3, 2, 2, 0);
  F(10, 6, 10, 10, 4);                // 5 x 5 plots, 2 x 2 tiles each
  F(14, 16, 2, 3, 2); F(14, 19, 2, 3, 3); F(20, 10, 4, 2, 2);
  const props = [
    { k: "home", x: 21, y: 6, label: "Home" }, { k: "tree", x: 4, y: 5 }, { k: "pine", x: 5, y: 11 }, { k: "bigtree", x: 23, y: 13 },
    { k: "cherry", x: 3, y: 13 }, { k: "kegs", x: 25.3, y: 7.3, act: "brew", label: "Mead barrels", block: [25, 8, 2, 1] }, { k: "perch", x: 7.6, y: 10.9, act: "ravens", label: "Huginn & Muninn", block: [8, 12, 1, 1] }, { k: "sack", x: 20, y: 8 }, { k: "sunflower", x: 8, y: 4 }, { k: "daisy", x: 7, y: 16, soft: true },
    { k: "redflower", x: 21, y: 17, soft: true }, { k: "grass", x: 6, y: 9, soft: true }, { k: "bush", x: 26, y: 12, soft: true }, { k: "sunflower2", x: 19, y: 4 },
    { k: "postbox", x: 17.2, y: 16.6, act: "postcard", label: "Postcard" },
    { k: "stele", x: 25.5, y: 10.5 }, { k: "brazier", x: 24.3, y: 9.3, block: [24, 10, 1, 1] },
  ].map((p) => ({ ...p, x: p.x + O, y: p.y + O, ...(p.block ? { block: [p.block[0] + O, p.block[1] + O, p.block[2], p.block[3]] } : {}) }));
  return finish({ W, H, g, props, spawn: [15 + O, 17 + O], dockAt: [15 + O, 20.5 + O], boat: true, plots: { x: 10 + O, y: 6 + O }, fenced: [9 + O, 5 + O, 12, 12],
    serpent: { cx: 15 + O, cy: 11 + O, rx: 16.3, ry: 12.3 }, pigArea: [5 + O, 7.5 + O, 3, 3.5], canopy: true });
}
function blocked(props, x, y) { return props.some((p) => { const [w, h] = dims(p); return x >= p.x - 1 && x <= p.x + w && y >= p.y - 1 && y <= p.y + h; }); }
function finish(m) {
  // walkable tiles: land, roads, dock and bridge, minus the footprint of each solid prop
  m.walk = m.g.map((row) => row.map((v) => v !== 0 && v !== 4 && v !== 5));
  const no = (i, j) => { if (m.walk[j]?.[i] !== undefined) m.walk[j][i] = false; };
  for (const p of m.props) {
    if (p.soft || p.npc) continue;
    if (p.block) { const [bx, by, bw, bh] = p.block; for (let j = by; j < by + bh; j++) for (let i = bx; i < bx + bw; i++) no(i, j); continue; }
    const [w, h] = dims(p);
    if (!S[p.k]) { no(Math.floor(p.x + w / 2), Math.floor(p.y + h - 0.4)); continue; }
    const rows = h > 2 ? 2 : 1;
    for (let j = h - rows; j < h; j++) for (let i = 0; i < w; i++) no(Math.floor(p.x) + i, Math.floor(p.y) + j);
  }
  if (m.fenced) { const [fx, fy, fw, fh] = m.fenced; for (let i = fx; i < fx + fw; i++) { m.walk[fy][i] = false; m.walk[fy + fh - 1][i] = false; } for (let j = fy; j < fy + fh; j++) { m.walk[j][fx] = false; m.walk[j][fx + fw - 1] = false; } }
  return m;
}

// ---------- terrain painter ----------
const COL = {
  deep: "#3d7cc4", water: "#4a93d6", water2: "#5aa5e2", foam: "#e9f6ff", foam2: "#bfe2fb",
  grass: "#7cc84a", grass2: "#6cb83e", grass3: "#93d75a", edge: "#4f9a35",
  cliff: "#8a6a52", cliff2: "#6b4f3d", cliff3: "#4f3a2e", rockHi: "#a8876a",
  path: "#ecc98e", path2: "#dcb274", pathEdge: "#c99a5e",
  soil: "#9b6a42", soil2: "#845733", soilEdge: "#6b4428", soilHi: "#b07c4f",
  plank: "#c98a52", plank2: "#a86e3c", plankEdge: "#7a4a22",
};
export function paintTerrain(m) {
  const W = m.W * T, H = m.H * T, c = document.createElement("canvas"); c.width = W; c.height = H + 8; const x = c.getContext("2d");
  const at = (g, i, j) => (j < 0 || i < 0 || j >= m.H || i >= m.W ? 0 : g[j][i]);
  const isLand = (v) => v === 1 || v === 2 || v === 4 || v === 5;
  // rounded shape test at pixel level for any tile class
  function inside(px, py, test) {
    const i = Math.floor(px / T), j = Math.floor(py / T), fx = px - i * T, fy = py - j * T, here = test(at(m.g, i, j));
    const R = 5;
    const qx = fx < T / 2 ? -1 : 1, qy = fy < T / 2 ? -1 : 1;
    const nx = test(at(m.g, i + qx, j)), ny = test(at(m.g, i, j + qy)), nd = test(at(m.g, i + qx, j + qy));
    const cx = qx < 0 ? R : T - 1 - R, cy = qy < 0 ? R : T - 1 - R;
    const inCorner = (qx < 0 ? fx < R : fx > T - 1 - R) && (qy < 0 ? fy < R : fy > T - 1 - R);
    if (here) { if (!nx && !ny && inCorner) return (fx - cx) ** 2 + (fy - cy) ** 2 <= R * R + 1; return true; }
    if (nx && ny && nd && inCorner) { const ccx = qx < 0 ? -0.5 : T - 0.5, ccy = qy < 0 ? -0.5 : T - 0.5; return (fx - ccx) ** 2 + (fy - ccy) ** 2 <= (R - 1) ** 2 + 1; }
    return false;
  }
  const L = new Uint8Array(W * (H + 8)), id = x.createImageData(W, H + 8), d = id.data;
  const put = (i, hex) => { const n = parseInt(hex.slice(1), 16); d[i * 4] = n >> 16; d[i * 4 + 1] = (n >> 8) & 255; d[i * 4 + 2] = n & 255; d[i * 4 + 3] = 255; };
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) L[py * W + px] = inside(px, py, isLand) ? 1 : 0;
  const land = (px, py) => px >= 0 && py >= 0 && px < W && py < H && L[py * W + px] === 1;
  const CL = 6;   // cliff height in pixels
  const cliffAt = (px, py) => !land(px, py) && [...Array(CL)].some((_, k) => land(px, py - 1 - k));
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // snowy peaks for mountain tiles: overlapping triangles, lit from the left, snow on the upper part
  const peaks = []; { let ps = 3; const pr = () => ((ps = (ps * 16807) % 2147483647) / 2147483647); for (let cx = -20; cx < W + 40; cx += 18 + pr() * 22) peaks.push({ cx, ty: -6 + pr() * 34, sl: 0.7 + pr() * 0.5 }); }
  const tileAt = (px, py) => at(m.g, Math.floor(px / T), Math.floor(py / T));
  const hash = (px, py) => (((px * 73856093) ^ (py * 19349663)) >>> 0) % 97;
  const footCache = new Map();
  const footOf = (px, py) => { const i = Math.floor(px / T); let j = Math.floor(py / T); const k = i + ":" + j; if (footCache.has(k)) return footCache.get(k); while (at(m.g, i, j) === 5) j++; footCache.set(k, j * T); return j * T; };
  function mountain(px, py) {
    const foot = footOf(px, py), CF = 14, down = foot - 1 - py;
    if (down < CF) { const k = CF - down, h = hash(px, py); return k <= 2 ? "#3e4458" : py % 5 === 0 ? "#575d72" : h < 8 ? "#858da3" : "#6b7288"; }
    const base = foot - CF; let best = null;
    for (const p of peaks) { const dy = py - p.ty; if (dy < 0) continue; const half = dy * p.sl; if (Math.abs(px - p.cx) <= half && (!best || p.ty > best.ty)) best = p; }
    if (!best) { const w = Math.sin(px * 0.035 + py * 0.02) * 6 + Math.sin(px * 0.011) * 9, band = Math.abs(py - 14 - w); return band < 2 ? "#7af0c0" : band < 5 ? "#3fbf8f" : band < 9 ? "#2f6f78" : hash(px, py) < 2 ? "#e8f0ff" : "#25305a"; }
    const dy = py - best.ty, half = dy * best.sl, lit = px <= best.cx, edge = Math.abs(Math.abs(px - best.cx) - half) < 1.1, h = hash(px, py);
    const snowline = (base - best.ty) * 0.5 + Math.sin(px * 0.55) * 2.5 + Math.sin(px * 0.19 + best.cx) * 4;
    if (dy < snowline) { if (edge) return "#9fb0c8"; return lit ? (Math.abs(px - best.cx) < 1.5 ? "#ffffff" : h < 6 ? "#e2ebf8" : "#f5f9ff") : (h < 6 ? "#b9c8de" : "#cdd9ec"); }
    if (edge) return "#3e4458";
    if (dy < snowline + 5 && h < 30) return lit ? "#e8eef8" : "#bcc8dc";   // ragged snow edge
    return lit ? (h < 10 ? "#a3abbf" : "#8d95ab") : (h < 10 ? "#545b70" : "#646b82");
  }
  for (let py = 0; py < H + 8; py++) for (let px = 0; px < W; px++) {
    const i = py * W + px;
    if (py < H && land(px, py)) {
      if (tileAt(px, py) === 5) { put(i, mountain(px, py)); continue; }
      const edge = !land(px - 1, py) || !land(px + 1, py) || !land(px, py - 1);
      const r = rnd(); put(i, edge ? COL.edge : r < 0.06 ? COL.grass2 : r < 0.1 ? COL.grass3 : COL.grass); continue;
    }
    if (cliffAt(px, py)) {
      let k = 1; while (k <= CL && !land(px, py - k)) k++;
      const side = !cliffAt(px - 1, py) && !land(px - 1, py) || !cliffAt(px + 1, py) && !land(px + 1, py);
      put(i, k === CL || side ? COL.cliff3 : k <= 1 ? COL.cliff2 : (px + py * 3) % 11 === 0 ? COL.rockHi : COL.cliff); continue;
    }
    // water: foam rim around land and cliffs, gentle bands elsewhere
    let near = 9; for (let r = 1; r <= 3 && near === 9; r++) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) if (land(px + a, py + b) || cliffAt(px + a, py + b)) { near = r; break; }
    put(i, near === 1 ? COL.foam : near === 2 ? COL.foam2 : (Math.floor(py / 3) + Math.floor(px / 23)) % 7 === 0 && (px + py) % 4 === 0 ? COL.water2 : COL.water);
  }
  // paths and soil, drawn over the grass with their own rounded edges
  const GOLD = m.gold;
  for (const [code, fillC, alt, edgeC] of [[2, GOLD ? "#f0cf6a" : COL.path, GOLD ? "#e3bd52" : COL.path2, GOLD ? "#a8781c" : COL.pathEdge], [4, COL.soil, COL.soil2, COL.soilEdge]]) {
    const test = (v) => v === code; const M = (px, py) => px >= 0 && py >= 0 && px < W && py < H && inside(px, py, test);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      if (!land(px, py) || !M(px, py)) continue;
      const edge = !M(px - 1, py) || !M(px + 1, py) || !M(px, py - 1) || !M(px, py + 1);
      const joint = GOLD && code === 2 && (py % 8 === 0 || (px + (Math.floor(py / 8) % 2) * 4) % 8 === 0);
      put(py * W + px, edge ? edgeC : joint ? "#c99a3a" : rnd() < 0.08 ? alt : fillC);
    }
  }
  x.putImageData(id, 0, 0);
  // dock planks
  for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) if (m.g[j][i] === 3) {
    const X = i * T, Y = j * T; x.fillStyle = COL.plank; x.fillRect(X, Y, T, T);
    for (let k = 0; k < 4; k++) { x.fillStyle = k % 2 ? COL.plank2 : COL.plank; x.fillRect(X, Y + k * 4, T, 3); x.fillStyle = COL.plankEdge; x.fillRect(X, Y + k * 4 + 3, T, 1); }
    if (at(m.g, i - 1, j) !== 3) { x.fillStyle = COL.plankEdge; x.fillRect(X, Y, 2, T); }
    if (at(m.g, i + 1, j) !== 3) { x.fillStyle = COL.plankEdge; x.fillRect(X + T - 2, Y, 2, T); }
    if (at(m.g, i, j + 1) !== 3 && !isLand(at(m.g, i, j + 1))) { x.fillStyle = COL.cliff3; x.fillRect(X, Y + T, T, 3); x.fillStyle = "#5a3a20"; x.fillRect(X + 1, Y + T, 3, 6); x.fillRect(X + T - 4, Y + T, 3, 6); }
  }
  // Bifröst: a rainbow bridge over the water
  { const cols = ["#ff5a5a", "#ff9f43", "#ffe14a", "#6fe06a", "#4ab8ff", "#5a7aff", "#b06aff"]; let x0 = 1e9, x1 = -1;
    for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) if (m.g[j][i] === 6) { x0 = Math.min(x0, i * T); x1 = Math.max(x1, i * T + T); }
    if (x1 > 0) for (let j = 0; j < m.H; j++) if (m.g[j].some((v) => v === 6)) {
      const Y = j * T, bw = (x1 - x0) - 4; x.fillStyle = "rgba(20,40,90,.35)"; x.fillRect(x0 + 3, Y + 4, x1 - x0, T);
      for (let b = 0; b < 7; b++) { x.fillStyle = cols[b]; x.fillRect(x0 + 2 + Math.round(b * bw / 7), Y, Math.ceil(bw / 7) + 1, T); }
      x.fillStyle = "rgba(255,255,255,.35)"; for (let b = 0; b < 7; b++) x.fillRect(x0 + 2 + Math.round(b * bw / 7), Y, 1, T);
      x.fillStyle = "#ffffff"; x.fillRect(x0, Y, 2, T); x.fillRect(x1 - 2, Y, 2, T); x.fillStyle = "rgba(255,255,255,.4)"; x.fillRect(x0 - 2, Y, 2, T); x.fillRect(x1, Y, 2, T);
    } }
  // field plots: each 2 x 2 tiles, furrows + a raised rim
  if (m.plots) for (let s = 0; s < 25; s++) {
    const X = (m.plots.x + (s % 5) * 2) * T, Y = (m.plots.y + Math.floor(s / 5) * 2) * T;
    x.fillStyle = COL.soilEdge; x.fillRect(X + 2, Y + 2, 28, 28); x.fillStyle = COL.soil; x.fillRect(X + 3, Y + 3, 26, 25);
    x.fillStyle = COL.soilHi; x.fillRect(X + 3, Y + 3, 26, 2);
    for (let k = 0; k < 4; k++) { x.fillStyle = COL.soil2; x.fillRect(X + 5, Y + 8 + k * 5, 22, 2); }
  }
  if (m.fenced) drawFence(x, ...m.fenced);
  return c;
}
function drawFence(x, fx, fy, fw, fh) {
  const post = (X, Y) => { x.fillStyle = "#5a3a20"; x.fillRect(X + 6, Y + 3, 5, 12); x.fillStyle = "#b8763f"; x.fillRect(X + 7, Y + 3, 3, 11); x.fillStyle = "#e3a86a"; x.fillRect(X + 7, Y + 3, 3, 2); };
  const rail = (X, Y, w) => { x.fillStyle = "#5a3a20"; x.fillRect(X, Y + 6, w, 4); x.fillStyle = "#c98a52"; x.fillRect(X, Y + 7, w, 2); };
  for (let i = fx; i < fx + fw; i++) { if (i === fx + Math.floor(fw / 2) - 1 || i === fx + Math.floor(fw / 2)) continue; rail(i * T, fy * T, T); rail(i * T, (fy + fh - 1) * T, T); }
  for (let j = fy; j < fy + fh; j++) { x.fillStyle = "#5a3a20"; x.fillRect(fx * T + 7, j * T, 4, T); x.fillRect((fx + fw - 1) * T + 7, j * T, 4, T); x.fillStyle = "#c98a52"; x.fillRect(fx * T + 8, j * T, 2, T); x.fillRect((fx + fw - 1) * T + 8, j * T, 2, T); }
  for (let i = fx; i < fx + fw; i += 2) { post(i * T, fy * T - 2); post(i * T, (fy + fh - 1) * T - 2); }
}

// ---------- pathfinding (A* on tiles, 8 directions without corner cutting) ----------
export function findPath(m, sx, sy, tx, ty) {
  const ok = (i, j) => m.walk[j]?.[i];
  let gx = Math.floor(tx), gy = Math.floor(ty);
  if (!ok(gx, gy)) { let best = null, bd = 1e9; for (let j = gy - 3; j <= gy + 3; j++) for (let i = gx - 3; i <= gx + 3; i++) if (ok(i, j)) { const dd = (i - tx) ** 2 + (j - ty) ** 2; if (dd < bd) { bd = dd; best = [i, j]; } } if (!best) return null; [gx, gy] = best; tx = gx + 0.5; ty = gy + 0.5; }
  const s = [Math.floor(sx), Math.floor(sy)], key = (i, j) => j * m.W + i, open = [[0, s[0], s[1]]], came = new Map(), cost = new Map([[key(...s), 0]]);
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]); const [, i, j] = open.shift();
    if (i === gx && j === gy) { const out = [[tx, ty]]; let k = key(i, j); while (came.has(k)) { k = came.get(k); out.unshift([(k % m.W) + 0.5, Math.floor(k / m.W) + 0.5]); } out.shift(); return smooth(m, [[sx, sy], ...out]); }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const ni = i + a, nj = j + b; if (!ok(ni, nj) || (a && b && (!ok(i + a, j) || !ok(i, j + b)))) continue;
      const nc = cost.get(key(i, j)) + (a && b ? 1.414 : 1);
      if (nc < (cost.get(key(ni, nj)) ?? 1e9)) { cost.set(key(ni, nj), nc); came.set(key(ni, nj), key(i, j)); open.push([nc + Math.hypot(gx - ni, gy - nj), ni, nj]); }
    }
    if (cost.size > 4000) break;
  }
  return null;
}
function clear(m, a, b) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; for (const [ox, oy] of [[-0.3, 0], [0.3, 0], [0, -0.2], [0, 0.3]]) if (!m.walk[Math.floor(y + oy)]?.[Math.floor(x + ox)]) return false; } return true; }
function smooth(m, pts) { const out = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(m, pts[i], pts[j])) j--; out.push(pts[j]); i = j; } out.shift(); return out; }

// ---------- the scene ----------
export function createScene(cv, map, opts = {}) {
  const X = cv.getContext("2d");
  const terrain = paintTerrain(map);
  const S0 = { cam: [map.spawn[0] * T, map.spawn[1] * T], Z: 3, base: 3, bias: opts.zoom || 0, hover: null, marker: null, fx: [], t0: performance.now() };
  const me = { x: map.spawn[0], y: map.spawn[1], dir: 0, avatar: opts.avatar ?? 0, hat: opts.hat || 0, pet: opts.pet || 0, name: opts.name || "", path: null, moving: false, onArrive: null, bubble: null, emote: null };
  const others = new Map();
  const pig = map.meadow ? { x: map.meadow[0] + 4, y: map.meadow[1] + 2, tx: null, ty: null, dir: 0, hearts: [] } : null;
  const PA = map.pigArea || [5, 7.5, 3, 3.5], homePig = opts.homePig ? { x: PA[0] + 1.5, y: PA[1] + 2, tx: PA[0] + 1.5, ty: PA[1] + 2, wait: 0, gold: true } : null;
  const keys = new Set();
  let field = opts.field || null, plotHover = -1;

  function size() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    S0.dpr = dpr; S0.base = Math.max(2, Math.min(4, Math.floor(Math.min(cv.width / (27 * T), cv.height / (15 * T)))));
    if (map.plots) S0.base = Math.max(2, Math.min(5, Math.floor(Math.min(cv.width / (28 * T), cv.height / (19 * T)))));   // the whole island of Midgard fits on screen
    applyZoom();
  }
  // zoom: the player's own steps on top of the size that fits the screen (wheel, pinch, + / - buttons)
  function applyZoom() { const lo = 1 - S0.base, hi = 6 - S0.base; S0.bias = Math.max(lo, Math.min(hi, S0.bias)); S0.Z = S0.base + S0.bias; opts.onZoom?.(S0.Z, S0.bias, lo, hi); }
  function zoomBy(d) { const before = S0.Z; S0.bias += d; applyZoom(); return S0.Z !== before; }
  size(); const ro = new ResizeObserver(size); ro.observe(cv);

  const view = () => {
    const vw = cv.width / S0.Z, vh = cv.height / S0.Z, MW = map.W * T, MH = map.H * T + 8;
    const overview = map.plots && S0.bias <= 0;   // on the Field: the whole farm, or follow the farmer when zoomed in
    let cx = overview ? (map.plots.x + 5) * T : me.x * T, cy = overview ? (map.plots.y + 6) * T : me.y * T;
    cx = MW <= vw ? MW / 2 : Math.max(vw / 2, Math.min(MW - vw / 2, cx)); cy = MH <= vh ? MH / 2 : Math.max(vh / 2, Math.min(MH - vh / 2, cy));
    S0.cam[0] += (cx - S0.cam[0]) * 0.18; S0.cam[1] += (cy - S0.cam[1]) * 0.18;
    return { ox: Math.round(S0.cam[0] - vw / 2), oy: Math.round(S0.cam[1] - vh / 2), vw, vh };
  };
  const toWorld = (ev) => { const r = cv.getBoundingClientRect(), v = view(); return [((ev.clientX - r.left) * S0.dpr / S0.Z + v.ox) / T, ((ev.clientY - r.top) * S0.dpr / S0.Z + v.oy) / T]; };
  const propAt = (wx, wy) => {
    for (const p of [...map.props].reverse()) {
      if (!p.act) continue; const [w, h] = dims(p);
      if (wx >= p.x && wx <= p.x + w && wy >= p.y && wy <= p.y + h) return p;
    }
    return null;
  };
  const plotAt = (wx, wy) => { if (!map.plots) return -1; const i = Math.floor((wx - map.plots.x) / 2), j = Math.floor((wy - map.plots.y) / 2); return i >= 0 && j >= 0 && i < 5 && j < 5 ? j * 5 + i : -1; };

  function walkTo(tx, ty, onArrive) {
    const p = findPath(map, me.x, me.y, tx, ty); if (!p) return false;
    if (!p.length) { me.path = null; onArrive?.(); return true; }   // already standing there
    me.path = p; me.onArrive = onArrive || null; S0.marker = { x: p.at(-1)[0], y: p.at(-1)[1], t: performance.now() }; return true;
  }
  // every listener is tied to this scene: destroy() removes them all, so an old scene can never react again
  const ac = new AbortController(), on = { signal: ac.signal };
  cv.addEventListener("pointermove", (e) => {
    const [wx, wy] = toWorld(e); const p = propAt(wx, wy); plotHover = plotAt(wx, wy);
    const nearPig = pig && Math.hypot(pig.x - wx, pig.y - 0.3 - wy) < 0.8;
    S0.hover = p; cv.style.cursor = p || nearPig || plotHover >= 0 ? "pointer" : "default";
  }, on);
  cv.addEventListener("pointerleave", () => { S0.hover = null; plotHover = -1; }, on);
  let wheelAt = 0;
  cv.addEventListener("wheel", (e) => { e.preventDefault(); const t = performance.now(); if (t - wheelAt < 140 || !e.deltaY) return; wheelAt = t; zoomBy(e.deltaY < 0 ? 1 : -1); }, { ...on, passive: false });
  const touches = new Map(); let pinch0 = 0, pinched = 0;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener("pointerdown", (e) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2) pinch0 = spread(); }, on);
  cv.addEventListener("pointermove", (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2 && pinch0) { const d = spread(); if (d / pinch0 > 1.18) { zoomBy(1); pinch0 = d; pinched = performance.now(); } else if (d / pinch0 < 0.85) { zoomBy(-1); pinch0 = d; pinched = performance.now(); } } }, on);
  for (const ev of ["pointerup", "pointercancel"]) cv.addEventListener(ev, (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; }, on);
  const onSerpent = (wx, wy) => { const sp = map.serpent; if (!sp || map.g[Math.floor(wy)]?.[Math.floor(wx)] !== 0) return false; const rho = Math.hypot((wx - sp.cx) / sp.rx, (wy - sp.cy) / sp.ry); return Math.abs(rho - 1) * Math.min(sp.rx, sp.ry) < 1.1; };
  cv.addEventListener("click", (e) => {
    if (performance.now() - pinched < 400) return;
    const [wx, wy] = toWorld(e);
    for (const o of others.values()) if (!o.hidden && Math.hypot(o.x - wx, o.y - 0.45 - wy) < 0.6) { opts.onPlayer?.(o.id); return; }
    const s = plotAt(wx, wy); if (s >= 0) { opts.onPlot?.(s); const t = [map.plots.x + (s % 5) * 2 + 1, map.plots.y + Math.floor(s / 5) * 2 + 2.3]; walkTo(t[0], Math.min(t[1], map.plots.y + 10.6)); return; }
    if (onSerpent(wx, wy)) { opts.onAction?.("jormungandr"); return; }
    if (pig && Math.hypot(pig.x - wx, pig.y - 0.3 - wy) < 0.8) { walkTo(pig.x - 1, pig.y + 0.2, () => opts.onPet?.()); return; }
    if (homePig && Math.hypot(homePig.x - wx, homePig.y - 0.3 - wy) < 0.8) { opts.onAction?.("boar"); return; }
    const p = propAt(wx, wy);
    if (p) { if (!p.door) return opts.onAction?.(p.act); const near = Math.hypot(me.x - p.door[0], me.y - p.door[1]) < 1.3; if (near) opts.onAction?.(p.act); else walkTo(p.door[0], p.door[1], () => opts.onAction?.(p.act)); return; }
    if (map.dockAt && Math.hypot(wx - map.dockAt[0], wy - map.dockAt[1]) < 1.6) { walkTo(map.dockAt[0], map.dockAt[1] - 0.3, () => opts.onAction?.("sail")); return; }
    walkTo(wx, wy);
  }, on);
  const kd = (e) => { if (e.target.closest?.("input,textarea")) return; const k = e.key.toLowerCase(); if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) { keys.add(k); me.path = null; e.preventDefault(); } };
  const ku = (e) => keys.delete(e.key.toLowerCase());
  addEventListener("keydown", kd, on); addEventListener("keyup", ku, on); addEventListener("blur", () => keys.clear(), on);

  // ---------- update ----------
  let last = performance.now(), sentAt = 0, lastSent = "";
  function update(dt) {
    const sp = 4.2 * dt; let mx = 0, my = 0;
    if (keys.size && !map.plots) {
      if (keys.has("w") || keys.has("arrowup")) my -= 1; if (keys.has("s") || keys.has("arrowdown")) my += 1;
      if (keys.has("a") || keys.has("arrowleft")) mx -= 1; if (keys.has("d") || keys.has("arrowright")) mx += 1;
      const n = Math.hypot(mx, my) || 1; mx = (mx / n) * sp; my = (my / n) * sp;
      if (map.walk[Math.floor(me.y)]?.[Math.floor(me.x + mx + Math.sign(mx) * 0.3)]) me.x += mx;
      if (map.walk[Math.floor(me.y + my + (my > 0 ? 0.3 : -0.1))]?.[Math.floor(me.x)]) me.y += my;
    } else if (me.path?.length) {
      const [tx, ty] = me.path[0], dx = tx - me.x, dy = ty - me.y, d = Math.hypot(dx, dy);
      if (d <= sp) { me.x = tx; me.y = ty; me.path.shift(); if (!me.path.length) { me.path = null; S0.marker = null; const f = me.onArrive; me.onArrive = null; f?.(); } }
      else { mx = (dx / d) * sp; my = (dy / d) * sp; me.x += mx; me.y += my; }
    }
    me.moving = !!(mx || my); if (me.moving) me.dir = Math.abs(mx) > Math.abs(my) ? (mx < 0 ? 2 : 3) : (my < 0 ? 1 : 0);
    const now = performance.now(), sig = `${me.x.toFixed(2)},${me.y.toFixed(2)},${me.dir}`;
    if (opts.onMove && sig !== lastSent && now - sentAt > 110) { sentAt = now; lastSent = sig; opts.onMove(me.x, me.y, me.dir); }
    for (const o of others.values()) { const dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy); o.moving = d > 0.02; if (d > 6) { o.x = o.tx; o.y = o.ty; } else if (o.moving) { const k = Math.min(1, (5 * dt) / d); o.x += dx * k; o.y += dy * k; } }
    if (pig && pig.tx != null) { const dx = pig.tx - pig.x, dy = pig.ty - pig.y, d = Math.hypot(dx, dy); pig.moving = d > 0.05; if (pig.moving) { const k = Math.min(1, (1.2 * dt) / d); pig.x += dx * k; pig.y += dy * k; pig.dir = dx < 0 ? 2 : 3; } }
    if (homePig) { const dx = homePig.tx - homePig.x, dy = homePig.ty - homePig.y, d = Math.hypot(dx, dy); homePig.moving = d > 0.05; if (homePig.moving) { const k = Math.min(1, (1 * dt) / d); homePig.x += dx * k; homePig.y += dy * k; homePig.dir = dx < 0 ? 2 : 3; } else if ((homePig.wait -= dt) < 0) { homePig.wait = 2 + Math.random() * 4; homePig.tx = PA[0] + Math.random() * PA[2]; homePig.ty = PA[1] + Math.random() * PA[3]; } }
    for (const c of [me, ...others.values()]) {
      if (!c.pet) continue;
      const off = [[0.85, -0.15], [0.85, 0.55], [0.95, 0.2], [-0.95, 0.2]][c.dir] || [0.9, 0.2];
      if (c.petX == null || Math.hypot(c.petX - c.x, c.petY - c.y) > 6) { c.petX = c.x + off[0]; c.petY = c.y + off[1]; }
      const tx = c.x + off[0], ty = c.y + off[1], k = Math.min(1, dt * 3.2), vx = (tx - c.petX) * k;
      c.petMoving = Math.hypot(tx - c.petX, ty - c.petY) > 0.08; if (Math.abs(vx) > 0.002) c.petFace = vx < 0 ? -1 : 1;
      c.petX += vx; c.petY += (ty - c.petY) * k;
    }
    S0.fx = S0.fx.filter((f) => now - f.t < f.life);
  }

  // ---------- draw ----------
  const sprite = (k, px, py) => { if (CUSTOM[k]) return X.drawImage(CUSTOM[k](), Math.round(px), Math.round(py)); const [sh, sx, sy, w, h] = S[k], im = IMG[sh]; if (im) X.drawImage(im, sx * T, sy * T, w * T, h * T, Math.round(px), Math.round(py), w * T, h * T); };
  function drawChar(c, ox, oy, t) {
    const im = IMG["c" + (c.avatar % AVATARS)], px = Math.round(c.x * T - 8 - ox), py = Math.round(c.y * T - 14 - oy);
    if (IMG.shadow) X.drawImage(IMG.shadow, px, py + 3);
    const fr = c.moving ? Math.floor(t / 140) % 4 : 0; if (im) X.drawImage(im, c.dir * 16, fr * 16, 16, 16, px, py, 16, 16);
    const h = hat(c.hat); if (h) X.drawImage(h, px - 1, py - 6 + (c.moving && fr % 2 ? 1 : 0));
  }
  function drawNpc(p, ox, oy, t) {
    const im = IMG[p.k], px = Math.round(p.x * T - ox), py = Math.round(p.y * T - oy + (Math.floor(t / 600) % 2)); if (IMG.shadow) X.drawImage(IMG.shadow, px, Math.round(p.y * T - oy) + 3);
    if (im) X.drawImage(im, 0, 0, 16, 16, px, py, 16, 16);
  }
  function flame(px, py, t, k) {   // a flickering brazier flame, drawn pixel by pixel
    const f = Math.floor(t / 90 + k * 3);
    const shape = [[0, 0, "#fff6c8"], [-1, 1, "#ffd24a"], [1, 1, "#ffd24a"], [0, 1, "#fff1a8"], [-2, 2, "#ff8a2a"], [-1, 2, "#ffb547"], [0, 2, "#ffd24a"], [1, 2, "#ffb547"], [2, 2, "#ff8a2a"], [-2, 3, "#e5482f"], [-1, 3, "#ff8a2a"], [0, 3, "#ffb547"], [1, 3, "#ff8a2a"], [2, 3, "#e5482f"]];
    for (const [dx, dy, c] of shape) { const j = (dx + f) % 3 === 0 && dy < 2 ? -1 : 0; X.fillStyle = c; X.fillRect(px + dx, py + dy + j - 4, 1, 1); }
    if (f % 4 === 0) { X.fillStyle = "#ffd24a"; X.fillRect(px + ((f >> 2) % 3) - 1, py - 7, 1, 1); }
  }
  // Jörmungandr: a ring of segments round the island, swimming slowly; humps rise and sink, the head bites the tail
  function drawSerpent(sp, v, t) {
    const phase = (t / 240000) * Math.PI * 2, gap = 0.16, N = 190, at = (a, wob) => [(sp.cx + Math.cos(a) * (sp.rx + wob)) * T - v.ox, (sp.cy + Math.sin(a) * (sp.ry + wob)) * T - v.oy];
    const head = phase;
    for (let i = N; i >= 1; i--) {
      const a = head - (i / N) * (Math.PI * 2 - gap), wob = Math.sin(a * 5 + t / 900) * 0.18, [px, py] = at(a, wob);
      const tail = i / N > 0.86 ? 1 - (i / N - 0.86) / 0.14 : 1, d = Math.max(5, Math.round(13 * tail)), up = Math.sin(a * 7 - t / 1100);
      if (up < -0.15) { X.fillStyle = "rgba(16,60,70,.35)"; X.fillRect(Math.round(px - d / 2), Math.round(py - 1), d, 3); continue; }   // under water: a dark shadow
      const lift = Math.round(Math.max(0, up) * 3); X.drawImage(serpentSegment(d), Math.round(px - d / 2 - 1), Math.round(py - d / 2 - 1 - lift));
      if (i % 4 === 0 && d >= 10 && up > 0.25) X.drawImage(serpentFin(), Math.round(px - 3), Math.round(py - d / 2 - 6 - lift));
      if (up > -0.15 && up < 0.05 && i % 2 === 0) { X.fillStyle = "rgba(255,255,255,.8)"; X.fillRect(Math.round(px - 4), Math.round(py + d / 2 - 1), 8, 2); }   // foam where it meets the water
    }
    const [hx, hy] = at(head, Math.sin(head * 5 + t / 900) * 0.18), dir = Math.atan2(Math.cos(head) * sp.ry, -Math.sin(head) * sp.rx), hs = serpentHead(dir);
    X.drawImage(hs, Math.round(hx - hs.width / 2), Math.round(hy - hs.height / 2 - 2));
  }
  // Yggdrasil overhead: boughs at the top corners that sway, leaves drifting down (Field only)
  const leaves = Array.from({ length: 9 }, (_, k) => ({ x: Math.random(), y: Math.random(), s: 0.25 + Math.random() * 0.5, k }));
  function drawCanopy(t) {
    // sized to the screen, not to the zoom: the boughs frame the view, they never cover it
    const Z = Math.max(2, Math.round(cv.height / 300)), sw = Math.sin(t / 1600) * 6 * Z;
    for (const [cx, flip, k] of [[-30 * Z, 1, 0], [cv.width + 30 * Z, -1, 1]]) {
      const im = canopyCluster(k); X.save(); X.translate(cx + sw * (k ? -1 : 1), -16 * Z); X.scale(flip * Z * 1.6, Z * 1.6); X.globalAlpha = 0.94; X.drawImage(im, 0, 0); X.restore();
    }
    X.globalAlpha = 1;
    for (const l of leaves) { l.y += l.s * 0.0016; if (l.y > 1.05) { l.y = -0.05; l.x = Math.random(); } const lx = (l.x + Math.sin(t / 1300 + l.k) * 0.02) * cv.width, ly = l.y * cv.height, im = leaf(l.k); X.drawImage(im, Math.round(lx), Math.round(ly), im.width * Z, im.height * Z); }
  }
  function drawPet(c, ox, oy, t) {
    const fly = c.pet === 3, im = pet(c.pet, c.petMoving || fly ? Math.floor(t / (fly ? 160 : 200)) % 2 : 0); if (!im) return;
    const px = Math.round(c.petX * T - 7 - ox), py = Math.round(c.petY * T - 11 - oy - (fly ? 12 + Math.sin(t / 300) * 2 : 0));
    if (IMG.shadow && !fly) X.drawImage(IMG.shadow, px - 1, py + 3, 14, 10);
    if ((c.petFace || 1) < 0) { X.save(); X.translate(px + 14, py); X.scale(-1, 1); X.drawImage(im, 0, 0); X.restore(); } else X.drawImage(im, px, py);
  }
  function drawPig(p, ox, oy, t, gold) {
    const im = IMG.pig, px = Math.round(p.x * T - 8 - ox), py = Math.round(p.y * T - 13 - oy); if (!im) return;
    if (IMG.shadow) X.drawImage(IMG.shadow, px, py + 2);
    const fr = p.moving ? Math.floor(t / 200) % 2 : Math.floor(t / 900) % 2, fw = im.width / 2;
    X.save(); if (gold) X.filter = "sepia(1) saturate(3.2) hue-rotate(-12deg) brightness(1.15)";
    if (p.dir === 2) { X.translate(px + 16, py); X.scale(-1, 1); X.drawImage(im, fr * fw, 0, fw, im.height, 0, 0, 16, 16); } else X.drawImage(im, fr * fw, 0, fw, im.height, px, py, 16, 16);
    X.restore();
  }
  // ---------- weather (Field only): rain, Fimbulwinter snow, Thor's storm with lightning ----------
  let weather = "clear", flags = {};
  const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
  function drawWeather(t) {
    const W = cv.width, H = cv.height, D = S0.dpr;
    if (weather === "storm") { X.fillStyle = "rgba(18,22,48,.42)"; X.fillRect(0, 0, W, H); }
    if (weather === "snow") { X.fillStyle = "rgba(205,225,255,.20)"; X.fillRect(0, 0, W, H); }
    if (weather === "rain" || weather === "storm") {
      const n = weather === "storm" ? 220 : 120, len = (weather === "storm" ? 16 : 11) * D;
      X.strokeStyle = weather === "storm" ? "rgba(200,215,255,.55)" : "rgba(210,230,255,.45)"; X.lineWidth = Math.max(1, D); X.beginPath();
      for (let k = 0; k < n; k++) { const sp = 0.7 + hash(k) * 0.5, y = ((hash(k + 999) * (H + 60) + t * sp * (weather === "storm" ? 1.25 : 0.95)) % (H + 60)) - 30, x = (((hash(k + 7) * W - t * 0.16 * sp) % W) + W) % W; X.moveTo(x, y); X.lineTo(x - len * 0.25, y + len); }
      X.stroke();
    }
    if (weather === "snow") {
      for (let k = 0; k < 240; k++) { const sp = 0.3 + hash(k) * 0.5, y = (hash(k + 31) * (H + 20) + t * 0.06 * sp * 1.6) % (H + 20) - 10, x = (((hash(k + 77) * W + Math.sin(t / 1100 + k) * 18 * D) % W) + W) % W, r = (hash(k + 5) < 0.25 ? 4 : hash(k + 5) < 0.6 ? 3 : 2) * D;
        X.fillStyle = "rgba(255,255,255,.88)"; X.fillRect(Math.round(x), Math.round(y), r, r); }
    }
    if (weather === "storm") {   // a bolt every few seconds: a flash over the whole sky and a forked line of light
      const cyc = Math.floor(t / 6500), ph = window.__mhBolt ? 80 : t % 6500;
      if ((hash(cyc) > 0.3 || window.__mhBolt) && ph < 900) {
        // two flickers, like real lightning: a bright flash, a short dark gap, a second weaker flash
        const a = ph < 260 ? 1 - ph / 520 : ph < 360 ? 0.1 : Math.max(0, 0.6 * (1 - (ph - 360) / 540)); X.fillStyle = `rgba(255,255,240,${0.45 * a})`; X.fillRect(0, 0, W, H);
        if (ph < 260 || (ph > 360 && ph < 560)) { X.strokeStyle = `rgba(255,250,210,${a})`; X.lineWidth = 3 * D; X.beginPath(); let x = (0.15 + hash(cyc + 3) * 0.7) * W, y = 0; X.moveTo(x, y);
          for (let i = 1; i <= 9; i++) { x += (hash(cyc * 31 + i) - 0.5) * 60 * D; y = (i / 9) * H * 0.55; X.lineTo(x, y); } X.stroke(); }
      }
    }
  }
  let alive = true;
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; update(dt);
    const v = view(), t = now - S0.t0;
    X.setTransform(1, 0, 0, 1, 0, 0); X.imageSmoothingEnabled = false; X.fillStyle = COL.water; X.fillRect(0, 0, cv.width, cv.height);
    X.setTransform(S0.Z, 0, 0, S0.Z, 0, 0); X.imageSmoothingEnabled = false;
    X.drawImage(terrain, -v.ox, -v.oy);
    // water glints
    for (let k = 0; k < 40; k++) { const gx = ((k * 97) % (map.W * T)), gy = ((k * 53) % (map.H * T)); const ti = Math.floor(gx / T), tj = Math.floor(gy / T); if (map.g[tj]?.[ti] !== 0) continue; const ph = Math.sin(t / 700 + k); if (ph > 0.3) { X.fillStyle = "rgba(233,246,255,.75)"; X.fillRect(gx - v.ox + Math.round(ph * 2), gy - v.oy, 4, 1); } }
    if (map.serpent) drawSerpent(map.serpent, v, t);
    // the longship at the dock, the shimmer on the Bifröst
    if (map.boat && map.dockAt) X.drawImage(drakkar(), Math.round(map.dockAt[0] * T + 14 - v.ox), Math.round(map.dockAt[1] * T - 34 + Math.sin(t / 600) * 1.5 - v.oy));
    if (map.gold) for (let k = 0; k < 14; k++) { const j = 30 + ((k * 7 + Math.floor(t / 120)) % 64) / 16, i = 22 + (k * 5 % 3) + ((k * 13) % 16) / 16; X.fillStyle = k % 2 ? "rgba(255,255,255,.9)" : "rgba(255,246,200,.8)"; X.fillRect(Math.round(i * T - v.ox), Math.round(j * T - v.oy), 1, 2); }
    // crops in the field
    if (map.plots && field) for (const s of field.plot) {
      const X0 = (map.plots.x + (s.slot % 5) * 2) * T - v.ox, Y0 = (map.plots.y + Math.floor(s.slot / 5) * 2) * T - v.oy, p = field.progress(s);
      const sp = p >= 1 ? crop(s.crop) : stage(p < 0.34 ? 0 : p < 0.67 ? 1 : 2), bob = p >= 1 ? Math.round(Math.sin(t / 400 + s.slot) * 0.8) : 0;
      X.drawImage(sp, X0, Y0 - 5 + bob, 32, 32);
      if (p >= 1 && Math.floor(t / 300 + s.slot) % 5 === 0) X.drawImage(sparkle(), X0 + 24, Y0 - 2);
    }
    if (map.plots && plotHover >= 0) { const X0 = (map.plots.x + (plotHover % 5) * 2) * T - v.ox, Y0 = (map.plots.y + Math.floor(plotHover / 5) * 2) * T - v.oy; X.fillStyle = "rgba(255,248,200,.28)"; X.fillRect(X0 + 3, Y0 + 3, 26, 25); X.strokeStyle = "#fff8ec"; X.lineWidth = 1; X.strokeRect(X0 + 2.5, Y0 + 2.5, 27, 26); }
    if (S0.marker) { const a = (now - S0.marker.t) / 600; X.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(a * 3)); X.drawImage(marker(), Math.round(S0.marker.x * T - 4.5 - v.ox), Math.round(S0.marker.y * T - 3 - v.oy)); X.globalAlpha = 1; }
    // y-sorted world objects
    const items = [];
    for (const p of map.props) { const h = dims(p)[1]; items.push([p.y + h - (p.soft ? 0.9 : 0.2), () => (p.npc ? drawNpc(p, v.ox, v.oy, t) : sprite(p.k, p.x * T - v.ox, p.y * T - v.oy))]); }
    if (pig) items.push([pig.y, () => drawPig(pig, v.ox, v.oy, t)]);
    if (homePig) items.push([homePig.y, () => drawPig(homePig, v.ox, v.oy, t, true)]);
    for (const o of others.values()) { items.push([o.y, () => drawChar(o, v.ox, v.oy, t)]); if (o.pet && o.petX != null) items.push([o.petY, () => drawPet(o, v.ox, v.oy, t)]); }
    if (!opts.noMe && me.pet && me.petX != null) items.push([me.petY, () => drawPet(me, v.ox, v.oy, t)]);
    if (!opts.noMe) items.push([me.y, () => drawChar(me, v.ox, v.oy, t)]);
    items.sort((a, b) => a[0] - b[0]).forEach((i) => i[1]());
    for (const p of map.props) if (p.k === "perch") for (let r = 0; r < 2; r++) {   // Huginn and Muninn: sit, look round, now and then a flap
      const c = Math.floor(t / 1700 + r * 3), f = hash(c * 7 + r) < 0.18 ? 2 : hash(c * 11 + r) < 0.45 ? 1 : 0;
      const rx = Math.round(p.x * T + (r ? 10 : -6) - v.ox), ry = Math.round(p.y * T - 3 - v.oy - (f === 2 ? 1 : 0));
      if (r) { X.save(); X.translate(rx + 12, ry); X.scale(-1, 1); X.drawImage(ravenSit(f), 0, 0); X.restore(); } else X.drawImage(ravenSit(f), rx, ry);   // Muninn faces Huginn
    }
    for (const p of map.props) if (p.k === "kegs" && flags.brew === "brewing") for (let k = 0; k < 4; k++) {
      const ph = ((t / 1400 + k * 0.27) % 1), bx = p.x * T + 13 + Math.sin(ph * 9 + k) * 3 - v.ox, by = p.y * T + 2 - ph * 18 - v.oy;
      X.globalAlpha = 1 - ph; X.fillStyle = k % 2 ? "#fff4dc" : "#f2d27a"; X.fillRect(Math.round(bx), Math.round(by), 2, 2); X.globalAlpha = 1;
    }
    for (const p of map.props) if (p.k === "brazier") flame(Math.round(p.x * T + 7 - v.ox), Math.round(p.y * T + 6 - v.oy), t, p.x);
    if (map.ravens) for (let r = 0; r < 2; r++) { const a = t / 2600 + r * Math.PI, rx = map.ravens[0] * T + Math.cos(a) * 70, ry = map.ravens[1] * T + Math.sin(a) * 26 - 20; X.drawImage(raven(Math.floor(t / 160 + r) % 2), Math.round(rx - v.ox), Math.round(ry - v.oy)); }
    if (map.props.some((p) => p.k === "well")) { const w = map.props.find((p) => p.k === "well"); if (Math.floor(t / 250) % 4 === 0) X.drawImage(sparkle(), Math.round(w.x * T + 12 - v.ox), Math.round(w.y * T + 4 - v.oy)); }
    // floating effects (hearts, coins)
    for (const f of S0.fx) { const a = (now - f.t) / f.life; X.globalAlpha = 1 - a; X.drawImage(f.kind === "coin" ? coin() : heart(), Math.round(f.x * T - 4 - v.ox + Math.sin(a * 6) * 2), Math.round(f.y * T - 24 - a * 18 - v.oy)); X.globalAlpha = 1; }
    // day and night follow the player's own clock: warm dusk, blue night with glowing braziers and fireflies
    X.setTransform(1, 0, 0, 1, 0, 0);
    { const d = new Date(), h = window.__mhHour ?? d.getHours() + d.getMinutes() / 60;
      const night = h >= 20 || h < 5 ? 1 : h >= 18 ? (h - 18) / 2 : h < 7 ? (7 - h) / 2 : 0, dusk = h >= 16.5 && h < 20 ? Math.sin(((h - 16.5) / 3.5) * Math.PI) : 0;
      if (dusk > 0) { X.fillStyle = `rgba(255,140,60,${0.13 * dusk})`; X.fillRect(0, 0, cv.width, cv.height); }
      if (night > 0) {
        X.fillStyle = `rgba(14,22,66,${0.42 * night})`; X.fillRect(0, 0, cv.width, cv.height);
        X.globalCompositeOperation = "lighter";
        const glowAt = (wx, wy, r, c) => { const gx = (wx * T - v.ox) * S0.Z, gy = (wy * T - v.oy) * S0.Z, R2 = r * S0.Z, g = X.createRadialGradient(gx, gy, 0, gx, gy, R2); g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)"); X.fillStyle = g; X.fillRect(gx - R2, gy - R2, R2 * 2, R2 * 2); };
        for (const p of map.props) if (p.k === "brazier") glowAt(p.x + 0.45, p.y + 0.2, 46, `rgba(255,150,60,${0.45 * night})`);
        if (map.props.some((p) => p.k === "valhalla")) { const vh = map.props.find((p) => p.k === "valhalla"); glowAt(vh.x + 3, vh.y + 4.3, 40, `rgba(255,200,90,${0.35 * night})`); }
        for (let k = 0; k < 18; k++) { const fx = ((k * 211) % (map.W * T)) + Math.sin(t / 1300 + k) * 10, fy = ((k * 137) % (map.H * T)) + Math.cos(t / 1700 + k * 2) * 8; if (map.g[Math.floor(fy / T)]?.[Math.floor(fx / T)] !== 1) continue; const a = 0.5 + 0.5 * Math.sin(t / 400 + k * 1.7); glowAt(fx / T, fy / T, 7, `rgba(214,255,90,${0.55 * a * night})`); }
        X.globalCompositeOperation = "source-over";
      } }
    if (map.plots && weather !== "clear") drawWeather(t);
    if (map.canopy) { X.imageSmoothingEnabled = false; drawCanopy(t); }
    const Z = S0.Z, sx = (wx) => (wx * T - v.ox) * Z, sy = (wy) => (wy * T - v.oy) * Z, D = S0.dpr;
    for (const p of map.props) if (p.label && (S0.hover === p || opts.labels !== false)) {
      const w = dims(p)[0]; tag(sx(p.x + w / 2), sy(p.y) - 6 * D, p.label, S0.hover === p ? "#ffb547" : "#fff8ec", S0.hover === p ? "#4a2a10" : "#4a3a5a", 12 * D);
    }
    for (const p of map.props) {
      const w = dims(p)[0], bounce = Math.round(Math.abs(Math.sin(t / 300)) * 3 * D);
      if (p.k === "perch" && flags.ravens) pill(sx(p.x + w / 2), sy(p.y) - 26 * D - bounce, flags.ravens, "#ffb547", "#4a2a10", 11 * D);
      if (p.k === "kegs" && flags.brew === "ready") pill(sx(p.x + w / 2), sy(p.y) - 26 * D - bounce, "Mead ready!", "#66c860", "#fff", 11 * D);
    }
    if (map.dockAt) tag(sx(map.dockAt[0] + 2), sy(map.dockAt[1]) - 26 * D, opts.dockLabel || "Dock", "#fff8ec", "#4a3a5a", 12 * D);
    const people = [...others.values()]; if (!opts.noMe) people.push(me);
    for (const c of people) {
      if (opts.showNames !== false || c === me) tag(sx(c.x), sy(c.y) - 19 * Z, c.name, c === me ? "#ffb547" : "rgba(255,248,236,.92)", "#3b2a4a", 11 * D);
      if (c.bubble && now - c.bubble.t < 6000) bubble(sx(c.x), sy(c.y) - 19 * Z - 18 * D, c.bubble.text, D);
      if (c.greet && now - c.greet.t < 2400) {
        const a = Math.min(1, (now - c.greet.t) / 180), im = greetIcon(c.greet.kind), s2 = Z * (0.7 + 0.3 * a), up = (c.bubble && now - c.bubble.t < 6000) ? 18 * D + 30 * Z : 0;
        const bx = sx(c.x), by = sy(c.y) - 19 * Z - 24 * Z * a - up, r = 9 * s2;
        X.fillStyle = "#fff8ec"; X.beginPath(); X.arc(bx, by, r, 0, Math.PI * 2); X.fill(); X.strokeStyle = "#3b2a4a"; X.lineWidth = Math.max(1, Z * 0.6); X.stroke();
        X.imageSmoothingEnabled = false; X.drawImage(im, bx - 6 * s2, by - 6 * s2, 12 * s2, 12 * s2);
      }
      if (c.emote && now - c.emote.t < 2200 && IMG["e" + c.emote.e]) { X.imageSmoothingEnabled = false; const im = IMG["e" + c.emote.e], s = 2 * Z / 2 * 1.5; const up = c.bubble && now - c.bubble.t < 6000; X.drawImage(im, sx(c.x) + (up ? 10 * Z : -im.width * s / 2), sy(c.y) - (up ? 12 : 19) * Z - (im.height + 8) * s, im.width * s, im.height * s); }
    }
    if (map.plots && field) for (const s of field.plot) {
      const p = field.progress(s), cx = sx(map.plots.x + (s.slot % 5) * 2 + 1), cy = sy(map.plots.y + Math.floor(s.slot / 5) * 2 + 2) - 4 * D;
      pill(cx, cy, p >= 1 ? "Ready" : field.left(s), p >= 1 ? "#66c860" : "rgba(43,31,62,.82)", "#fff", 10 * D);
    }
    requestAnimationFrame(frame);
  }
  function tag(x, y, text, bg, fg, fs) { if (!text) return; X.font = `700 ${fs}px Fredoka, Nunito, sans-serif`; const w = X.measureText(text).width + fs; x = Math.min(cv.width - w / 2 - 4, Math.max(w / 2 + 4, x)); /* labels never run off the screen */ X.fillStyle = "rgba(20,12,3,.22)"; round(x - w / 2, y - fs + 2, w, fs * 1.5, fs * 0.75); X.fill(); X.fillStyle = bg; round(x - w / 2, y - fs, w, fs * 1.5, fs * 0.75); X.fill(); X.fillStyle = fg; X.textAlign = "center"; X.textBaseline = "middle"; X.fillText(text, x, y - fs + fs * 0.76); }
  function pill(x, y, text, bg, fg, fs) { X.font = `700 ${fs}px Fredoka, Nunito, sans-serif`; const w = X.measureText(text).width + fs * 1.2; X.fillStyle = bg; round(x - w / 2, y - fs * 0.75, w, fs * 1.5, fs * 0.75); X.fill(); X.fillStyle = fg; X.textAlign = "center"; X.textBaseline = "middle"; X.fillText(text, x, y + 1); }
  function bubble(x, y, text, D) {
    const fs = 12 * D; X.font = `600 ${fs}px Nunito, sans-serif`; const words = text.split(" "), lines = []; let cur = "";
    for (const w of words) { if (X.measureText(cur + " " + w).width > 170 * D && cur) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; } lines.push(cur);
    const w = Math.max(...lines.map((l) => X.measureText(l).width)) + 16 * D, h = lines.length * fs * 1.3 + 10 * D;
    X.fillStyle = "#fff8ec"; round(x - w / 2, y - h, w, h, 10 * D); X.fill(); X.beginPath(); X.moveTo(x - 5 * D, y - 1); X.lineTo(x, y + 6 * D); X.lineTo(x + 5 * D, y - 1); X.fill();
    X.fillStyle = "#3b2a4a"; X.textAlign = "center"; X.textBaseline = "top"; lines.forEach((l, i) => X.fillText(l, x, y - h + 5 * D + i * fs * 1.3));
  }
  function round(x, y, w, h, r) { X.beginPath(); X.moveTo(x + r, y); X.arcTo(x + w, y, x + w, y + h, r); X.arcTo(x + w, y + h, x, y + h, r); X.arcTo(x, y + h, x, y, r); X.arcTo(x, y, x + w, y, r); X.closePath(); }
  requestAnimationFrame(frame);

  return {
    me, others, pig, map,
    setField(f) { field = f; },
    setWeather(k) { weather = k || "clear"; },
    setFlags(f) { flags = { ...flags, ...f }; },
    setMe(o) { Object.assign(me, o); },
    addOther(p) { others.set(p.id, { ...p, tx: p.x, ty: p.y, moving: false }); },
    moveOther(id, x, y, dir) { const o = others.get(id); if (o) { o.tx = x; o.ty = y; o.dir = dir; } },
    updateOther(id, o) { const p = others.get(id); if (p) Object.assign(p, o); },
    removeOther(id) { others.delete(id); },
    clearOthers() { others.clear(); },
    say(id, text) { const c = id === "me" ? me : others.get(id); if (c) c.bubble = { text, t: performance.now() }; },
    greet(id, kind) { const c = id === "me" ? me : others.get(id); if (c) c.greet = { kind, t: performance.now() }; },
    emote(id, e) { const c = id === "me" ? me : others.get(id); if (c) c.emote = { e, t: performance.now() }; },
    pigTo(x, y) { if (pig) { pig.tx = x; pig.ty = y; } },
    hearts(n = 3) { const at = pig || homePig; if (!at) return; for (let i = 0; i < n; i++) S0.fx.push({ kind: "heart", x: at.x + (Math.random() - 0.5), y: at.y, t: performance.now() + i * 150, life: 1300 }); },
    coins(x, y) { for (let i = 0; i < 3; i++) S0.fx.push({ kind: "coin", x: x + (Math.random() - 0.5), y, t: performance.now() + i * 120, life: 1100 }); },
    setHomePig(on) { if (on && !this._hp) this._hp = true; },
    snapshot() { return cv.toDataURL("image/png"); },
    zoomBy, zoom: () => ({ Z: S0.Z, bias: S0.bias }),
    toScreen(wx, wy) { const v = view(), r = cv.getBoundingClientRect(); return [(wx * T - v.ox) * S0.Z / S0.dpr + r.left, (wy * T - v.oy) * S0.Z / S0.dpr + r.top]; },
    destroy() { alive = false; ro.disconnect(); ac.abort(); },
  };
}

// A still picture of a whole map (terrain + every prop), for the landing backdrop and overviews.
export function renderStatic(m) {
  const t = paintTerrain(m), c = document.createElement("canvas"); c.width = t.width; c.height = t.height; const x = c.getContext("2d");
  x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0);
  if (m.serpent) { const sp = m.serpent; for (let i = 0; i < 160; i++) { const a = (i / 160) * (Math.PI * 2 - 0.16), d = 12; if (Math.sin(a * 7) < -0.15) continue; x.drawImage(serpentSegment(d), Math.round((sp.cx + Math.cos(a) * sp.rx) * T - d / 2), Math.round((sp.cy + Math.sin(a) * sp.ry) * T - d / 2)); } }
  if (m.boat && m.dockAt) x.drawImage(drakkar(), Math.round(m.dockAt[0] * T + 14), Math.round(m.dockAt[1] * T - 34));
  for (const p of [...m.props].sort((a, b) => a.y + dims(a)[1] - (b.y + dims(b)[1]))) {
    const px = Math.round(p.x * T), py = Math.round(p.y * T);
    if (p.npc) { if (IMG[p.k]) x.drawImage(IMG[p.k], 0, 0, 16, 16, px, py, 16, 16); continue; }
    if (CUSTOM[p.k]) { x.drawImage(CUSTOM[p.k](), px, py); continue; }
    const [sh, sx, sy, w, h] = S[p.k]; if (IMG[sh]) x.drawImage(IMG[sh], sx * T, sy * T, w * T, h * T, px, py, w * T, h * T);
  }
  return c;
}
