// Life in Midgard: weather from the gods, Huginn & Muninn's daily errands, and mead barrels.
// None of this creates ETH or $MEAD. Rewards are Idunn's Dew, an in-game drop that speeds up one crop and
// cannot be exported (Fertilizer stays the Hearthlands' own resource), and brewing keeps a crop's value as it is.
import crypto from "node:crypto";
import * as R from "./rules.js";

export const HOUR = 36e5;
export const STORM_CUT = 0.2;            // a storm takes 20% off the time every growing crop still needs
export const BREW_MS = 4 * HOUR, BARREL_SIZE = 3;
export const DEW_CUT = 0.25, DEW_MAX_PER_CROP = 1;
export const WEATHER = {
  clear: { name: "Clear skies", icon: "☀️", note: "A fine day to farm." },
  rain: { name: "Rain", icon: "🌧️", note: "Soft rain over Midgard." },
  snow: { name: "Fimbulwinter snow", icon: "❄️", note: "A breath of the great winter. It looks cold, but your crops are fine." },
  storm: { name: "Thor's storm", icon: "⛈️", note: "Thor rides over Midgard: every growing crop grows 20% faster." },
};
const u32 = (s) => crypto.createHash("sha256").update(s).digest().readUInt32BE(0) / 2 ** 32;

/** The weather is fixed for every hour by a public hash, so anyone can check the forecast and nobody can change it. */
export function weatherOf(hourIndex) {
  const x = u32("midgard-weather:" + hourIndex);
  return x < 0.1 ? "storm" : x < 0.3 ? "rain" : x < 0.4 ? "snow" : "clear";
}

/** Huginn & Muninn's three errands for a wallet on a farm day: plant, harvest, then sell or brew. */
export function errandsFor(wallet, day) {
  const x = (k) => u32(`ravens:${wallet}:${day}:${k}`);
  return [
    { kind: "plant", need: 2 + Math.floor(x(0) * 4), text: (n) => `Plant ${n} seeds` },
    { kind: "harvest", need: 2 + Math.floor(x(1) * 4), text: (n) => `Harvest ${n} crops` },
    x(2) < 0.5 ? { kind: "sell", need: 1 + Math.floor(x(3) * 3), text: (n) => `Sell ${n} crop${n === 1 ? "" : "s"}` } : { kind: "brew", need: 1, text: () => "Brew a barrel of mead" },
  ].map((e) => ({ kind: e.kind, need: e.need, text: e.text(e.need) }));
}

export function attachMidgard(engine, { now }) {
  const db = engine.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS chores (wallet TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (wallet, day, kind));
    CREATE TABLE IF NOT EXISTS errand_claims (wallet TEXT NOT NULL, day TEXT NOT NULL, idx INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (wallet, day, idx));
    CREATE TABLE IF NOT EXISTS barrels (wallet TEXT PRIMARY KEY, crops TEXT NOT NULL, started INTEGER NOT NULL, done INTEGER NOT NULL);
  `);
  const one = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const lc = (a) => String(a || "").toLowerCase(), bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
  const tx = (fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  const user = (w) => { engine.state(w); return one("SELECT * FROM users WHERE wallet = ?", lc(w)); };

  // ---------- weather ----------
  function weather(t = now()) {
    const h = Math.floor(t / HOUR), kind = weatherOf(h);
    const next = []; for (let i = 1; i <= 12; i++) next.push({ at: (h + i) * HOUR, kind: weatherOf(h + i) });
    const storm = next.find((n) => n.kind === "storm");
    return { kind, ...WEATHER[kind], since: h * HOUR, until: (h + 1) * HOUR, next: next.slice(0, 6), nextStorm: storm ? storm.at : null };
  }
  /** Called every few seconds by the server: when a storm hour starts, it speeds up every growing crop once (also for farmers who are offline). */
  function weatherTick(t = now()) {
    const h = Math.floor(t / HOUR); if (weatherOf(h) !== "storm") return null;
    return tx(() => {
      if (engine.meta("storm:" + h)) return null;
      engine.setMeta("storm:" + h, t);
      const r = run("UPDATE plots SET ripe = ripe - CAST((ripe - ?) * ? AS INTEGER) WHERE ripe > ?", t, STORM_CUT, t);
      return { hour: h, crops: Number(r.changes) };
    });
  }

  // ---------- chores and the ravens' errands ----------
  const chore = (w, kind, n = 1) => run("INSERT INTO chores (wallet, day, kind, n) VALUES (?, ?, ?, ?) ON CONFLICT(wallet, day, kind) DO UPDATE SET n = n + excluded.n", lc(w), R.dayId(now()), kind, n);
  function errands(w) {
    const day = R.dayId(now()), list = errandsFor(lc(w), day);
    const done = Object.fromEntries(all("SELECT kind, n FROM chores WHERE wallet = ? AND day = ?", lc(w), day).map((r) => [r.kind, r.n]));
    const claimed = new Set(all("SELECT idx FROM errand_claims WHERE wallet = ? AND day = ?", lc(w), day).map((r) => r.idx));
    const items = list.map((e, i) => ({ ...e, have: Math.min(e.need, done[e.kind] || 0), done: (done[e.kind] || 0) >= e.need, claimed: claimed.has(i) }));
    return { day, resetsAt: R.dayStart(now()) + 864e5, items, bonus: { claimed: claimed.has(3), ready: items.every((e) => e.claimed) }, reward: 1, bonusReward: 1 };
  }
  /** Claim one errand (0-2), or the bonus for all three (3). Each gives 1 Idunn's Dew. */
  function claimErrand(w, idx) {
    idx = Number(idx); if (![0, 1, 2, 3].includes(idx)) throw bad("Pick an errand.");
    return tx(() => {
      const me = user(w), e = errands(me.wallet);
      if (idx < 3 && !e.items[idx].done) throw bad("The ravens are still waiting for that one.");
      if (idx === 3 && !e.bonus.ready) throw bad("Finish all three errands first.");
      if (!run("INSERT OR IGNORE INTO errand_claims (wallet, day, idx, at) VALUES (?, ?, ?, ?)", me.wallet, e.day, idx, now()).changes) throw bad("Already claimed today.");
      run("UPDATE users SET dew = dew + 1 WHERE wallet = ?", me.wallet);
      return { dew: one("SELECT dew FROM users WHERE wallet = ?", me.wallet).dew, gained: 1 };
    });
  }

  // ---------- Idunn's Dew: cuts 25% of a crop's full grow time, one per crop ----------
  function useDew(w, slot) {
    return tx(() => {
      const me = user(w), s = one("SELECT pl.*, p.tier, p.rarity FROM plots pl JOIN packs p ON p.id = pl.pack WHERE pl.wallet = ? AND pl.slot = ?", me.wallet, Number(slot));
      if (!s) throw bad("Nothing is growing there.");
      if (s.dew >= DEW_MAX_PER_CROP) throw bad("This crop already had Idunn's Dew.");
      if (me.dew < 1) throw bad("You have no Idunn's Dew. The ravens give some for their errands.");
      if (now() >= s.ripe) throw bad("That crop is already ripe.");
      const ripe = Math.max(now(), s.ripe - Math.round(R.growMs(s.tier, s.rarity) * DEW_CUT));
      if (!run("UPDATE plots SET dew = dew + 1, ripe = ? WHERE wallet = ? AND slot = ? AND dew < ?", ripe, me.wallet, s.slot, DEW_MAX_PER_CROP).changes) throw bad("This crop already had Idunn's Dew.");
      run("UPDATE users SET dew = dew - 1 WHERE wallet = ?", me.wallet);
      return { slot: s.slot, ripe };
    });
  }

  // ---------- mead barrels: brew up to 3 crops for 4 hours ----------
  function barrel(w) {
    const b = one("SELECT * FROM barrels WHERE wallet = ?", lc(w)); if (!b) return null;
    const ids = JSON.parse(b.crops);
    const crops = all(`SELECT id, tier, rarity, value FROM crops WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids).map((c) => ({ ...c, value: c.value / 1e6, name: R.pack(c.tier).crops[R.rarityIndex(c.rarity)] }));
    return { crops, started: b.started, done: b.done, ready: now() >= b.done, dew: ids.length >= BARREL_SIZE ? 1 : 0 };
  }
  function brew(w, ids) {
    ids = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number))].filter(Number.isInteger);
    if (!ids.length || ids.length > BARREL_SIZE) throw bad(`Put 1 to ${BARREL_SIZE} crops in the barrel.`);
    return tx(() => {
      const me = user(w); if (one("SELECT 1 FROM barrels WHERE wallet = ?", me.wallet)) throw bad("Your barrel is already brewing.");
      for (const id of ids) {
        const c = one("SELECT status, brewed FROM crops WHERE id = ? AND wallet = ?", id, me.wallet);
        if (!c || c.status !== "bag") throw bad(`Crop ${id} is not in your bag.`);
        if (c.brewed) throw bad("That crop is already mead.");
      }
      for (const id of ids) run("UPDATE crops SET status = 'brewing' WHERE id = ? AND wallet = ? AND status = 'bag'", id, me.wallet);
      const t = now(); run("INSERT INTO barrels (wallet, crops, started, done) VALUES (?, ?, ?, ?)", me.wallet, JSON.stringify(ids), t, t + BREW_MS);
      chore(me.wallet, "brew", 1);
      return barrel(me.wallet);
    });
  }
  /** Tap a finished barrel: the crops come back as mead (same value) and a full barrel leaves 1 Idunn's Dew. */
  function tapBarrel(w) {
    return tx(() => {
      const me = user(w), b = barrel(me.wallet);
      if (!b) throw bad("Nothing is brewing.");
      if (!b.ready) throw bad("The mead is not ready yet.");
      for (const c of b.crops) run("UPDATE crops SET status = 'bag', brewed = ? WHERE id = ? AND wallet = ? AND status = 'brewing'", now(), c.id, me.wallet);
      run("DELETE FROM barrels WHERE wallet = ?", me.wallet);
      if (b.dew) run("UPDATE users SET dew = dew + ? WHERE wallet = ?", b.dew, me.wallet);
      return { mead: b.crops.length, dew: b.dew };
    });
  }

  return { weather, weatherTick, chore, errands, claimErrand, useDew, barrel, brew, tapBarrel };
}
