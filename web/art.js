// Midgard Harvest original pixel art, drawn in code: 30 crops (one per crop name), growth stages, seed bags,
// seed packs (sealed + ripped), coins and UI icons. Every sprite gets the same dark outline and soft top light,
// so it sits next to the CC0 tileset without looking out of place.
const OUT = "#2c1d2e";

function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
// a tiny pixel painter over a w x h grid; finish() adds the outline and returns a canvas
function painter(w, h) {
  const g = Array.from({ length: h }, () => Array(w).fill(null));
  const P = {
    px(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h && c) g[y][x] = c; },
    rect(x, y, rw, rh, c) { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) P.px(x + i, y + j, c); },
    disc(cx, cy, rx, ry, c, shade) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const d = ((x - cx) / (rx + 0.35)) ** 2 + ((y - cy) / (ry + 0.35)) ** 2; if (d > 1) continue;
        let col = c; if (shade) { const l = (x - cx) / rx + (y - cy) / ry; col = l < -0.75 ? shade[0] : l > 0.7 ? shade[1] : c; } P.px(x, y, col);
      }
    },
    line(x0, y0, x1, y1, c) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) P.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c); },
    leaf(x, y, dx, dy, len, c, c2) { for (let i = 0; i < len; i++) { P.px(x + dx * i, y + dy * i, c); if (i > 0 && i < len - 1) P.px(x + dx * i + (dy ? 1 : 0), y + dy * i + (dx ? 1 : 0) * -1, c2 || c); } },
    finish(outline = true) {
      const c = canvas(w, h), x = c.getContext("2d");
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (g[j][i]) { x.fillStyle = g[j][i]; x.fillRect(i, j, 1, 1); continue; }
        if (outline && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => g[j + b]?.[i + a] && g[j + b][i + a] !== OUT)) { x.fillStyle = OUT; x.fillRect(i, j, 1, 1); }
      }
      return c;
    },
  };
  return P;
}

// --- colours by the first word of a crop name ---
const TINT = {
  Ash: ["#c9c3b8", "#8f877c", "#ece7de"], Hearth: ["#d39a5a", "#9c6534", "#f2c38c"], Frost: ["#9fd8f0", "#5ea3c8", "#e2f6ff"],
  Ember: ["#ff7a2e", "#c8441b", "#ffb36b"], Valkyrie: ["#d8dde8", "#9aa3b8", "#fff4c2"], Bifrost: ["#ff6fa8", "#7a5cff", "#7fe7ff"],
  Asgard: ["#f2c94c", "#c08a1c", "#fff1a8"], Troll: ["#a8b48a", "#6d7a55", "#d7dfb8"], Moss: ["#5fae4a", "#357a2e", "#9ad86e"],
  Sunwheel: ["#ffd23f", "#e08a12", "#fff3a0"], Starbloom: ["#fff3a0", "#ff9de0", "#ffffff"], Fjord: ["#6fc6c0", "#3a8a8f", "#bdf0e8"],
  Rune: ["#58d6c9", "#2e8f9a", "#b8fff4"], Moon: ["#c7b8f0", "#8a74c9", "#efe8ff"], Thunder: ["#ffe14d", "#8f5bd6", "#fff7b8"],
  Dwarf: ["#8fbf4f", "#557f2a", "#c4e88a"], Mead: ["#e0566a", "#9e2f46", "#ff9aa6"], Blood: ["#d8283a", "#8e1424", "#ff7a7a"],
  Lightning: ["#ffeb6b", "#d89b12", "#ffffff"], Star: ["#f6e27a", "#c99a2e", "#ffffff"], Idunn: ["#e8b45a", "#a86a24", "#ffe0a0"],
  Jotun: ["#7fb6e8", "#3f6fb0", "#d6ecff"], Night: ["#6b3f9e", "#3a1f63", "#a47fe0"], Golden: ["#f7cf3c", "#b8860b", "#fff6b0"],
  "Idunn's": ["#f7cf3c", "#c99a2e", "#fff6b0"],
};
const LEAF = ["#5fbf4a", "#3a8a32", "#9be06a"];

// --- crop shapes; each draws a ripe crop into a 16x16 painter ---
function leaves(P, cx, top, n = 3, L = LEAF) { for (let i = 0; i < n; i++) { const dx = (i - (n - 1) / 2) * 2; P.line(cx, top + 4, cx + dx * 1.3, top - 1 + Math.abs(dx) * 0.4, L[0]); P.px(cx + dx * 1.3, top - 1 + Math.abs(dx) * 0.4, L[2]); } }
const SHAPES = {
  grain(P, t) { for (const sx of [5, 8, 11]) { P.line(sx, 15, sx + (sx - 8) * 0.25, 6, "#7da23a"); for (let k = 0; k < 4; k++) { P.px(sx - 1 + (sx - 8) * 0.25, 3 + k * 1.5, t[0]); P.px(sx + 1 + (sx - 8) * 0.25, 3.5 + k * 1.5, t[1]); } P.px(sx + (sx - 8) * 0.25, 2, t[2]); } },
  potato(P, t) { P.disc(8, 11, 5, 3.2, t[0], [t[2], t[1]]); P.px(6, 10, t[1]); P.px(10, 12, t[1]); P.px(9, 9, t[1]); leaves(P, 8, 5, 3); },
  cone(P, t) { for (let y = 7; y < 16; y++) { const w = Math.max(0, 3 - (y - 7) * 0.33); P.rect(8 - w, y, w * 2 + 1, 1, y < 9 ? t[2] : t[0]); P.px(8 + w, y, t[1]); } for (const y of [10, 12]) P.px(7, y, t[1]); leaves(P, 8, 3, 4); },
  bulb(P, t) { P.disc(8, 11, 4.2, 3.8, t[0], [t[2], t[1]]); P.px(8, 15, t[1]); P.line(8, 7, 8, 4, LEAF[0]); P.line(6, 7, 5, 3, LEAF[1]); P.line(10, 7, 11, 3, LEAF[0]); P.px(8, 3, LEAF[2]); },
  leek(P, t) { P.rect(7, 8, 3, 8, "#f1efe2"); P.px(9, 13, "#d7d3bf"); P.rect(7, 4, 3, 4, t[0]); P.line(6, 4, 4, 0, t[1]); P.line(10, 4, 12, 0, t[0]); P.line(8, 4, 8, 0, t[2]); },
  ginger(P, t) { P.disc(6, 12, 3, 2.3, t[0], [t[2], t[1]]); P.disc(10, 11, 3, 2.5, t[0], [t[2], t[1]]); P.disc(12, 13, 1.8, 1.6, t[1]); P.line(9, 8, 8, 3, LEAF[0]); P.line(10, 8, 12, 4, LEAF[1]); },
  cabbage(P, t) { P.disc(8, 10, 6, 5, LEAF[1]); P.disc(8, 10, 4.5, 4, t[0], [t[2], t[1]]); P.line(8, 7, 8, 13, t[1]); P.px(6, 9, t[2]); P.px(10, 9, t[2]); },
  kale(P, t) { for (const [x, h] of [[5, 8], [8, 11], [11, 8]]) { P.line(x, 15, x, 15 - h, LEAF[1]); P.disc(x, 15 - h + 2, 2.3, 2.8, t[0], [t[2], t[1]]); P.px(x - 2, 15 - h + 3, t[1]); P.px(x + 2, 15 - h + 2, t[1]); } },
  chard(P, t) { for (const [x, c] of [[5, t[0]], [8, t[2]], [11, t[1]]]) { P.line(x, 15, x + (x - 8) * 0.2, 8, c); P.disc(x + (x - 8) * 0.4, 5, 2.4, 3, LEAF[0], [LEAF[2], LEAF[1]]); } },
  broccoli(P, t) { P.rect(7, 11, 3, 5, "#9ccf6a"); P.disc(5, 8, 3, 2.6, t[0], [t[2], t[1]]); P.disc(11, 8, 3, 2.6, t[0], [t[2], t[1]]); P.disc(8, 6, 3.2, 3, t[0], [t[2], t[1]]); },
  sprouts(P, t) { P.line(8, 15, 8, 2, "#8fbf4f"); for (let y = 4; y < 15; y += 3) { P.disc(6, y, 1.4, 1.2, t[0], [t[2], t[1]]); P.disc(10, y + 1, 1.4, 1.2, t[0], [t[2], t[1]]); } P.disc(8, 2, 2.5, 1.5, LEAF[0]); },
  rhubarb(P, t) { for (const [x, a] of [[5, -1], [8, 0], [11, 1]]) P.line(x, 15, x + a * 2, 7, t[0]); P.disc(4, 5, 3, 2.5, LEAF[0], [LEAF[2], LEAF[1]]); P.disc(12, 5, 3, 2.5, LEAF[0], [LEAF[2], LEAF[1]]); P.disc(8, 4, 3, 2.8, LEAF[1], [LEAF[0], LEAF[1]]); },
  pumpkin(P, t) { P.disc(8, 10.5, 6.2, 4.6, t[0], [t[2], t[1]]); for (const x of [5, 8, 11]) P.line(x, 7, x, 14, t[1]); P.rect(7, 4, 2, 3, "#6b8a2a"); P.line(9, 5, 12, 3, LEAF[0]); },
  squash(P, t) { P.disc(8, 11.5, 3.5, 3.6, t[0], [t[2], t[1]]); P.disc(8, 6.5, 2.4, 3, t[0], [t[2], t[1]]); P.rect(7, 2, 2, 2, "#6b8a2a"); },
  aubergine(P, t) { P.disc(8.5, 10.5, 3.6, 4.6, t[0], [t[2], t[1]]); P.disc(8, 5, 2.6, 1.6, LEAF[1]); P.rect(7, 2, 2, 3, LEAF[0]); },
  tomato(P, t) { P.line(8, 0, 8, 4, LEAF[1]); P.disc(5.5, 9, 3, 3, t[0], [t[2], t[1]]); P.disc(10.5, 11.5, 3, 3, t[0], [t[2], t[1]]); P.px(5, 6, LEAF[0]); P.px(10, 8, LEAF[0]); P.line(8, 4, 5, 6, LEAF[1]); P.line(8, 4, 10, 8, LEAF[1]); },
  pepper(P, t) { for (let i = 0; i < 9; i++) { const x = 7 + Math.sin(i / 3) * 2, y = 5 + i; P.rect(x - 1.5 + i * 0.15, y, 4 - i * 0.35, 1, i < 2 ? t[2] : t[0]); P.px(x + 2 - i * 0.2, y, t[1]); } P.rect(7, 2, 3, 3, LEAF[1]); P.px(10, 1, LEAF[0]); },
  flower(P, t) { P.line(8, 15, 8, 8, LEAF[1]); P.line(8, 12, 11, 10, LEAF[0]); for (let a = 0; a < 8; a++) { const r = a * Math.PI / 4; P.disc(8 + Math.cos(r) * 3.5, 6 + Math.sin(r) * 3.5, 1.2, 1.2, a % 2 ? t[0] : t[2]); } P.disc(8, 6, 2, 2, t[1]); },
  star(P, t) { P.line(8, 15, 8, 9, LEAF[1]); P.line(8, 13, 5, 11, LEAF[0]); P.line(8, 12, 11, 10, LEAF[0]); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; P.line(8, 6, 8 + Math.cos(a) * 4.5, 6 + Math.sin(a) * 4.5, t[0]); } P.disc(8, 6, 1.6, 1.6, t[2]); P.px(8, 6, t[1]); },
  apple(P, t) { P.disc(8, 10, 5, 4.6, t[0], [t[2], t[1]]); P.px(8, 6, t[1]); P.rect(8, 3, 1, 3, "#6b4a2a"); P.disc(10.5, 3.5, 2, 1.2, LEAF[0]); P.px(6, 8, "#ffffff"); },
};
const SHAPE_OF = (name) => {
  const n = name.toLowerCase();
  if (/barley|wheat/.test(n)) return "grain"; if (/potato/.test(n)) return "potato"; if (/carrot|parsnip/.test(n)) return "cone";
  if (/radish|beet|turnip|onion/.test(n)) return "bulb"; if (/leek/.test(n)) return "leek"; if (/ginger/.test(n)) return "ginger";
  if (/cabbage/.test(n)) return "cabbage"; if (/kale/.test(n)) return "kale"; if (/chard/.test(n)) return "chard"; if (/broccoli/.test(n)) return "broccoli";
  if (/sprouts/.test(n)) return "sprouts"; if (/rhubarb/.test(n)) return "rhubarb"; if (/pumpkin/.test(n)) return "pumpkin"; if (/squash/.test(n)) return "squash";
  if (/aubergine/.test(n)) return "aubergine"; if (/tomato/.test(n)) return "tomato"; if (/pepper/.test(n)) return "pepper";
  if (/choke|sunwheel/.test(n)) return "flower"; if (/starbloom/.test(n)) return "star"; if (/apple/.test(n)) return "apple"; return "bulb";
};
const tintOf = (name) => TINT[name.split(" ")[0]] || TINT.Hearth;

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

export function crop(name) {
  return memo("c:" + name, () => { const P = painter(16, 16); SHAPES[SHAPE_OF(name)](P, tintOf(name)); return P.finish(); });
}
// growth stages before ripe: 0 seed mound, 1 sprout, 2 young plant
export function stage(n) {
  return memo("s:" + n, () => {
    const P = painter(16, 16);
    if (n === 0) { P.disc(8, 14, 3, 1.2, "#8a5a32"); P.px(7, 13, "#c99a5a"); P.line(8, 13, 8, 11, LEAF[1]); P.px(7, 11, LEAF[0]); P.px(9, 10, LEAF[2]); }
    if (n === 1) { P.disc(8, 14, 2.5, 1, "#8a5a32"); P.line(8, 14, 8, 10, LEAF[1]); P.disc(6.5, 9.5, 1.6, 1, LEAF[0]); P.disc(9.5, 9, 1.6, 1, LEAF[2]); }
    if (n === 2) { P.disc(8, 14.5, 3, 1, "#8a5a32"); P.line(8, 14, 8, 7, LEAF[1]); for (const [x, y] of [[5, 9], [11, 8], [6, 6], [10, 5], [8, 4]]) P.disc(x, y, 1.8, 1.2, LEAF[0], [LEAF[2], LEAF[1]]); }
    return P.finish();
  });
}
export const TIERS = {
  wood: { main: "#b8763f", dark: "#7a4a22", light: "#e3a86a", label: "Wood" }, iron: { main: "#8f9bb0", dark: "#5c667a", light: "#c7d0de", label: "Iron" },
  silver: { main: "#d9e3f0", dark: "#94a3ba", light: "#ffffff", label: "Silver" }, gold: { main: "#f2c94c", dark: "#b8861c", light: "#fff1a8", label: "Gold" },
  rune: { main: "#56d6d0", dark: "#2a8a95", light: "#c8fff8", label: "Rune" },
};
// a seed bag: cloth sack tied with tier-coloured string, the crop on the front
export function seedBag(tier, name) {
  return memo("b:" + tier + name, () => {
    const t = TIERS[tier] || TIERS.wood, P = painter(16, 16);
    P.disc(8, 10.5, 5.6, 4.8, "#e9d3a6", ["#fff0cf", "#c9a774"]); P.rect(6, 3, 5, 3, "#e9d3a6"); P.rect(5, 5, 7, 1, t.main); P.px(11, 4, t.dark);
    const c = crop(name); const P2 = P.finish(); const x = P2.getContext("2d"); x.globalAlpha = 0.95; x.drawImage(c, 4, 7, 8, 8); return P2;
  });
}
// a sealed seed pack (16 x 22) with a rune knot; ripped = the top torn off
export function packArt(tier, ripped = false) {
  return memo("p:" + tier + ripped, () => {
    const t = TIERS[tier] || TIERS.wood, P = painter(16, 22);
    P.rect(1, ripped ? 5 : 1, 14, ripped ? 16 : 20, t.main);
    for (let y = ripped ? 5 : 1; y < 21; y++) { P.px(1, y, t.light); P.px(14, y, t.dark); }
    if (!ripped) { for (let x = 1; x < 15; x += 2) { P.px(x, 1, t.dark); P.px(x + 1, 2, t.dark); } } else for (let x = 1; x < 15; x++) P.px(x, 5 + (x % 3 === 0 ? 1 : 0), t.dark);
    for (let x = 1; x < 15; x += 2) { P.px(x, 20, t.dark); }
    // rune knot (an original mark: three interlocked loops), pale on the pack face
    const k = tier === "silver" ? "#7a8aa6" : "#fff8ec", o = ripped ? 2 : 0;
    P.disc(8, 10 + o, 3.2, 3.2, k); P.disc(8, 10 + o, 1.8, 1.8, t.main); P.disc(5.8, 14 + o, 2.2, 2.2, k); P.disc(10.2, 14 + o, 2.2, 2.2, k); P.disc(5.8, 14 + o, 0.9, 0.9, t.main); P.disc(10.2, 14 + o, 0.9, 0.9, t.main);
    if (ripped) { P.rect(3, 1, 10, 5, "#fff8ec"); P.rect(4, 2, 8, 1, "#e7d6b8"); for (let x = 1; x < 15; x++) P.px(x, 5 + (x % 3 === 1 ? 1 : 0), t.dark); }
    return P.finish();
  });
}
export function coin(c = "#f2c94c") { return memo("coin" + c, () => { const P = painter(10, 10); P.disc(4.5, 4.5, 4, 4, c, ["#fff1a8", "#b8861c"]); P.rect(4, 2, 1, 5, "#b8861c"); return P.finish(); }); }
export function heart() { return memo("heart", () => { const P = painter(9, 8); P.disc(2.5, 2.5, 2, 2, "#ff5f7e"); P.disc(6, 2.5, 2, 2, "#ff5f7e"); for (let y = 3; y < 8; y++) P.rect(1 + (y - 3), y, 7 - 2 * (y - 3), 1, "#ff5f7e"); P.px(2, 1, "#ffc2cf"); return P.finish(); }); }
export function sparkle() { return memo("spark", () => { const P = painter(7, 7); P.line(3, 0, 3, 6, "#fff6b0"); P.line(0, 3, 6, 3, "#fff6b0"); P.px(3, 3, "#ffffff"); return P.finish(false); }); }

// UI icons (12 x 12)
const ICONS = {
  shop(P) { P.rect(1, 5, 10, 6, "#e3a86a"); P.rect(0, 3, 12, 3, "#e5482f"); for (let x = 0; x < 12; x += 3) P.rect(x, 3, 1, 3, "#fff4dc"); P.rect(5, 7, 2, 4, "#7a4a22"); },
  bag(P) { P.disc(6, 7.5, 4.5, 3.8, "#e9d3a6", ["#fff0cf", "#c9a774"]); P.rect(4, 1, 4, 3, "#e9d3a6"); P.rect(3, 3, 6, 1, "#b8763f"); },
  pig(P) { P.disc(6, 7, 5, 3.6, "#f7a8b8", ["#ffd0da", "#d9788f"]); P.disc(10, 7, 1.6, 1.3, "#ff8fa8"); P.px(10, 7, "#8a3a4a"); P.px(7, 5, "#2c1d2e"); P.rect(2, 3, 2, 2, "#d9788f"); P.rect(3, 10, 1, 2, "#d9788f"); P.rect(8, 10, 1, 2, "#d9788f"); },
  gold(P) { P.disc(6, 7, 5, 3.6, "#f2c94c", ["#fff1a8", "#b8861c"]); P.disc(10, 7, 1.6, 1.3, "#ffd56b"); P.px(10, 7, "#7a5810"); P.px(7, 5, "#2c1d2e"); P.rect(2, 3, 2, 2, "#b8861c"); P.rect(3, 10, 1, 2, "#b8861c"); P.rect(8, 10, 1, 2, "#b8861c"); },
  rune(P) { P.disc(6, 6.5, 4.5, 5, "#9aa3b8", ["#d7dde8", "#5c667a"]); P.line(6, 3, 6, 10, "#56d6d0"); P.line(6, 4, 8.5, 6, "#56d6d0"); P.line(6, 7, 8.5, 9, "#56d6d0"); },
  land(P) { P.rect(0, 6, 12, 5, "#7ccf4a"); P.rect(0, 10, 12, 2, "#8a5a32"); P.rect(2, 2, 6, 5, "#e3a86a"); P.line(1, 3, 5, 0, "#e5482f"); P.line(5, 0, 9, 3, "#e5482f"); P.rect(4, 4, 2, 3, "#7a4a22"); },
  ranks(P) { P.rect(3, 9, 6, 3, "#9aa3b8"); P.rect(2, 1, 8, 5, "#f2c94c"); P.rect(0, 1, 2, 3, "#f2c94c"); P.rect(10, 1, 2, 3, "#f2c94c"); P.rect(5, 6, 2, 3, "#c08a1c"); P.px(4, 2, "#fff1a8"); },
  chat(P) { P.rect(1, 1, 10, 7, "#ffffff"); P.rect(2, 8, 2, 2, "#ffffff"); P.rect(3, 4, 1, 1, "#9aa3b8"); P.rect(6, 4, 1, 1, "#9aa3b8"); P.rect(9, 4, 1, 1, "#9aa3b8"); },
  boat(P) { P.rect(1, 8, 10, 2, "#b8763f"); P.rect(2, 10, 8, 1, "#7a4a22"); P.line(6, 1, 6, 8, "#7a4a22"); P.rect(7, 2, 3, 5, "#fff4dc"); },
  home(P) { P.rect(2, 6, 8, 5, "#e3a86a"); P.line(0, 6, 6, 1, "#e5482f"); P.line(6, 1, 12, 6, "#e5482f"); P.rect(5, 8, 2, 3, "#7a4a22"); },
  day(P) { P.disc(6, 6, 3.5, 3.5, "#ffd23f", ["#fff3a0", "#e08a12"]); for (let a = 0; a < 8; a++) { const r = a * Math.PI / 4; P.px(6 + Math.cos(r) * 5.2, 6 + Math.sin(r) * 5.2, "#ffd23f"); } },
  well(P) { P.rect(1, 6, 10, 5, "#9aa3b8"); P.rect(2, 6, 8, 2, "#56a8e8"); P.rect(1, 1, 1, 6, "#7a4a22"); P.rect(10, 1, 1, 6, "#7a4a22"); P.rect(0, 0, 12, 2, "#b8763f"); },
  postcard(P) { P.rect(0, 2, 12, 8, "#fff4dc"); P.rect(1, 3, 5, 6, "#7ccf4a"); P.rect(1, 3, 5, 2, "#7fc9ff"); P.rect(8, 3, 3, 3, "#e5482f"); P.rect(7, 7, 4, 1, "#9aa3b8"); },
  fert(P) { P.disc(6, 7, 4, 4, "#7a6ad6", ["#b8a8ff", "#4a3a9a"]); P.line(6, 0, 6, 3, "#7a6ad6"); P.px(4, 6, "#ffffff"); },
  mead(P) { P.rect(2, 3, 7, 8, "#f2b13c"); P.rect(2, 2, 7, 2, "#fff4dc"); P.rect(9, 5, 2, 4, "#c08a1c"); P.rect(3, 5, 1, 5, "#ffd87a"); },
  eth(P) { P.line(6, 0, 2, 6, "#8fa3ff"); P.line(6, 0, 10, 6, "#5a6fd6"); P.line(2, 6, 6, 8, "#8fa3ff"); P.line(10, 6, 6, 8, "#5a6fd6"); P.line(6, 0, 6, 8, "#c7d0ff"); P.line(2, 7, 6, 11, "#8fa3ff"); P.line(10, 7, 6, 11, "#5a6fd6"); },
  dew(P) { for (let y = 1; y < 11; y++) { const w = y < 4 ? (y - 1) * 0.6 : Math.sqrt(Math.max(0, 16 - (y - 7) ** 2)) * 0.95; P.rect(Math.round(6 - w), y, Math.round(w * 2) + 1, 1, y < 5 ? "#c8f07a" : y > 8 ? "#5fae4a" : "#8fd65a"); } P.px(4, 6, "#ffffff"); P.px(4, 7, "#f6ffd8"); P.px(8, 9, "#3f8a32"); },
  raven(P) { P.disc(6, 6.5, 4.6, 4, "#2a2438", ["#4a4060", "#141020"]); P.px(4, 5, "#e5b43a"); P.line(1, 6, 0, 7, "#e5b43a"); P.px(1, 7, "#c08a1c"); P.line(8, 2, 10, 1, "#2a2438"); },
  storm(P) { P.disc(4, 4, 3, 2.4, "#8a8fa8", ["#c7cbe0", "#5c6078"]); P.disc(8, 3.6, 3.4, 2.8, "#8a8fa8", ["#c7cbe0", "#5c6078"]); P.line(7, 6, 5, 9, "#ffe14d"); P.line(5, 9, 7, 9, "#ffe14d"); P.line(7, 9, 5, 11, "#fff7b8"); },
  barrel(P) { P.disc(6, 6, 4.5, 5.2, "#b8763f", ["#d89a5e", "#7a4a22"]); P.rect(1, 3, 10, 1, "#5c6070"); P.rect(1, 8, 10, 1, "#5c6070"); P.rect(5, 5, 2, 2, "#f2b13c"); },
  sound(P) { P.rect(1, 4, 3, 4, "#4a3a5a"); P.line(4, 4, 7, 1, "#4a3a5a"); P.line(4, 7, 7, 10, "#4a3a5a"); P.rect(7, 1, 1, 10, "#4a3a5a"); P.line(9, 3, 10, 5, "#4a3a5a"); P.line(10, 6, 9, 8, "#4a3a5a"); },
};
export function icon(name, size = 24) {
  const c = memo("i:" + name, () => { const P = painter(12, 12); ICONS[name](P); return P.finish(); });
  return c.toDataURL ? c : c;
}
export const iconURL = (name) => memo("u:" + name, () => icon(name).toDataURL());

// The wordmark submark: a golden rune shield with a sprouting seed. Original.
export function submark() {
  return memo("submark", () => {
    const P = painter(20, 20);
    P.disc(10, 10, 9, 9, "#4a2a6a"); P.disc(10, 10, 7.6, 7.6, "#f2c94c", ["#fff1a8", "#c08a1c"]);
    P.disc(10, 13, 3.2, 2, "#8a5a32"); P.line(10, 12, 10, 6, "#3a8a32"); P.disc(7.5, 7, 2.2, 1.3, "#5fbf4a"); P.disc(12.5, 6, 2.2, 1.3, "#9be06a");
    return P.finish();
  });
}

// small props the tileset does not have
export function postbox() { return memo("postbox", () => { const P = painter(12, 20); P.rect(5, 9, 2, 11, "#7a4a22"); P.rect(1, 2, 10, 8, "#e5482f"); P.rect(1, 1, 10, 2, "#ff8a5c"); P.rect(3, 4, 6, 1, "#2c1d2e"); P.rect(9, 5, 2, 3, "#f2c94c"); return P.finish(); }); }
export function board() { return memo("board", () => { const P = painter(22, 20); P.rect(3, 10, 2, 10, "#7a4a22"); P.rect(17, 10, 2, 10, "#7a4a22"); P.rect(0, 1, 22, 12, "#b8763f"); P.rect(1, 2, 20, 10, "#e3a86a"); P.rect(3, 4, 7, 5, "#fff4dc"); P.rect(12, 3, 7, 4, "#fff4dc"); P.rect(12, 8, 5, 3, "#fff4dc"); P.px(6, 4, "#e5482f"); P.px(15, 3, "#56a8e8"); return P.finish(); }); }
// The brand emblem (32 x 32): a golden shield with the Mannaz rune (M for Midgard) and a sprout on top. Original.
export function emblem() {
  return memo("emblem", () => {
    const P = painter(32, 32);
    P.disc(16, 18, 13.2, 12.6, "#4a2a6a");
    P.disc(16, 18, 11.2, 10.6, "#f2c94c", ["#fff1a8", "#c08a1c"]);
    P.disc(16, 18, 8.6, 8.1, "#e5b43a");
    for (let a = 0; a < 16; a++) { const r = a * Math.PI / 8; P.px(16 + Math.cos(r) * 9.9, 18 + Math.sin(r) * 9.4, a % 2 ? "#c08a1c" : "#fff1a8"); }
    const R = "#4a2a6a";   // the rune, two pixels thick
    for (const dx of [0, 1]) { P.line(11 + dx, 12, 11 + dx, 24, R); P.line(19 + dx, 12, 19 + dx, 24, R); P.line(11 + dx, 12, 19 + dx, 18, R); P.line(19 + dx, 12, 11 + dx, 18, R); }
    P.line(16, 7, 16, 3, "#3a8a32"); P.disc(12.5, 3.5, 3, 1.6, "#5fbf4a", ["#9be06a", "#3a8a32"]); P.disc(19.5, 2.5, 3, 1.6, "#9be06a", ["#c4f08a", "#5fbf4a"]);
    P.px(9, 13, "#ffffff"); P.px(10, 12, "#ffffff");
    return P.finish();
  });
}
// ---------- Asgard set pieces (original pixel art) ----------
// Valhalla: a long hall with a roof thatched with golden shields, dragon gables and great doors (96 x 84)
export function valhalla() {
  return memo("valhalla", () => {
    const P = painter(96, 84), W = "#7a4a22", W2 = "#5a3418", W3 = "#9a6438";
    // walls
    P.rect(8, 50, 80, 30, W); for (let x = 10; x < 88; x += 6) P.rect(x, 50, 1, 30, W2); P.rect(8, 50, 80, 3, W3);
    // roof of shields (rows of round shields, alternating tones)
    for (let row = 0; row < 7; row++) { const y = 46 - row * 6, inset = row * 5; P.rect(4 + inset, y - 3, 88 - inset * 2, 8, "#b8761c");
      for (let x = 7 + inset + (row % 2) * 3; x < 90 - inset; x += 6) { P.disc(x, y, 2.6, 2.6, row % 3 === 0 ? "#ffd24a" : row % 3 === 1 ? "#f2b632" : "#e09a24", ["#fff1a8", "#a86a14"]); P.px(x, y, "#7a4a12"); } }
    P.rect(32, 6, 32, 3, W2);   // ridge beam
    // dragon gables: crossed beams with curled heads at both roof ends
    for (const [x0, d] of [[28, -1], [66, 1]]) { P.line(x0, 9, x0 + d * 6, 0, W2); P.line(x0 + 2 * d, 9, x0 - 2 * d, 1, W2); P.disc(x0 + d * 7, 1, 1.6, 1.6, "#ffd24a"); }
    // doors, trim, windows, steps
    P.rect(38, 58, 20, 22, "#3a2010"); P.rect(39, 59, 8, 21, "#6b3a18"); P.rect(49, 59, 8, 21, "#6b3a18"); P.rect(37, 56, 22, 3, "#ffd24a"); P.rect(47, 66, 2, 4, "#ffd24a");
    for (const x of [16, 70]) { P.rect(x, 60, 10, 9, "#2a1a3a"); P.rect(x + 1, 61, 8, 3, "#ffd27a"); P.rect(x + 4, 60, 1, 9, W2); }
    P.rect(34, 80, 28, 4, "#c9c3b8"); P.rect(36, 79, 24, 2, "#e8e2d6");
    // shields hung on the wall
    for (const [x, c] of [[12, "#e5482f"], [30, "#3b8fe0"], [64, "#3b8fe0"], [82, "#e5482f"]]) { P.disc(x, 55, 3, 3, c); P.px(x, 55, "#ffd24a"); }
    return P.finish();
  });
}
// Yggdrasil: the world tree (128 x 128), an evergreen ash: pale grey bark streaked with the white clay of Urd's well,
// deep green leaves and white honeydew, as in the myths (and the Midgard emblem)
export function yggdrasil() {
  return memo("ygg", () => {
    const P = painter(128, 128), B = "#9a9284", B2 = "#6f685c", B3 = "#c9c2b4";
    // roots
    for (const [dx, len] of [[-30, 26], [-16, 18], [16, 18], [30, 26], [-6, 12], [6, 12]]) { for (let k = 0; k < 4; k++) P.line(64 + dx * 0.3 + k - 2, 104, 64 + dx + k - 2, 104 + len * 0.6, k < 2 ? B : B2); }
    // trunk
    for (let y = 60; y < 110; y++) { const w = 11 + Math.max(0, (y - 92)) * 0.9 + Math.sin(y / 5) * 1.2; P.rect(64 - w, y, w * 2, 1, B); P.rect(64 - w, y, 3, 1, B3); P.rect(64 + w - 3, y, 3, 1, B2); }
    for (let y = 66; y < 104; y += 7) P.line(58, y, 62, y + 4, B2);
    for (const [x0, y0, len] of [[60, 64, 12], [68, 72, 14], [57, 86, 10], [70, 92, 9]]) P.line(x0, y0, x0 + 1, y0 + len, "#f2efe6");   // white clay
    P.disc(70, 84, 3, 4, "#2a1a10");   // a hollow
    // canopy: overlapping clouds of leaves
    const L = ["#2f7a42", "#4f9e52", "#1f5a33"];
    for (const [x, y, r] of [[64, 34, 30], [34, 46, 22], [94, 46, 22], [46, 22, 20], [82, 22, 20], [64, 12, 16], [22, 58, 14], [106, 58, 14], [64, 58, 22]]) P.disc(x, y, r, r * 0.85, L[0], [L[1], L[2]]);
    for (const [x, y, r] of [[52, 30, 9], [78, 28, 9], [64, 46, 8], [38, 44, 7], [92, 44, 7]]) P.disc(x, y, r, r * 0.8, "#3f8f4a", ["#8fd08a", "#2f7a42"]);
    for (const [x, y] of [[40, 30], [70, 16], [88, 36], [56, 52], [30, 52], [100, 52], [62, 30], [76, 50], [48, 14]]) { P.px(x, y, "#ffffff"); P.px(x + 1, y, "#d8f3ff"); P.px(x, y + 1, "#d8f3ff"); }
    return P.finish();
  });
}
// Odin's statue: hooded wanderer with a spear and his two ravens, on a stone plinth (34 x 52)
export function odinStatue() {
  return memo("odin", () => {
    const P = painter(34, 52), S = "#a7adbd", S2 = "#7d8496", S3 = "#cfd4e0";
    P.rect(4, 42, 26, 9, "#8a8f9e"); P.rect(3, 41, 28, 3, "#b8bdc9"); P.rect(8, 45, 18, 2, "#6c7282");
    for (let y = 18; y < 42; y++) { const w = 5 + (y - 18) * 0.35; P.rect(17 - w, y, w * 2, 1, S); P.px(17 - w, y, S3); P.px(17 + w - 1, y, S2); }   // cloak
    P.disc(17, 14, 4.6, 4.6, S, [S3, S2]); P.rect(7, 9, 20, 2, S2); P.disc(17, 8, 5, 3, S, [S3, S2]);   // head + broad hat
    P.rect(14, 17, 7, 6, S3);   // beard
    P.line(27, 4, 27, 42, "#8a6a4a"); P.px(27, 3, "#cfd4e0"); P.line(26, 3, 28, 3, "#cfd4e0");   // spear
    for (const [x, d] of [[10, -1], [23, 1]]) { P.disc(x, 18, 2.3, 1.6, "#2a2a3a"); P.px(x + d * 2, 17, "#2a2a3a"); P.px(x + d * 3, 17, "#e5b43a"); }   // ravens
    return P.finish();
  });
}
// A Viking longship (drakkar) seen from the side: shields along the hull, striped sail, dragon prow (96 x 44)
export function drakkar() {
  return memo("drakkar", () => {
    const P = painter(96, 44), H = "#9a6234", H2 = "#6b3e1e";
    for (let x = 8; x < 88; x++) { const sag = Math.round(Math.pow((x - 48) / 40, 2) * 6); P.rect(x, 30 - sag, 1, 10 + sag - Math.round(Math.pow((x - 48) / 40, 2) * 4), H); P.px(x, 30 - sag, "#c48a52"); }
    for (let x = 10; x < 86; x += 3) P.px(x, 37, H2);
    // dragon prow (right) and curled tail (left)
    P.line(86, 26, 92, 12, H); P.line(87, 26, 93, 12, H); P.disc(92, 10, 3, 2.4, H, ["#c48a52", H2]); P.px(94, 9, "#ffd24a"); P.line(95, 11, 96, 13, "#e5482f");
    P.line(9, 26, 4, 16, H); P.line(8, 26, 3, 16, H); P.disc(5, 15, 2.4, 2.4, H, ["#c48a52", H2]);
    // shields
    const SC = ["#e5482f", "#ffd24a", "#3b8fe0", "#fff3dc"]; for (let i = 0, x = 16; x < 82; x += 7, i++) { P.disc(x, 29, 2.8, 2.8, SC[i % 4]); P.px(x, 29, "#6b3e1e"); }
    // mast + striped sail
    P.rect(47, 2, 2, 26, H2); for (let y = 4; y < 22; y++) { const w = 14 + Math.sin((y - 4) / 18 * Math.PI) * 2; for (let x = Math.round(48 - w); x < 48 + w; x++) P.px(x, y, Math.floor((x - 34) / 4) % 2 ? "#e5482f" : "#fff3dc"); }
    P.rect(32, 3, 33, 2, H2);
    return P.finish();
  });
}
export function brazier() { return memo("brazier", () => { const P = painter(14, 20); P.line(3, 19, 6, 9, "#3a3a4a"); P.line(10, 19, 7, 9, "#3a3a4a"); P.disc(7, 8, 6, 2.6, "#5c5f70", ["#8a8f9e", "#3a3a4a"]); P.rect(2, 6, 10, 2, "#2a1a10"); return P.finish(); }); }
export function mjolnir() { return memo("mjolnir", () => { const P = painter(26, 30); P.rect(1, 20, 24, 9, "#8a8f9e"); P.rect(0, 19, 26, 3, "#b8bdc9"); P.rect(5, 22, 6, 1, "#6c7282"); P.rect(15, 25, 7, 1, "#6c7282"); P.rect(7, 10, 12, 10, "#a7adbd"); P.rect(7, 10, 12, 2, "#e1e5ee"); P.rect(17, 10, 2, 10, "#7d8496"); for (let x = 9; x < 18; x += 3) P.px(x, 15, "#5c6070"); P.rect(12, 1, 3, 9, "#8a5a32"); for (let y = 2; y < 9; y += 2) P.rect(12, y, 3, 1, "#c48a52"); P.disc(13, 1, 1.6, 1.2, "#e5b43a"); return P.finish(); }); }
// Huginn & Muninn's perch: a carved post with a crossbar and a little rune shield (16 x 28)
export function perch() { return memo("perch", () => { const P = painter(16, 28); P.rect(7, 6, 3, 21, "#8a5a32"); P.rect(9, 6, 1, 21, "#6b4428"); for (let y = 10; y < 26; y += 4) P.rect(7, y, 2, 1, "#a86e3c"); P.rect(1, 7, 14, 2, "#a86e3c"); P.rect(1, 8, 14, 1, "#7a4a22"); P.disc(8, 16, 3, 3.2, "#c08a1c", ["#f2c94c", "#7a5810"]); P.line(8, 14, 8, 18, "#2c1d2e"); P.px(9, 15, "#2c1d2e"); P.rect(5, 26, 7, 2, "#6b4f3d"); return P.finish(); }); }
// a raven sitting, 3 frames: still, head turned, wings up
export function ravenSit(frame = 0) { return memo("rsit" + frame, () => { const P = painter(12, 11); const k = "#221c30", k2 = "#3c3454", k3 = "#151022";
  P.disc(5.5, 6.5, 3.4, 2.6, k, [k2, k3]); P.line(1, 7, 0, 9, k); P.line(2, 7, 1, 10, k3);            // body and tail
  P.line(4, 6, 7, 6, k2);                                                                             // wing edge
  const hx = frame === 1 ? 3 : 8, bx = frame === 1 ? -1 : 1; P.disc(hx, 3.2, 1.9, 1.8, k);           // head
  P.px(hx + (frame === 1 ? -1 : 1), 3, "#f2c94c"); P.px(hx + bx * 2, 4, "#c99a2e"); P.px(hx + bx * 3, 4, "#8a6a1c");   // eye, beak
  if (frame === 2) { P.line(4, 5, 1, 1, k); P.line(6, 5, 10, 1, k2); P.line(5, 5, 6, 1, k); }          // wings up
  P.px(4, 10, "#c99a2e"); P.px(6, 10, "#c99a2e"); return P.finish(); }); }
// the mead barrels: two kegs on a rack, a tap and a horn (28 x 24)
export function kegs() { return memo("kegs", () => { const P = painter(28, 24); const keg = (x, y) => { P.disc(x, y, 6, 5.5, "#b8763f", ["#d89a5e", "#7a4a22"]); for (const dy of [-3, 3]) P.rect(x - 6, y + dy, 13, 1, "#5c6070"); P.disc(x, y, 2, 2, "#8a5a32"); P.px(x - 1, y - 1, "#d89a5e"); };
  P.rect(1, 20, 26, 3, "#6b4428"); P.rect(3, 15, 2, 6, "#6b4428"); P.rect(23, 15, 2, 6, "#6b4428"); keg(8, 14); keg(20, 14); keg(14, 6);
  P.rect(13, 18, 2, 3, "#9aa3b8"); P.px(13, 21, "#f2b13c"); P.line(22, 2, 26, 0, "#e9d3a6"); P.line(23, 3, 26, 1, "#c9a774"); return P.finish(); }); }
export function raven(frame = 0) { return memo("raven" + frame, () => { const P = painter(11, 6); P.rect(4, 2, 4, 2, "#1e1a2a"); P.px(8, 2, "#1e1a2a"); P.px(9, 2, "#e5b43a"); if (frame) { P.line(0, 0, 4, 2, "#1e1a2a"); P.line(10, 0, 7, 2, "#2a2438"); } else { P.line(0, 4, 4, 3, "#1e1a2a"); P.line(10, 4, 7, 3, "#2a2438"); } return P.finish(false); }); }
// Jörmungandr: one coil of the world serpent rising out of the sea around Midgard (44 x 22), 2 frames
export function serpentCoil(frame = 0) {
  return memo("coil" + frame, () => {
    const P = painter(44, 22), dark = "#173b3a", body = "#2c5f58", hi = "#4c8f7f", belly = "#c9d6a8", fin = "#10292a";
    const lift = frame ? 1 : 0;
    for (let x = 2; x < 42; x++) { const t = (x - 2) / 39, top = Math.round(17 - Math.sin(t * Math.PI) * (12 + lift)); P.rect(x, top, 1, 7, dark); P.px(x, top + 1, hi); P.rect(x, top + 2, 1, 2, body); P.rect(x, top + 5, 1, 2, belly); if ((x - 4) % 6 === 0 && top < 14) { P.px(x, top - 1, fin); P.px(x, top - 2, fin); P.px(x + 1, top - 1, fin); } }
    for (const x0 of [0, 36]) { P.rect(x0, 20, 8, 2, "#ffffff"); P.px(x0 + 1, 19, "#ffffff"); P.px(x0 + 6, 19, "#e8f6ff"); }
    return P.finish();
  });
}
// ---------- Jörmungandr swimming round Midgard (sprites for world.js) ----------
const SERP = { dark: "#173b3a", body: "#2c5f58", hi: "#4c8f7f", top: "#6fae9c", belly: "#c9d6a8", fin: "#10292a" };
// one round body segment, d pixels across (the tail uses smaller ones)
export function serpentSegment(d) {
  return memo("seg" + d, () => { const P = painter(d + 2, d + 2), c = (d + 1) / 2, r = d / 2;
    P.disc(c, c, r, r, SERP.body, [SERP.hi, SERP.dark]); if (d >= 8) { P.disc(c - r * 0.25, c - r * 0.3, r * 0.35, r * 0.25, SERP.top); P.px(c + r * 0.2, c + r * 0.45, SERP.belly); }
    return P.finish(); });
}
export function serpentFin() { return memo("sfin", () => { const P = painter(7, 7); P.line(3, 0, 3, 5, SERP.fin); P.line(2, 2, 2, 6, SERP.fin); P.line(4, 3, 4, 6, SERP.fin); return P.finish(); }); }
// the head, drawn facing right (+x), jaws open around where the tail goes in
function serpentHeadBase() {
  return memo("shead", () => { const P = painter(30, 22), O = SERP;
    P.line(6, 4, 0, 0, "#d9d2bf"); P.line(7, 4, 1, 0, "#d9d2bf"); P.line(9, 4, 4, -1, "#d9d2bf");   // horns
    P.disc(11, 9, 9, 7, O.body, [O.hi, O.dark]);                    // skull
    for (let x = 14; x < 28; x++) { const y = 6 + Math.round((x - 14) * 0.15); P.rect(x, y, 1, 4, O.body); P.px(x, y, O.hi); }   // upper jaw
    for (let x = 14; x < 26; x++) { const y = 15 - Math.round((x - 14) * 0.05); P.rect(x, y, 1, 3, O.body); P.px(x, y + 2, O.belly); }   // lower jaw
    P.rect(17, 10, 9, 5, "#5a1424");                                // open mouth
    for (const x of [18, 21, 24]) { P.px(x, 10, "#ffffff"); P.px(x, 14, "#ffffff"); }   // teeth
    P.disc(12, 7, 2.4, 2, "#e2f24a"); P.rect(12, 5, 1, 4, O.fin);   // venom-yellow eye with a slit
    P.px(26, 7, O.fin);                                             // nostril
    for (const [x, y] of [[3, 3], [1, 7], [2, 12]]) { P.px(x, y, O.fin); P.px(x - 1, y + 1, O.fin); }   // frill
    return P.finish(); });
}
// nearest-neighbour rotation keeps the pixels crisp; 32 directions are cached
export function serpentHead(angle) {
  const n = 32, k = ((Math.round(angle / (2 * Math.PI) * n) % n) + n) % n;
  return memo("shead" + k, () => {
    const src = serpentHeadBase(), sw = src.width, sh = src.height, sd = src.getContext("2d").getImageData(0, 0, sw, sh).data;
    const D = Math.ceil(Math.hypot(sw, sh)) + 2, c = document.createElement("canvas"); c.width = c.height = D; const x = c.getContext("2d"), out = x.createImageData(D, D);
    const a = (k / n) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    for (let y = 0; y < D; y++) for (let X0 = 0; X0 < D; X0++) {
      const dx = X0 - D / 2 + 0.5, dy = y - D / 2 + 0.5, u = Math.round(dx * ca + dy * sa + sw / 2 - 0.5), v = Math.round(-dx * sa + dy * ca + sh / 2 - 0.5);
      if (u < 0 || v < 0 || u >= sw || v >= sh) continue; const si = (v * sw + u) * 4, di = (y * D + X0) * 4;
      for (let q = 0; q < 4; q++) out.data[di + q] = sd[si + q];
    }
    x.putImageData(out, 0, 0); return c; });
}
// Yggdrasil overhead: a big cluster of ash leaves for the screen corners, and a falling leaf
export function canopyCluster(variant = 0) {
  return memo("canopy" + variant, () => { const P = painter(120, 80); let s = 7 + variant * 13; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 22; i++) { const x = 8 + r() * 104, y = 6 + r() * 60, rr = 9 + r() * 12; P.disc(x, y, rr, rr * 0.8, i % 3 ? "#2f7a42" : "#1f5a33", ["#4f9e52", "#1f5a33"]); }
    for (let i = 0; i < 12; i++) { const x = 10 + r() * 100, y = 8 + r() * 56; P.disc(x, y, 4 + r() * 3, 3, "#8fd08a"); }
    for (let i = 0; i < 6; i++) P.px(12 + r() * 96, 10 + r() * 50, "#ffffff");   // honeydew
    P.line(0, 40, 60, 30, "#8f877a"); P.line(0, 41, 60, 31, "#6f685c");
    return P.finish(); });
}
export function leaf(variant = 0) { return memo("leaf" + variant, () => { const P = painter(7, 5); const c = ["#4f9e52", "#8fd08a", "#c9a83e"][variant % 3]; P.disc(3, 2, 3, 1.6, c); P.px(0, 2, "#6f685c"); return P.finish(); }); }
export function marker() { return memo("marker", () => { const P = painter(9, 6); P.disc(4, 3, 4, 2.4, "#fff8ec"); P.disc(4, 3, 2.4, 1.2, "#ffb547"); return P.finish(false); }); }

// ---------- looks: headgear (18 x 10, drawn 1 px left and 6 px above a 16 x 16 farmer) ----------
const IRON = ["#a7adbd", "#e1e5ee", "#6c7282"], GOLD = ["#f2c94c", "#fff1a8", "#b8861c"];
function dome(P, c) { for (let y = 3; y <= 9; y++) { const w = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 9) / 6.4) ** 2)) * 6.6); P.rect(9 - w, y, w * 2, 1, y < 5 ? c[1] : c[0]); } P.rect(3, 8, 12, 2, c[2]); P.px(6, 5, c[1]); P.px(7, 4, c[1]); }
export function hat(id) {
  if (!id) return null;
  return memo("hat" + id, () => {
    const P = painter(18, 10);
    if (id === 1) { dome(P, IRON); P.rect(8, 4, 2, 6, "#8a8f9e"); for (const x of [4, 9, 14]) P.px(x, 9, "#e1e5ee"); }                                   // iron helm with a nose ridge
    if (id === 2) { dome(P, ["#8a5a32", "#a8743f", "#6b4428"]); for (let x = 3; x < 15; x++) P.px(x, 9 - (x % 2), x % 3 ? "#f1e3c8" : "#fff8ec"); P.px(5, 4, "#b8864f"); P.px(11, 5, "#b8864f"); }   // fur hood
    if (id === 3) { P.rect(3, 8, 12, 2, "#4f9e52"); for (const [x, c] of [[3, "#ff9de0"], [6, "#ffd23f"], [9, "#fff8ec"], [12, "#ff6fa8"], [15, "#ffd23f"]]) { P.disc(x, 7.5, 1.4, 1.2, c); P.px(x, 7, "#e5482f"); } P.px(8, 6, "#5fbf4a"); }   // flower crown
    if (id === 4) { dome(P, IRON); for (const [a, b, d] of [[3, 2, -1], [14, 15, 1]]) { P.line(a, 7, b, 3, "#f1e3c8"); P.line(a + d, 7, b + d, 3, "#d9c7a4"); P.line(b, 3, b, 0, "#f1e3c8"); P.line(b + d, 3, b + d, 1, "#d9c7a4"); P.px(b, 0, "#fff8ec"); } }   // horned helm
    if (id === 5) { P.rect(3, 8, 12, 2, GOLD[0]); P.rect(3, 8, 12, 1, GOLD[1]); for (const x of [4, 8, 13]) P.rect(x, 6, 1, 2, GOLD[0]); P.disc(8.5, 7, 1.4, 1.2, "#56d6d0"); P.px(8, 6, "#d8fff8"); }   // golden circlet with a gem
    if (id === 6) { dome(P, IRON); for (const [x, d] of [[2, -1], [15, 1]]) { P.line(x, 7, x + d * 2, 2, "#fff8ec"); P.line(x, 8, x + d * 2, 4, "#e1e5ee"); P.line(x - d, 8, x + d, 5, "#fff8ec"); } P.rect(5, 8, 8, 1, GOLD[0]); }   // Valkyrie helm with wings
    return P.finish();
  });
}
// ---------- looks: companions (14 x 12, 2 frames, facing right) ----------
export function pet(id, frame = 0) {
  if (!id) return null;
  return memo("pet" + id + ":" + frame, () => {
    const P = painter(14, 12), f = frame % 2, leg = (y, x, c) => { P.rect(x, y, 1, 2 - (f ? 1 : 0), c); P.rect(x + 3, y, 1, 1 + f, c); };
    if (id === 1) {   // Freyja's cat, grey tabby
      const c = ["#e8954a", "#ffc27a", "#b8642a"]; P.disc(6, 8, 4, 2.4, c[0], [c[1], c[2]]); leg(10, 3, c[2]); leg(10, 5, c[2]);
      P.disc(10.5, 5.5, 2.6, 2.3, c[0], [c[1], c[2]]); P.px(9, 3, c[0]); P.px(9, 2, c[2]); P.px(12, 3, c[0]); P.px(12, 2, c[2]); P.px(11, 5, "#3fbf5a"); P.px(13, 6, "#ff9de0");
      P.line(2, 7, 0, 4 - f, c[0]); P.px(4, 7, c[2]); P.px(6, 7, c[2]);
    }
    if (id === 2) {   // Ratatoskr, a red squirrel with a big curled tail
      const c = ["#c96a2c", "#f0a060", "#8a4418"]; P.disc(3, 5, 2.8, 4, c[0], [c[1], c[2]]); P.disc(3.5, 3, 1.6, 1.6, c[1]); P.disc(7.5, 8, 2.6, 2.2, c[0], [c[1], c[2]]);
      P.disc(10, 5.5 - f * 0.5, 2.2, 2, c[0], [c[1], c[2]]); P.px(10, 3 - f, c[2]); P.px(11, 5 - f, "#2c1d2e"); P.px(12, 6 - f, "#f0a060"); leg(10, 6, c[2]);
    }
    if (id === 3) {   // Odin's raven, flapping
      const k = "#221c30", k2 = "#3c3454"; P.disc(6, 7, 3.4, 2.2, k, [k2, "#141020"]); P.disc(10, 5.5, 2, 1.8, k); P.px(10, 5, "#f2c94c"); P.px(12, 6, "#c99a2e"); P.px(13, 6, "#8a6a1c"); P.line(2, 7, 0, 8, k);
      if (f) { P.line(4, 6, 2, 1, k); P.line(7, 6, 7, 1, k2); } else { P.line(4, 8, 1, 10, k); P.line(7, 8, 8, 11, k2); }
    }
    if (id === 4) {   // Fenrir pup, grey wolf
      const c = ["#7d8496", "#b8bdc9", "#4f5566"]; P.disc(6, 8, 4, 2.4, c[0], [c[1], c[2]]); leg(10, 3, c[2]); leg(10, 6, c[2]);
      P.disc(10.5, 6, 2.6, 2.2, c[0], [c[1], c[2]]); P.rect(12, 6, 2, 2, c[1]); P.px(13, 6, "#2c1d2e"); P.line(9, 4, 9, 2, c[0]); P.line(11, 4, 11, 2, c[0]); P.px(10, 5, "#f2c94c");
      P.line(2, 7, 0, 5 + f, c[0]); P.px(0, 5 + f, c[1]);
    }
    if (id === 5) {   // Níðhöggr hatchling, a little green dragon
      const c = ["#4f9e52", "#8fd08a", "#2f6b35"]; P.disc(6, 8, 3.6, 2.4, c[0], [c[1], c[2]]); P.rect(5, 9, 3, 1, "#e9d39a"); leg(10, 4, c[2]); leg(10, 6, c[2]);
      P.disc(10.5, 5.5, 2.4, 2.1, c[0], [c[1], c[2]]); P.px(11, 5, "#ffe14d"); P.px(13, 6, c[2]); P.px(9, 3, "#e9d39a"); P.px(11, 3, "#e9d39a");
      P.line(5, 6, 3, 2 + f, "#7a5cff"); P.line(6, 6, 6, 2 + f, "#a48cff"); P.line(2, 8, 0, 9 - f, c[0]);
    }
    return P.finish();
  });
}
// ---------- greeting icons for farmer-to-farmer interactions (12 x 12) ----------
export function greetIcon(kind) {
  return memo("greet" + kind, () => {
    const P = painter(12, 12), skin = "#f6c49a", skin2 = "#d9925e";
    const palm = (ox) => { P.rect(ox + 1, 5, 5, 5, skin); for (let i = 0; i < 4; i++) P.rect(ox + 1 + i, 1 + (i === 0 || i === 3 ? 1 : 0), 1, 4, skin); P.line(ox, 6, ox - 1, 4, skin); P.rect(ox + 1, 9, 5, 1, skin2); };
    if (kind === "wave") { palm(4); P.line(1, 2, 0, 4, "#ffffff"); P.line(1, 7, 0, 9, "#ffffff"); P.line(11, 3, 11, 6, "#ffffff"); }
    if (kind === "cheer") { const g = "#ffd23f"; P.line(6, 0, 6, 11, g); P.line(0, 6, 11, 6, g); P.line(2, 2, 10, 10, "#ffb547"); P.line(10, 2, 2, 10, "#ffb547"); P.disc(6, 6, 2.2, 2.2, "#fff6b0"); }
    if (kind === "heart") { P.disc(3.5, 4, 2.6, 2.6, "#ff5f7e"); P.disc(8.5, 4, 2.6, 2.6, "#ff5f7e"); for (let y = 5; y < 11; y++) P.rect(1 + (y - 5), y, 10 - 2 * (y - 5), 1, "#ff5f7e"); P.px(3, 3, "#ffd0da"); }
    if (kind === "highfive") { palm(0); palm(6); P.px(5, 1, "#ffffff"); P.px(5, 3, "#ffd23f"); }
    return P.finish();
  });
}
