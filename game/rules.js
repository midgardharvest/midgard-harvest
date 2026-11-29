// Midgard Harvest game rules: one source of truth for the server, the client and the docs.
// The economy follows the onchain farming genre: seed packs, rarity odds, grow times, sale rates and a digging boar.
// Names and art are our own.

export const DAY_CUTOFF_UTC_HOUR = 14;           // every farm day closes at 14:00 UTC
export const PLOT_SLOTS = 25;                     // 5 x 5
export const SALE = { meadHall: 0.94, dwarfExchange: 0.92 };   // share of crop value paid (MEAD / ETH)
export const DUES = { meadHall: 0.06, dwarfExchange: 0.08 };   // the rest goes to the Mead Co-op
export const BOAR_PRICE_ETH = 0.01;
export const RUNE_CHANCE = 0.1;                   // 1 in 10 harvests with a boar finds a Rune Stone
export const RUNE_CAP = 0.05;                     // no single stone takes more than 5% of a day's pool
export const RIPE_GRACE_H = 48;                   // harvest within 48h of ripening or the stone is lost (crop still sells)
export const FERT_CUT = 0.25, FERT_MAX_PER_CROP = 2;

// rarity: odds and value multiple of the pack price
export const RARITIES = [
  { id: "common", name: "Common", odds: 0.45, mult: 0.5 },
  { id: "uncommon", name: "Uncommon", odds: 0.31, mult: 1 },
  { id: "rare", name: "Rare", odds: 0.15, mult: 1.6 },
  { id: "epic", name: "Epic", odds: 0.06, mult: 2 },
  { id: "legendary", name: "Legendary", odds: 0.025, mult: 3 },
  { id: "mythic", name: "Mythic", odds: 0.005, mult: 5 },
];

// grow time in minutes per pack tier and rarity (bigger packs grow a little faster)
const T = (c, u, r, e, l, m) => [c, u, r, e, l, m];
export const PACKS = [
  { id: "wood", name: "Wood pack", price: 0.005, grow: T(72, 144, 230, 288, 432, 720),
    crops: ["Ash Barley", "Hearth Potato", "Frost Cabbage", "Ember Carrot", "Valkyrie Kale", "Bifrost Chard"] },
  { id: "iron", name: "Iron pack", price: 0.01, grow: T(70, 139, 223, 278, 418, 696),
    crops: ["Asgard Wheat", "Troll Parsnip", "Moss Broccoli", "Ember Pepper", "Sunwheel Choke", "Starbloom"] },
  { id: "silver", name: "Silver pack", price: 0.05, grow: T(65, 130, 207, 259, 389, 648),
    crops: ["Fjord Leek", "Rune Onion", "Moon Squash", "Frost Turnip", "Thunder Pepper", "Moon Pumpkin"] },
  { id: "gold", name: "Gold pack", price: 0.1, grow: T(62, 125, 200, 250, 374, 624),
    crops: ["Dwarf Sprouts", "Mead Rhubarb", "Blood Tomato", "Rune Cabbage", "Lightning Radish", "Star Turnip"] },
  { id: "rune", name: "Rune pack", price: 0.25, grow: T(60, 120, 192, 240, 360, 600),
    crops: ["Idunn Ginger", "Ember Beet", "Jotun Pumpkin", "Night Aubergine", "Golden Barley", "Idunn's Apple"] },
];

// Gullinbursti levels: stone size multiplier; the wait to the next level is 16h x level
export const BOAR_SIZE = [1, 1.35, 1.7, 2.05, 2.4, 2.52, 2.64, 2.76, 2.88, 3.0];
export const BOAR_MAX_LEVEL = 10;
export const boarWaitH = (level) => (level >= BOAR_MAX_LEVEL ? Infinity : 16 * level);

export const pack = (id) => PACKS.find((p) => p.id === id);
export const rarityIndex = (id) => RARITIES.findIndex((r) => r.id === id);

/** Rarity from a uniform number u in [0,1). Odds sum to exactly 1. */
export function rollRarity(u) {
  let acc = 0;
  for (const r of RARITIES) { acc += r.odds; if (u < acc) return r.id; }
  return RARITIES[RARITIES.length - 1].id;
}

/** Value of a crop in ETH. */
export const cropValue = (packId, rarityId) => pack(packId).price * RARITIES[rarityIndex(rarityId)].mult;

/** Grow time in ms after up to 2 Fertilizer (each cuts 25% of the full time). */
export function growMs(packId, rarityId, fert = 0) {
  const base = pack(packId).grow[rarityIndex(rarityId)] * 60_000;
  return Math.round(base * (1 - FERT_CUT * Math.min(fert, FERT_MAX_PER_CROP)));
}

/** Expected seed value as a share of the pack price (for docs and tests): 99.5%. */
export const expectedValueShare = () => RARITIES.reduce((s, r) => s + r.odds * r.mult, 0);

/** Start of the farm day (14:00 UTC) that contains time t. */
export function dayStart(t = Date.now()) {
  const d = new Date(t), s = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), DAY_CUTOFF_UTC_HOUR);
  return t >= s ? s : s - 864e5;
}
export const dayId = (t = Date.now()) => new Date(dayStart(t)).toISOString().slice(0, 10);

/** Split a day's Rune Stone pool by weight with a 5% cap per stone; what the cap holds back stays in the pool. */
export function splitPool(pool, stones) {
  const total = stones.reduce((s, x) => s + x.weight, 0);
  if (!total || !pool) return { paid: stones.map((x) => ({ ...x, amount: 0 })), leftover: pool };
  const cap = pool * RUNE_CAP;
  const paid = stones.map((x) => ({ ...x, amount: Math.min(cap, (pool * x.weight) / total) }));
  return { paid, leftover: pool - paid.reduce((s, x) => s + x.amount, 0) };
}
