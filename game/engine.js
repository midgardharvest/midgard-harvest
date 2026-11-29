// The Midgard Harvest game engine: packs, planting, harvests, Rune Stones, sales, Gullinbursti, daily settlement.
// Amounts of ETH are integer micro-ETH (1 µΞ = 0.000001 ETH); MEAD amounts are plain numbers of tokens.
// `now` and `beacon` are injected so tests can run the clock and the randomness.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as R from "./rules.js";
import { futureRound, roundTime, uniform, beacon as drandBeacon } from "./random.js";

const U = 1e6, u = (eth) => Math.round(eth * U), toEth = (micro) => micro / U;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const lc = (a) => String(a || "").toLowerCase();

// Rune Stone pool for the first 30 days: 10M MEAD paid out from ~441k on day 1 easing to ~226k on day 30 (linear).
export function launchPool(dayIndex) {
  if (dayIndex < 0 || dayIndex >= 30) return 0;
  return Math.round(441_000 + ((226_000 - 441_000) * dayIndex) / 29);   // sums to ~10M over 30 days
}

export function createEngine({ roundReady = null, chain = false, testMeadPrice = 0.0000005, file = ":memory:", now = () => Date.now(), realNow = () => Date.now(), beacon = drandBeacon, testEth = 1, launchDay = null } = {}) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (wallet TEXT PRIMARY KEY, created INTEGER, eth INTEGER NOT NULL DEFAULT 0, claim_eth INTEGER NOT NULL DEFAULT 0,
      mead REAL NOT NULL DEFAULT 0, fert INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS boars (wallet TEXT PRIMARY KEY, bought INTEGER, level INTEGER NOT NULL DEFAULT 1, since INTEGER, feeds INTEGER NOT NULL DEFAULT 0, cut INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS packs (id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, tier TEXT NOT NULL, bought INTEGER NOT NULL, round INTEGER NOT NULL,
      rarity TEXT, status TEXT NOT NULL DEFAULT 'sealed', ref TEXT);
    CREATE INDEX IF NOT EXISTS packs_w ON packs(wallet, status);
    CREATE TABLE IF NOT EXISTS plots (wallet TEXT NOT NULL, slot INTEGER NOT NULL, pack INTEGER NOT NULL, planted INTEGER NOT NULL, ripe INTEGER NOT NULL,
      fert INTEGER NOT NULL DEFAULT 0, boar INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (wallet, slot));
    CREATE TABLE IF NOT EXISTS crops (id INTEGER PRIMARY KEY, wallet TEXT NOT NULL, tier TEXT NOT NULL, rarity TEXT NOT NULL, value INTEGER NOT NULL,
      ripe INTEGER NOT NULL, harvested INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'bag', sold_for TEXT);
    CREATE TABLE IF NOT EXISTS digs (crop INTEGER PRIMARY KEY, wallet TEXT NOT NULL, round INTEGER NOT NULL, day TEXT NOT NULL, level INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS stones (crop INTEGER PRIMARY KEY, wallet TEXT NOT NULL, day TEXT NOT NULL, tier TEXT, rarity TEXT, weight REAL NOT NULL,
      found INTEGER NOT NULL, amount REAL, claimed INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, pool REAL NOT NULL, paid REAL NOT NULL, leftover REAL NOT NULL, stones INTEGER NOT NULL, settled INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS coop (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, eth INTEGER NOT NULL, kind TEXT NOT NULL, wallet TEXT);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
  `);
  // columns added after the first release
  for (const col of ["meadhall INTEGER NOT NULL DEFAULT 0", "runes REAL NOT NULL DEFAULT 0"]) { try { db.exec("ALTER TABLE users ADD COLUMN " + col); } catch {} }
  for (const [t, col] of [["users", "dew INTEGER NOT NULL DEFAULT 0"], ["plots", "dew INTEGER NOT NULL DEFAULT 0"], ["crops", "brewed INTEGER NOT NULL DEFAULT 0"]]) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${col}`); } catch {} }   // Idunn's Dew and mead (game/midgard.js)
  const hooks = {};   // filled by attachLands
  const ready = roundReady || ((round) => realNow() >= roundTime(round) + 1000);   // is this drand round public yet?
  const tx = (fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  const one = (sql, ...a) => db.prepare(sql).get(...a), all = (sql, ...a) => db.prepare(sql).all(...a), run = (sql, ...a) => db.prepare(sql).run(...a);
  const meta = (k, d = null) => one("SELECT v FROM meta WHERE k = ?", k)?.v ?? d;
  const setMeta = (k, v) => run("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));
  if (launchDay && !meta("launchDay")) setMeta("launchDay", launchDay);

  function user(w) {
    w = lc(w); if (!/^0x[0-9a-f]{40}$/.test(w)) throw bad("Not a wallet address.");
    run("INSERT OR IGNORE INTO users (wallet, created, eth) VALUES (?, ?, ?)", w, now(), u(testEth));
    return one("SELECT * FROM users WHERE wallet = ?", w);
  }
  const coopIn = (eth, kind, w) => run("INSERT INTO coop (at, eth, kind, wallet) VALUES (?, ?, ?, ?)", now(), eth, kind, w || null);

  // ---------- packs ----------
  /** Test mode: pay from the test balance. On chain, `creditPack` is called by the event watcher instead. */
  function buyPacks(w, tier, qty = 1) {
    const p = R.pack(tier); if (!p) throw bad("Unknown pack.");
    qty = Math.floor(Number(qty)); if (!(qty >= 1 && qty <= 25)) throw bad("Buy 1 to 25 packs at a time.");
    return tx(() => {
      const me = user(w), cost = u(p.price) * qty;
      if (me.eth < cost) throw bad(`Not enough ETH: ${qty} × ${p.name} is ${toEth(cost)} ETH.`, 402);
      run("UPDATE users SET eth = eth - ? WHERE wallet = ?", cost, me.wallet);
      const ids = []; for (let i = 0; i < qty; i++) ids.push(Number(run("INSERT INTO packs (wallet, tier, bought, round) VALUES (?, ?, ?, ?)", me.wallet, tier, now(), futureRound(realNow())).lastInsertRowid));
      return { packs: ids, spent: toEth(cost) };
    });
  }
  function creditPack(w, tier, ref) {   // from a confirmed on-chain purchase; idempotent on ref
    if (one("SELECT 1 FROM packs WHERE ref = ?", ref)) return null;
    user(w); return Number(run("INSERT INTO packs (wallet, tier, bought, round, ref) VALUES (?, ?, ?, ?, ?)", lc(w), tier, now(), futureRound(realNow()), ref).lastInsertRowid);
  }
  /** Reveal sealed packs whose drand round is public. Returns the seeds revealed now. */
  async function reveal(w) {
    const sealed = all("SELECT * FROM packs WHERE wallet = ? AND status = 'sealed'", lc(w)), out = [];
    for (const p of sealed) {
      if (!ready(p.round)) continue;   // the beacon is not out yet: don't wait on the network
      let rnd; try { rnd = await beacon(p.round); } catch { continue; }   // round not out yet, try again later
      const rarity = R.rollRarity(uniform(rnd, "pack:" + p.id));
      // only report packs this call actually opened (two requests at once must not show the same seed twice)
      if (run("UPDATE packs SET rarity = ?, status = 'seed' WHERE id = ? AND status = 'sealed'", rarity, p.id).changes)
        out.push({ pack: p.id, tier: p.tier, rarity, round: p.round, crop: R.pack(p.tier).crops[R.rarityIndex(rarity)] });
    }
    return out;
  }

  // ---------- plot ----------
  function plant(w, packId, slot) {
    slot = Number(slot); if (!(Number.isInteger(slot) && slot >= 0 && slot < R.PLOT_SLOTS)) throw bad("Pick a plot slot from 0 to 24.");
    return tx(() => {
      const me = user(w), p = one("SELECT * FROM packs WHERE id = ? AND wallet = ?", Number(packId), me.wallet);
      if (!p) throw bad("That seed is not in your bag.", 404);
      if (p.status !== "seed") throw bad(p.status === "sealed" ? "That pack is still being opened. Try again in a few seconds." : "That seed was already planted.");
      if (one("SELECT 1 FROM plots WHERE wallet = ? AND slot = ?", me.wallet, slot)) throw bad("That slot is already growing something.");
      const b = one("SELECT bought FROM boars WHERE wallet = ?", me.wallet), t = now();
      run("INSERT INTO plots (wallet, slot, pack, planted, ripe, boar) VALUES (?, ?, ?, ?, ?, ?)", me.wallet, slot, p.id, t, t + R.growMs(p.tier, p.rarity), b && b.bought <= t ? 1 : 0);
      run("UPDATE packs SET status = 'planted' WHERE id = ?", p.id);
      const tended = hooks.onPlant ? hooks.onPlant(me.wallet, t) : null;
      hooks.chore?.(me.wallet, "plant", 1);   // a seed on your own plot tends one staked deed
      return { slot, ripe: t + R.growMs(p.tier, p.rarity), tended };
    });
  }
  function fertilize(w, slot) {
    return tx(() => {
      const me = user(w), s = one("SELECT pl.*, p.tier, p.rarity FROM plots pl JOIN packs p ON p.id = pl.pack WHERE pl.wallet = ? AND pl.slot = ?", me.wallet, Number(slot));
      if (!s) throw bad("Nothing is growing there.");
      if (s.fert >= R.FERT_MAX_PER_CROP) throw bad("A crop takes at most 2 Fertilizer.");
      if (me.fert < 1) throw bad("You have no Fertilizer.");
      if (now() >= s.ripe) throw bad("That crop is already ripe.");
      const cut = Math.round(R.growMs(s.tier, s.rarity) * R.FERT_CUT), ripe = Math.max(now(), s.ripe - cut);
      run("UPDATE plots SET fert = fert + 1, ripe = ? WHERE wallet = ? AND slot = ?", ripe, me.wallet, s.slot);
      run("UPDATE users SET fert = fert - 1 WHERE wallet = ?", me.wallet);
      return { slot: s.slot, ripe };
    });
  }
  function harvest(w, slot) {
    return tx(() => {
      const me = user(w), s = one("SELECT pl.*, p.tier, p.rarity FROM plots pl JOIN packs p ON p.id = pl.pack WHERE pl.wallet = ? AND pl.slot = ?", me.wallet, Number(slot));
      if (!s) throw bad("Nothing is growing there.");
      const t = now(); if (t < s.ripe) throw bad("Not ripe yet.");
      const value = u(R.cropValue(s.tier, s.rarity));
      run("INSERT INTO crops (id, wallet, tier, rarity, value, ripe, harvested) VALUES (?, ?, ?, ?, ?, ?, ?)", s.pack, me.wallet, s.tier, s.rarity, value, s.ripe, t);
      run("DELETE FROM plots WHERE wallet = ? AND slot = ?", me.wallet, s.slot);
      hooks.chore?.(me.wallet, "harvest", 1);
      let dig = false;
      if (s.boar && t - s.ripe <= R.RIPE_GRACE_H * 36e5) {
        const b = one("SELECT level FROM boars WHERE wallet = ?", me.wallet);
        run("INSERT INTO digs (crop, wallet, round, day, level) VALUES (?, ?, ?, ?, ?)", s.pack, me.wallet, futureRound(realNow()), R.dayId(t), b?.level || 1); dig = true;
      }
      return { crop: s.pack, tier: s.tier, rarity: s.rarity, name: R.pack(s.tier).crops[R.rarityIndex(s.rarity)], value: toEth(value), boarDigging: dig };
    });
  }
  /** Resolve pending boar digs whose drand round is public: 1 in 10 finds a Rune Stone. */
  async function resolveDigs(w) {
    const rows = all("SELECT d.*, c.tier, c.rarity, c.value FROM digs d JOIN crops c ON c.id = d.crop WHERE d.done = 0" + (w ? " AND d.wallet = ?" : ""), ...(w ? [lc(w)] : [])), found = [];
    for (const d of rows) {
      if (!ready(d.round)) continue;
      let rnd; try { rnd = await beacon(d.round); } catch { continue; }
      if (uniform(rnd, "dig:" + d.crop) < R.RUNE_CHANCE) {
        const weight = toEth(d.value) * R.BOAR_SIZE[d.level - 1];
        if (run("INSERT OR IGNORE INTO stones (crop, wallet, day, tier, rarity, weight, found) VALUES (?, ?, ?, ?, ?, ?, ?)", d.crop, d.wallet, d.day, d.tier, d.rarity, weight, now()).changes)
          found.push({ crop: d.crop, rarity: d.rarity, weight, day: d.day });
      }
      run("UPDATE digs SET done = 1 WHERE crop = ?", d.crop);
    }
    return found;
  }

  // ---------- selling ----------
  function sell(w, ids, venue, meadPriceEth = null) {
    if (!["dwarf", "mead"].includes(venue)) throw bad("Sell at the Dwarf Exchange (ETH) or the Mead Hall (MEAD).");
    if (venue === "mead" && !chain && !(meadPriceEth > 0)) meadPriceEth = testMeadPrice;   // practice: a fixed test price
    ids = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number))].slice(0, 200);
    return tx(() => {
      const me = user(w); let value = 0;
      for (const id of ids) { const c = one("SELECT * FROM crops WHERE id = ? AND wallet = ? AND status = 'bag'", id, me.wallet); if (!c) throw bad(`Crop ${id} is not in your bag.`); value += c.value; }
      const share = venue === "dwarf" ? R.SALE.dwarfExchange : R.SALE.meadHall, dues = venue === "dwarf" ? R.DUES.dwarfExchange : R.DUES.meadHall;
      for (const id of ids) run("UPDATE crops SET status = ?, sold_for = ? WHERE id = ?", venue === "dwarf" ? "sold_eth" : "sold_mead", venue, id);
      coopIn(Math.round(value * dues), venue === "dwarf" ? "dwarf dues" : "mead dues", me.wallet);
      hooks.chore?.(me.wallet, "sell", ids.length);
      if (venue === "dwarf") { const pay = Math.floor(value * share); run("UPDATE users SET claim_eth = claim_eth + ? WHERE wallet = ?", pay, me.wallet); return { sold: ids.length, eth: toEth(pay) }; }
      if (chain) {   // on chain the Barn buys the $MEAD at the live price when the wallet claims
        const owed = Math.floor(value * share); run("UPDATE users SET meadhall = meadhall + ? WHERE wallet = ?", owed, me.wallet);
        return { sold: ids.length, meadhallEth: toEth(owed) };
      }
      const mead = (toEth(value) * share) / meadPriceEth; run("UPDATE users SET mead = mead + ? WHERE wallet = ?", mead, me.wallet);
      return { sold: ids.length, mead };
    });
  }

  // ---------- Gullinbursti ----------
  function buyBoar(w) {
    return tx(() => {
      const me = user(w); if (one("SELECT 1 FROM boars WHERE wallet = ?", me.wallet)) throw bad("You already have Gullinbursti.");
      const cost = u(R.BOAR_PRICE_ETH); if (me.eth < cost) throw bad("Gullinbursti costs 0.01 ETH.", 402);
      run("UPDATE users SET eth = eth - ? WHERE wallet = ?", cost, me.wallet); coopIn(cost, "boar", me.wallet);
      run("INSERT INTO boars (wallet, bought, level, since) VALUES (?, ?, 1, ?)", me.wallet, now(), now());
      return boar(me.wallet);
    });
  }
  /** A boar bought on chain (BoarBought event); idempotent per wallet. */
  function creditBoar(w, at = now()) { user(w); return run("INSERT OR IGNORE INTO boars (wallet, bought, level, since) VALUES (?, ?, 1, ?)", lc(w), at, at).changes > 0; }
  const addRefill = (day, amount) => setMeta("refill:" + day, Number(meta("refill:" + day, 0)) + amount);
  const totals = (w) => { const r = one("SELECT claim_eth, meadhall, runes FROM users WHERE wallet = ?", lc(w)) || {}; return { dwarfEth: toEth(r.claim_eth || 0), meadhallEth: toEth(r.meadhall || 0), runesMead: r.runes || 0 }; };
  function boar(w) {
    const b = one("SELECT * FROM boars WHERE wallet = ?", lc(w)); if (!b) return null;
    const waitMs = R.boarWaitH(b.level) * 36e5, readyAt = b.level >= R.BOAR_MAX_LEVEL ? null : b.since + waitMs - b.cut;
    return { level: b.level, size: R.BOAR_SIZE[b.level - 1], readyAt, ready: readyAt != null && now() >= readyAt, feeds: b.feeds, feedCost: b.level, max: b.level >= R.BOAR_MAX_LEVEL };
  }
  /** Normal trainer: +1 guaranteed. Lucky trainer: 50/50 for +2 or nothing (a miss restarts the wait and feeds). */
  async function train(w, kind = "normal") {
    const b = boar(w); if (!b) throw bad("Get Gullinbursti first."); if (b.max) throw bad("Gullinbursti is at the top level.");
    if (!b.ready) throw bad("Gullinbursti is not ready to level up yet.");
    // only the first training to finish counts: the write checks the boar is still exactly as it was
    const start = one("SELECT level, since FROM boars WHERE wallet = ?", lc(w));
    const apply = (level) => { if (!run("UPDATE boars SET level = ?, since = ?, feeds = 0, cut = 0 WHERE wallet = ? AND level = ? AND since = ?", level, now(), lc(w), start.level, start.since).changes) throw bad("Gullinbursti was already trained. Wait for the next level."); };
    if (kind === "lucky") {
      if (b.level >= 9) throw bad("The lucky trainer is not offered at level 9.");
      const round = futureRound(realNow()); let rnd; for (let i = 0; i < 20 && !rnd; i++) { try { rnd = await beacon(round); } catch { await new Promise((r) => setTimeout(r, 1500)); } }
      if (!rnd) throw bad("Randomness is not available right now. Try again.", 503);
      const win = uniform(rnd, `lucky:${lc(w)}:${b.level}:${round}`) < 0.5;
      apply(win ? start.level + 2 : start.level);
      return { ...boar(w), lucky: win, round };
    }
    apply(start.level + 1);
    return boar(w);
  }
  /** Feed Fertilizer: cuts 25% of this level's wait; costs Fertilizer equal to the level; up to 3 feeds per level. */
  function feed(w) {
    return tx(() => {
      const me = user(w), b = boar(me.wallet); if (!b) throw bad("Get Gullinbursti first."); if (b.max || b.ready) throw bad("No wait to cut right now.");
      if (b.feeds >= 3) throw bad("Gullinbursti has had 3 feeds at this level.");
      if (me.fert < b.feedCost) throw bad(`Feeding at level ${b.level} costs ${b.feedCost} Fertilizer.`);
      run("UPDATE boars SET feeds = feeds + 1, cut = cut + ? WHERE wallet = ?", Math.round(R.boarWaitH(b.level) * 36e5 * 0.25), me.wallet);
      run("UPDATE users SET fert = fert - ? WHERE wallet = ?", b.feedCost, me.wallet);
      return boar(me.wallet);
    });
  }

  // ---------- daily settlement ----------
  function poolFor(day) {
    const ld = meta("launchDay"); if (!ld) return 0;
    const idx = Math.round((Date.parse(day) - Date.parse(ld)) / 864e5);
    return launchPool(idx) + Number(meta("refill:" + day, 0));
  }
  /** Settle every finished day: split its pool by stone weight (5% cap). Idempotent. */
  async function settle() {
    await resolveDigs();
    const today = R.dayId(now()), out = [];
    const days = all("SELECT DISTINCT day FROM stones WHERE day < ? AND day NOT IN (SELECT day FROM days)", today).map((r) => r.day);
    for (const day of days) {
      const stones = all("SELECT crop, weight FROM stones WHERE day = ?", day), pool = poolFor(day);
      const { paid, leftover } = R.splitPool(pool, stones);
      tx(() => {
        for (const p of paid) run("UPDATE stones SET amount = ? WHERE crop = ?", p.amount, p.crop);
        run("INSERT INTO days (day, pool, paid, leftover, stones, settled) VALUES (?, ?, ?, ?, ?, ?)", day, pool, pool - leftover, leftover, stones.length, now());
      });
      out.push({ day, pool, stones: stones.length, leftover });
    }
    return out;
  }
  function claimStones(w) {
    return tx(() => {
      const me = user(w), r = one("SELECT COALESCE(SUM(amount), 0) AS m, COUNT(*) AS n FROM stones WHERE wallet = ? AND amount IS NOT NULL AND claimed = 0", me.wallet);
      run("UPDATE stones SET claimed = 1 WHERE wallet = ? AND amount IS NOT NULL AND claimed = 0", me.wallet);
      run("UPDATE users SET mead = mead + ?, runes = runes + ? WHERE wallet = ?", r.m, r.m, me.wallet);
      return { stones: r.n, mead: r.m };
    });
  }

  // ---------- views ----------
  function state(w) {
    const me = user(w), t = now();
    return {
      wallet: me.wallet, now: t, day: R.dayId(t), settlesAt: R.dayStart(t) + 864e5,
      eth: toEth(me.eth), claimEth: toEth(me.claim_eth), meadhallEth: toEth(me.meadhall), runesMead: me.runes, mead: me.mead, fert: me.fert, dew: me.dew || 0,
      sealed: all("SELECT id, tier, round FROM packs WHERE wallet = ? AND status = 'sealed' ORDER BY id", me.wallet),
      seeds: all("SELECT id, tier, rarity FROM packs WHERE wallet = ? AND status = 'seed' ORDER BY id", me.wallet).map((p) => ({ ...p, crop: R.pack(p.tier).crops[R.rarityIndex(p.rarity)], growMs: R.growMs(p.tier, p.rarity) })),
      plot: all("SELECT pl.slot, pl.pack, pl.planted, pl.ripe, pl.fert, pl.dew, pl.boar, p.tier, p.rarity FROM plots pl JOIN packs p ON p.id = pl.pack WHERE pl.wallet = ?", me.wallet)
        .map((s) => ({ ...s, crop: R.pack(s.tier).crops[R.rarityIndex(s.rarity)], ripeNow: t >= s.ripe })),
      bag: all("SELECT id, tier, rarity, value, brewed FROM crops WHERE wallet = ? AND status = 'bag' ORDER BY id", me.wallet).map((c) => ({ ...c, value: toEth(c.value), name: R.pack(c.tier).crops[R.rarityIndex(c.rarity)] })),
      boar: boar(me.wallet),
      digging: one("SELECT COUNT(*) AS n FROM digs WHERE wallet = ? AND done = 0", me.wallet).n,
      stones: all("SELECT crop, day, rarity, weight, amount, claimed FROM stones WHERE wallet = ? ORDER BY found DESC LIMIT 50", me.wallet),
    };
  }
  function world() {
    const t = now(), day = R.dayId(t);
    return { day, settlesAt: R.dayStart(t) + 864e5, poolToday: poolFor(day), stonesToday: one("SELECT COUNT(*) AS n, COALESCE(SUM(weight),0) AS w FROM stones WHERE day = ?", day),
      coopEth: toEth(one("SELECT COALESCE(SUM(eth), 0) AS e FROM coop").e), farmers: one("SELECT COUNT(*) AS n FROM users").n,
      planted: one("SELECT COUNT(*) AS n FROM plots").n, harvested: one("SELECT COUNT(*) AS n FROM crops").n, lastDays: all("SELECT * FROM days ORDER BY day DESC LIMIT 7") };
  }
  const grantFert = (w, n) => { user(w); run("UPDATE users SET fert = fert + ? WHERE wallet = ?", n, lc(w)); };

  return { db, hooks, creditBoar, addRefill, totals, buyPacks, creditPack, reveal, plant, fertilize, harvest, resolveDigs, sell, buyBoar, boar, train, feed, settle, claimStones, state, world, grantFert, setMeta, meta, close: () => db.close() };
}
