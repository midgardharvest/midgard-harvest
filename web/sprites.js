// Midgard Harvest pixel sprites. Each sprite is a palette + rows of characters ("." = transparent).
// Drawn with imageSmoothing off, so they stay crisp at any whole-number scale.
export const PAL = {
  k: "#2a1c14", // outline
  // greens
  g: "#6cc24a", G: "#3e8a2c", l: "#9fe06a", f: "#7fa83a",
  // golds
  y: "#f2c94c", Y: "#c99a2e", h: "#fff1a8",
  // whites / silvers / blues
  w: "#eef3ff", W: "#b8c4dd", b: "#a9c8e8", B: "#e8f2ff", d: "#6b8fb8", c: "#7ff3ff", C: "#2fb7c9",
  // reds / oranges
  r: "#e5482f", R: "#ff8a5c", o: "#a8261b", e: "#ff6b1a",
  // purples
  p: "#9b6cd1", P: "#5e3d8f",
  // browns / soil / skin
  s: "#8a5a32", S: "#5a3420", t: "#b37a45", n: "#f0c8a0", N: "#c89468",
  // boar
  a: "#e8a93a", A: "#a9701c", z: "#ffd56b",
  // Heimdall
  m: "#c9ccd6", M: "#8a8f9e", u: "#3a5fb0", U: "#25407a", x: "#ffffff",
};

const S = (rows) => rows.map((r) => r.padEnd(16, "."));

export const CROPS = {
  barley: S([ // Asgard Barley · common
    "................",
    ".....y...y......",
    "....yY..yY..y...",
    "....yY..yY.yY...",
    ".....y...y.yY...",
    ".....f...f..y...",
    ".....f...f..f...",
    "......f.f..f....",
    "......f.f.f.....",
    ".......ff.f.....",
    ".......fff......",
    ".......ff.......",
    ".......f........",
    "................",
    "................",
    "................",
  ]),
  turnip: S([ // Frost Turnip · uncommon
    "................",
    "......G..G......",
    ".....GgG.gG.....",
    "....GggGGggG....",
    ".....GgggggG....",
    "......GgggG.....",
    ".......GgG......",
    "......wwWww.....",
    ".....wwwwwwW....",
    "....wwppwwwwW...",
    "....wppppwwwW...",
    "....wwppppwwW...",
    ".....wwwwwwW....",
    "......WwwWW.....",
    "........W.......",
    "................",
  ]),
  pepper: S([ // Ember Pepper · rare
    "................",
    ".......G........",
    "......GgG.......",
    ".....GgggG......",
    "......rrr.......",
    ".....rRrrr......",
    "....rRRrrrr.....",
    "....rRrrrrro....",
    "....rRrrrrro....",
    ".....rRrrro.....",
    ".....rrrrro.....",
    "......rrro......",
    "......rro.......",
    ".......o........",
    "................",
    "................",
  ]),
  pumpkin: S([ // Moon Pumpkin · epic
    "................",
    ".......G........",
    "......gG........",
    "....bbbBbbbb....",
    "...bBbbBbbBbb...",
    "..bBbbbBbbbBbd..",
    "..bBbbbBbbbBbd..",
    "..bBbbbBbbbBbd..",
    "..bBbbbBbbbBbd..",
    "..bbbbbBbbbbbd..",
    "...bbbbBbbbbd...",
    "....dddddddd....",
    "................",
    "................",
    "................",
    "................",
  ]),
  cabbage: S([ // Rune Cabbage · legendary
    "................",
    "......GGGG......",
    "....GGggggGG....",
    "...GggllllggG...",
    "..GgllcCcllggG..",
    "..GglllcClllgG..",
    "..GgllcCclllgG..",
    "..GglllcCcllgG..",
    "..GggllllllggG..",
    "...GggggggggG...",
    "....GGggggGG....",
    "......GGGG......",
    "................",
    "................",
    "................",
    "................",
  ]),
  apple: S([ // Idunn's Apple · mythic
    ".......h........",
    "..h....S....h...",
    ".......SG.......",
    "......SGgG......",
    "....yyyyyyy.....",
    "...yhhyyyyyY....",
    "..yhhyyyyyyyY...",
    "..yhyyyyyyyyY...",
    "..yyyyyyyyyyY...",
    "..yyyyyyyyyYY...",
    "...yyyyyyyyY....",
    "....YyyyyYY.....",
    ".h....YYY....h..",
    "................",
    "................",
    "................",
  ]),
};

export const STAGES = {
  seed: S(["", "", "", "", "", "", "", "", "", "", "......ssss......", ".....stttts.....", "....sSSSSSSs....", "", "", ""]),
  sprout: S(["", "", "", "", "", "", ".......l........", "......lgl.l.....", ".......gGlg.....", "........gG......", "........g.......", "......ssss......", ".....stttts.....", "....sSSSSSSs....", "", ""]),
  young: S(["", "", "", ".....l...l......", "....lgl.lgl.....", ".....gGlgG......", "...l..gGg..l....", "..lgl..g..lgl...", "...gGl.g.lGg....", ".....gGgGg......", ".......g........", "......ssss......", ".....stttts.....", "....sSSSSSSs....", "", ""]),
};

// Gullinbursti, Freyr's golden boar (24 x 16)
export const BOAR = [
  "............................",
  ".........z.z.z.z.z..........",
  "........zazazazazaz.........",
  "......kkaaaaaaaaaaaakk......",
  ".....kaaaaaaaaaaaaaaaak.kk..",
  "....kaaaaaaaaaaaaaaaaaakAak.",
  "...kaAaaaaaaaaaaaaaaaaaakak.",
  "..kaAaaaaaaaaaaaaaaaaaaaaak.",
  "..kaAaaaaaaaaaaaaaaaaaaaxkak",
  "..kaAAaaaaaaaaaaaaaaaaaaaank",
  "...kAAaaaaaaaaaaaaaaaaaaNnnk",
  "...kAAAaaaaaaaaaaaaaaaaahNNk",
  "....kAAAAaaaaaaaaaaaAAAkhk..",
  ".....kkAAkkkkkkkkkkAAkkk....",
  "......kAk.kAk....kAk.kAk....",
  "......kAk.kAk....kAk.kAk....",
  "......kkk.kkk....kkk.kkk....",
  "............................",
];

// Heimdall, the guide (16 x 24)
export const HEIMDALL = [
  "......MMMM......",
  ".....MmmmmM.....",
  "....MmmmmmmM.y..",
  "....MmMMMMmM.yY.",
  "....MnnnnnnM.yY.",
  "....knxnnxnk.yY.",
  "....knnnnnnk..Y.",
  ".....knNNnk...Y.",
  "......kyyk....y.",
  "....uuuyyuuu..y.",
  "...uuuuyyuuuu.y.",
  "..nuuuuyyuuuun..",
  "..nuUuuyyuuUun..",
  "..nuUuuyyuuUun..",
  "...uUuuyyuuUu...",
  "...uUUuyyuUUu...",
  "...UUUUyyUUUU...",
  "....SS....SS....",
  "....SS....SS....",
  "....SS....SS....",
  "...SSS....SSS...",
  "..kkkk....kkkk..",
  "................",
  "................",
];

export function draw(ctx, rows, x, y, scale = 4, pal = PAL) {
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    const c = rows[j][i]; if (c === "." || !pal[c]) continue;
    ctx.fillStyle = pal[c]; ctx.fillRect(x + i * scale, y + j * scale, scale, scale);
  }
}

// An isometric tile 32 x 16 (diamond), drawn pixel by pixel with a little texture.
export function tile(ctx, x, y, kind, scale = 3, seed = 1) {
  const cols = kind === "soil" ? ["#8a5a32", "#7a4b2a", "#9a6638", "#6e4224"] : ["#5fa83b", "#57a035", "#6db845", "#4f9330"];
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let j = 0; j < 16; j++) {
    const half = j < 8 ? (j + 1) * 2 : (16 - j) * 2;
    for (let i = 16 - half; i < 16 + half; i++) {
      const edge = i === 16 - half || i === 16 + half - 1 || j === 0 || j === 15;
      ctx.fillStyle = edge ? (kind === "soil" ? "#4a2a16" : "#3a7a24") : cols[Math.floor(rnd() * cols.length)];
      ctx.fillRect(x + i * scale, y + j * scale, scale, scale);
    }
  }
  // furrows on soil
  if (kind === "soil") { ctx.fillStyle = "#5a3420"; for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) ctx.fillRect(x + (10 + i * 2 - k * 2) * scale, y + (5 + i + k * 2) * scale / 1.6, scale, scale); }
}
