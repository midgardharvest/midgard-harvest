// Hearthlands in the game: deeds, Fert Decks and Fertilizer, tending, daily Co-op Rewards, Fertilizer export/import.
// On chain the deed state (owner, staked, deck) comes from the contracts via the watcher (syncDeed); in practice mode
// a farmer can take a test deed. Fertilizer and tending are counted by the game server, as the docs say.
import * as R from "./rules.js";

export const RARITY_NAMES = ["", "Common", "Rare", "Epic", "Legendary", "Mythic"];
export const REALMS = ["", "Midgard", "Niflheim", "Muspelheim", "Alfheim", "Asgard"];   // biome: look only
export const FERT_PER_DAY_PER_POINT = 0.5, STORAGE_DAYS = 3, TEND_DAYS = 7;
const DAY = 864e5;

export function attachLands(engine, { now, chain = false, practiceRewardsPerDay = 50_000 }) {
  const db = engine.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS deeds (id INTEGER PRIMARY KEY, wallet TEXT, rarity INTEGER NOT NULL DEFAULT 0, staked INTEGER NOT NULL DEFAULT 0,
      staked_since INTEGER, deck INTEGER NOT NULL DEFAULT 0, fert_at INTEGER, tended_until INTEGER NOT NULL DEFAULT 0, burned INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS reward_days (day TEXT PRIMARY KEY, pool REAL NOT NULL, fert INTEGER NOT NULL, deeds INTEGER NOT NULL, settled INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rewards (day TEXT NOT NULL, deed INTEGER NOT NULL, wallet TEXT NOT NULL, amount REAL NOT NULL, PRIMARY KEY (day, deed));
    CREATE TABLE IF NOT EXISTS exports (nonce INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS imports (ref TEXT PRIMARY KEY, wallet TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
  `);
  for (const col of ["rewards_total REAL NOT NULL DEFAULT 0"]) { try { db.exec("ALTER TABLE users ADD COLUMN " + col); } catch {} }
  const one = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const lc = (a) => String(a || "").toLowerCase(), bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
  const fert = (rarity) => (rarity ? 4 + rarity : 0);
  const dayIdx = (t) => Math.floor(R.dayStart(t) / DAY);

  // ---------- Fertilizer production with the network slowdown ----------
  /** 1 when Fertilizer in circulation is under 7 days of network output; 70% at 10 days; 50% at 14+ days. */
  function networkRate() {
    const daily = one("SELECT COALESCE(SUM(4 + rarity), 0) * ? AS d FROM deeds WHERE staked = 1 AND deck = 1 AND burned = 0", FERT_PER_DAY_PER_POINT).d;
    if (!daily) return 1;
    const circ = one("SELECT COALESCE(SUM(fert), 0) AS f FROM users").f, days = circ / daily;
    if (days <= 7) return 1; if (days >= 14) return 0.5;
    return days <= 10 ? 1 - 0.3 * (days - 7) / 3 : 0.7 - 0.2 * (days - 10) / 4;
  }
  const stored = (d, t = now()) => (!d.staked || !d.deck || d.burned ? 0 : Math.min(fert(d.rarity) * FERT_PER_DAY_PER_POINT * STORAGE_DAYS, ((t - d.fert_at) / DAY) * fert(d.rarity) * FERT_PER_DAY_PER_POINT * networkRate()));

  function claimFert(w) {
    const t = now(); let total = 0;
    for (const d of all("SELECT * FROM deeds WHERE wallet = ? AND staked = 1 AND deck = 1 AND burned = 0", lc(w))) {
      const s = stored(d, t), whole = Math.floor(s); if (!whole) continue;
      // keep the fraction: move fert_at forward only by the time that produced the whole units
      const used = (whole / s) * (t - d.fert_at);
      run("UPDATE deeds SET fert_at = ? WHERE id = ?", Math.round(d.fert_at + used), d.id); total += whole;
    }
    if (total) run("UPDATE users SET fert = fert + ? WHERE wallet = ?", total, lc(w));
    return { fertilizer: total };
  }

  // ---------- tending: each seed planted tends one staked deed for 7 days ----------
  function tend(w, t = now()) {
    const today = dayIdx(t);
    const d = one("SELECT id FROM deeds WHERE wallet = ? AND staked = 1 AND burned = 0 AND tended_until < ? ORDER BY tended_until ASC, rarity DESC, id ASC LIMIT 1", lc(w), today + TEND_DAYS);
    if (!d) return null;
    run("UPDATE deeds SET tended_until = ? WHERE id = ?", today + TEND_DAYS, d.id);
    return d.id;
  }

  // ---------- daily Co-op Rewards ----------
  const rewardsPool = (day) => (chain ? Number(engine.meta("rewards:" + day, 0)) : practiceRewardsPerDay) + Number(engine.meta("rewards:carry", 0));
  /** Splits each finished day's pool by Fertility among deeds tended that day and staked the whole day. */
  function settleRewards() {
    const today = R.dayId(now()), out = [];
    let last = engine.meta("rewards:last");
    if (!last) { engine.setMeta("rewards:last", today); return out; }
    for (let t = Date.parse(last) + DAY; t <= Date.parse(today); t += DAY) {
      const day = new Date(t - DAY).toISOString().slice(0, 10), start = Date.parse(day + "T14:00:00Z"), idx = Math.floor(start / DAY);
      if (one("SELECT 1 FROM reward_days WHERE day = ?", day)) continue;
      const deeds = all("SELECT id, wallet, rarity FROM deeds WHERE staked = 1 AND burned = 0 AND staked_since <= ? AND tended_until > ? AND tended_until - ? <= ?", start, idx, idx, TEND_DAYS);
      const pool = rewardsPool(day), totalF = deeds.reduce((s, d) => s + fert(d.rarity), 0);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (!totalF) engine.setMeta("rewards:carry", pool);   // nobody tended: the day rolls over
        else {
          engine.setMeta("rewards:carry", 0);
          for (const d of deeds) {
            const amt = (pool * fert(d.rarity)) / totalF;
            run("INSERT INTO rewards (day, deed, wallet, amount) VALUES (?, ?, ?, ?)", day, d.id, d.wallet, amt);
            run("UPDATE users SET rewards_total = rewards_total + ? WHERE wallet = ?", amt, d.wallet);
          }
        }
        run("INSERT INTO reward_days (day, pool, fert, deeds, settled) VALUES (?, ?, ?, ?, ?)", day, pool, totalF, deeds.length, now());
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      out.push({ day, pool, deeds: deeds.length });
    }
    engine.setMeta("rewards:last", today);
    return out;
  }

  // ---------- export / import ----------
  /** Per 24h: half the daily output of the wallet's decks (run in the last 7 days), rounded down. */
  function exportLimit(w) {
    const daily = one("SELECT COALESCE(SUM(4 + rarity), 0) * ? AS d FROM deeds WHERE wallet = ? AND deck = 1 AND burned = 0", FERT_PER_DAY_PER_POINT, lc(w)).d;
    const used = one("SELECT COALESCE(SUM(amount), 0) AS n FROM exports WHERE wallet = ? AND at > ?", lc(w), now() - DAY).n
      + one("SELECT COALESCE(SUM(amount), 0) AS n FROM imports WHERE wallet = ? AND at > ?", lc(w), now() - DAY).n;
    return { limit: Math.floor(daily / 2), used, left: Math.max(0, Math.floor(daily / 2) - used) };
  }
  /** Takes Fertilizer out of the Bag and returns a voucher nonce to be signed for MidgardItems.exportItems. */
  function exportFert(w, amount) {
    amount = Math.floor(Number(amount)); if (!(amount >= 1)) throw bad("Export at least 1 Fertilizer.");
    const me = engine.state(w), lim = exportLimit(w);
    if (amount > lim.left) throw bad(`You can export ${lim.left} more Fertilizer in the next 24 hours.`);
    if (me.fert < amount) throw bad("Not enough Fertilizer in your Bag.");
    run("UPDATE users SET fert = fert - ? WHERE wallet = ?", amount, lc(w));
    const nonce = Number(run("INSERT INTO exports (wallet, amount, at) VALUES (?, ?, ?)", lc(w), amount, now()).lastInsertRowid);
    return { nonce, amount };
  }
  function importFert(w, amount, ref) {   // from an Imported event
    if (one("SELECT 1 FROM imports WHERE ref = ?", ref)) return false;
    engine.state(w); run("INSERT INTO imports (ref, wallet, amount, at) VALUES (?, ?, ?, ?)", ref, lc(w), amount, now());
    run("UPDATE users SET fert = fert + ? WHERE wallet = ?", amount, lc(w)); return true;
  }

  // ---------- deed state ----------
  /** From the chain watcher: owner/staker, rarity, staked, deck, burned. */
  function syncDeed(id, patch) {
    const d = one("SELECT * FROM deeds WHERE id = ?", id);
    if (!d) run("INSERT INTO deeds (id) VALUES (?)", id);
    if (patch.wallet) patch = { ...patch, wallet: lc(patch.wallet) };   // addresses are stored lowercase
    const cur = one("SELECT * FROM deeds WHERE id = ?", id), t = patch.at ?? now();
    const next = { ...cur, ...patch };
    if (patch.staked === 1 && !cur.staked) next.staked_since = t;
    if (patch.staked === 0) { next.deck = 0; next.tended_until = 0; }
    if (patch.deck === 1 && !cur.deck) next.fert_at = t;
    if (patch.wallet && lc(patch.wallet) !== cur.wallet) { next.tended_until = 0; next.wallet = lc(patch.wallet); }
    run("UPDATE deeds SET wallet = ?, rarity = ?, staked = ?, staked_since = ?, deck = ?, fert_at = ?, tended_until = ?, burned = ? WHERE id = ?",
      next.wallet, next.rarity, next.staked, next.staked_since, next.deck, next.fert_at, next.tended_until, next.burned, id);
  }

  // ---------- practice-mode actions (on chain these are wallet transactions) ----------
  function testDeed(w) {
    if (chain) throw bad("Deeds come from the Hearthlands contract.", 409);
    if (one("SELECT COUNT(*) AS n FROM deeds WHERE wallet = ? AND burned = 0", lc(w)).n >= 3) throw bad("Practice farms get up to 3 test deeds.");
    const u = Math.random(), rarity = u < 0.467 ? 1 : u < 0.734 ? 2 : u < 0.9 ? 3 : u < 0.967 ? 4 : 5;
    const id = 1_000_000 + Number(one("SELECT COALESCE(MAX(id), 1000000) - 1000000 + 1 AS n FROM deeds WHERE id > 1000000").n);
    syncDeed(id, { wallet: w, rarity, staked: 0, deck: 0, burned: 0 });
    return { id, rarity: RARITY_NAMES[rarity], fertility: fert(rarity) };
  }
  const practiceOnly = () => { if (chain) throw bad("Do this with your wallet.", 409); };
  const mine = (w, id) => { const d = one("SELECT * FROM deeds WHERE id = ? AND wallet = ? AND burned = 0", Number(id), lc(w)); if (!d) throw bad("That deed is not yours.", 404); return d; };
  function testStake(w, id) { practiceOnly(); const d = mine(w, id); if (d.staked) throw bad("Already staked."); syncDeed(d.id, { staked: 1 }); return { staked: d.id }; }
  function testUnstake(w, id) { practiceOnly(); const d = mine(w, id); if (!d.staked) throw bad("Not staked."); claimFert(w); syncDeed(d.id, { staked: 0 }); return { unstaked: d.id }; }
  function testDeck(w, id) { practiceOnly(); const d = mine(w, id); if (!d.staked) throw bad("Stake the deed first."); if (d.deck) throw bad("This deed already has a Fert Deck.");
    const me = engine.state(w); if (me.eth < 0.01) throw bad("A Fert Deck costs 0.01 ETH.", 402); run("UPDATE users SET eth = eth - 10000 WHERE wallet = ?", lc(w)); syncDeed(d.id, { deck: 1 }); return { deck: d.id }; }
  function claimRewardsPractice(w) {
    practiceOnly(); const r = one("SELECT rewards_total, runes FROM users WHERE wallet = ?", lc(w));
    const claimedKey = "rewards:claimed:" + lc(w), done = Number(engine.meta(claimedKey, 0)), gross = (r?.rewards_total || 0) - done;
    if (gross <= 0) throw bad("No Co-op Rewards to claim yet.");
    engine.setMeta(claimedKey, r.rewards_total); run("UPDATE users SET mead = mead + ? WHERE wallet = ?", gross * 0.9, lc(w));
    return { gross, paid: gross * 0.9 };
  }

  function view(w) {
    const t = now(), today = dayIdx(t);
    return {
      deeds: all("SELECT * FROM deeds WHERE wallet = ? AND burned = 0 ORDER BY rarity DESC, id", lc(w)).map((d) => ({
        id: d.id, rarity: RARITY_NAMES[d.rarity] || "Unrevealed", realm: REALMS[d.rarity] || "", fertility: fert(d.rarity), staked: !!d.staked, deck: !!d.deck,
        fertStored: +stored(d, t).toFixed(2), fertCap: fert(d.rarity) * FERT_PER_DAY_PER_POINT * STORAGE_DAYS, tendedDays: Math.max(0, d.tended_until - today) })),
      networkRate: networkRate(), export: exportLimit(w),
      rewardsTotal: one("SELECT rewards_total AS r FROM users WHERE wallet = ?", lc(w))?.r || 0,
      rewardsDays: all("SELECT day, SUM(amount) AS amount FROM rewards WHERE wallet = ? GROUP BY day ORDER BY day DESC LIMIT 7", lc(w)),
    };
  }

  /** Deeds still marked unrevealed, for the watcher to refresh after the reveal. */
  const unrevealed = (limit = 50) => all("SELECT id FROM deeds WHERE rarity = 0 AND burned = 0 ORDER BY id LIMIT ?", limit).map((r) => r.id);

  return { unrevealed, tend, claimFert, settleRewards, exportFert, importFert, exportLimit, syncDeed, testDeed, testStake, testUnstake, testDeck, claimRewardsPractice, view, networkRate };
}
