// Social layer: invite links (both farmers get Idunn's Dew when the new farmer opens a first pack) and Sagas
// (achievements). Nothing here creates ETH or $MEAD: Dew is an in-game item and Sagas are badges.
import crypto from "node:crypto";

export const INVITE_DEW = 2, INVITE_CAP = 25;   // Dew for each side; an inviter is rewarded for at most 25 farmers

// Every Saga is a check over data the game already keeps. Once a Saga is earned it is kept forever.
export const SAGAS = [
  { id: "first-seed", name: "First Furrow", text: "Plant your first seed." },
  { id: "first-harvest", name: "Harvest Home", text: "Harvest your first crop." },
  { id: "full-field", name: "Every Furrow Full", text: "Have all 25 plots growing at once." },
  { id: "rare-find", name: "Freyr Smiles", text: "Open an Epic, Legendary or Mythic seed." },
  { id: "mythic", name: "Touched by the Gods", text: "Open a Mythic seed." },
  { id: "boar", name: "Golden Bristles", text: "Bring Gullinbursti to your farm." },
  { id: "rune-stone", name: "Runecarver", text: "Have Gullinbursti dig up a Rune Stone." },
  { id: "boar-5", name: "Boar of Legend", text: "Train Gullinbursti to level 5." },
  { id: "brewer", name: "Mead-Maker", text: "Tap your first barrel of mead." },
  { id: "master-brewer", name: "Master of the Mead Hall", text: "Brew 30 mead." },
  { id: "ravens", name: "Odin's Favourite", text: "Finish all three ravens' errands in one day." },
  { id: "bifrost", name: "Bifröst Walker", text: "Cross the Bifröst to Asgard." },
  { id: "hundred", name: "Breadbasket of Midgard", text: "Harvest 100 crops." },
  { id: "friend", name: "Hearth-Friend", text: "Invite a farmer who opens a seed pack." },
];

export function attachSocial(engine, { now }) {
  const db = engine.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS invites (wallet TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS invited (wallet TEXT PRIMARY KEY, by TEXT NOT NULL, at INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sagas (wallet TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (wallet, id));
  `);
  const one = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const lc = (a) => String(a || "").toLowerCase(), bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
  const tx = (fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };

  // ---------- invites ----------
  function codeFor(w) {
    w = lc(w); const row = one("SELECT code FROM invites WHERE wallet = ?", w); if (row) return row.code;
    for (let i = 0; ; i++) {   // 8 letters from a hash of the wallet; a collision just salts again
      const c = crypto.createHash("sha256").update(w + ":" + i).digest("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
      if (!one("SELECT 1 FROM invites WHERE code = ?", c)) { run("INSERT INTO invites (wallet, code) VALUES (?, ?)", w, c); return c; }
    }
  }
  const opened = (w) => !!one("SELECT 1 FROM packs WHERE wallet = ? AND status != 'sealed' LIMIT 1", lc(w));
  /** A new farmer accepts an invite code. Only before their first pack, only once, never their own. */
  function accept(w, code) {
    w = lc(w); code = String(code || "").trim();
    if (!/^[a-zA-Z0-9]{8}$/.test(code)) throw bad("That invite link is not valid.");
    return tx(() => {
      const by = one("SELECT wallet FROM invites WHERE code = ?", code)?.wallet;
      if (!by) throw bad("That invite link is not valid.");
      if (by === w) throw bad("That is your own invite link.");
      if (one("SELECT 1 FROM invited WHERE wallet = ?", w)) throw bad("You already joined with an invite.");
      if (one("SELECT 1 FROM packs WHERE wallet = ? LIMIT 1", w)) throw bad("Invites are for new farmers, before their first seed pack.");
      run("INSERT INTO invited (wallet, by, at) VALUES (?, ?, ?)", w, by, now());
      return { ok: true };
    });
  }
  /** Pays the invite once the new farmer has opened a pack. Called from GET /api/me; safe to call any number of times. */
  function settleInvite(w) {
    w = lc(w); const row = one("SELECT * FROM invited WHERE wallet = ? AND paid = 0", w);
    if (!row || !opened(w)) return null;
    return tx(() => {
      if (!run("UPDATE invited SET paid = 1 WHERE wallet = ? AND paid = 0", w).changes) return null;
      engine.state(w); run("UPDATE users SET dew = dew + ? WHERE wallet = ?", INVITE_DEW, w);
      const n = one("SELECT COUNT(*) AS n FROM invited WHERE by = ? AND paid = 1", row.by).n;
      if (n <= INVITE_CAP) { engine.state(row.by); run("UPDATE users SET dew = dew + ? WHERE wallet = ?", INVITE_DEW, row.by); }
      return { by: row.by, dew: INVITE_DEW, inviterPaid: n <= INVITE_CAP };
    });
  }
  function invites(w) {
    w = lc(w);
    const r = one("SELECT COUNT(*) AS n, COALESCE(SUM(paid), 0) AS p FROM invited WHERE by = ?", w);
    return { code: codeFor(w), joined: r.n, opened: r.p, rewarded: Math.min(r.p, INVITE_CAP), cap: INVITE_CAP, dew: INVITE_DEW, invitedBy: !!one("SELECT 1 FROM invited WHERE wallet = ?", w) };
  }

  // ---------- sagas ----------
  const checks = {
    "first-seed": (w) => !!one("SELECT 1 FROM packs WHERE wallet = ? AND status = 'planted' LIMIT 1", w),
    "first-harvest": (w) => !!one("SELECT 1 FROM crops WHERE wallet = ? LIMIT 1", w),
    "full-field": (w) => one("SELECT COUNT(*) AS n FROM plots WHERE wallet = ?", w).n >= 25,
    "rare-find": (w) => !!one("SELECT 1 FROM packs WHERE wallet = ? AND rarity IN ('epic','legendary','mythic') LIMIT 1", w),
    "mythic": (w) => !!one("SELECT 1 FROM packs WHERE wallet = ? AND rarity = 'mythic' LIMIT 1", w),
    "boar": (w) => !!one("SELECT 1 FROM boars WHERE wallet = ?", w),
    "rune-stone": (w) => !!one("SELECT 1 FROM stones WHERE wallet = ? LIMIT 1", w),
    "boar-5": (w) => (one("SELECT level FROM boars WHERE wallet = ?", w)?.level || 0) >= 5,
    "brewer": (w) => !!one("SELECT 1 FROM crops WHERE wallet = ? AND brewed > 0 LIMIT 1", w),
    "master-brewer": (w) => one("SELECT COUNT(*) AS n FROM crops WHERE wallet = ? AND brewed > 0", w).n >= 30,
    "ravens": (w) => !!one("SELECT 1 FROM errand_claims WHERE wallet = ? AND idx = 3 LIMIT 1", w),
    "bifrost": (w) => !!one("SELECT 1 FROM chores WHERE wallet = ? AND kind = 'asgard' LIMIT 1", w),
    "hundred": (w) => one("SELECT COUNT(*) AS n FROM crops WHERE wallet = ?", w).n >= 100,
    "friend": (w) => !!one("SELECT 1 FROM invited WHERE by = ? AND paid = 1 LIMIT 1", w),
  };
  /** Checks every Saga, stores the new ones, returns the list and which ones were just earned. */
  function sagas(w) {
    w = lc(w); const have = new Map(all("SELECT id, at FROM sagas WHERE wallet = ?", w).map((r) => [r.id, r.at])), fresh = [];
    for (const s of SAGAS) if (!have.has(s.id) && checks[s.id](w)) {
      if (run("INSERT OR IGNORE INTO sagas (wallet, id, at) VALUES (?, ?, ?)", w, s.id, now()).changes) { have.set(s.id, now()); fresh.push(s.id); }
    }
    return { list: SAGAS.map((s) => ({ ...s, at: have.get(s.id) || null })), earned: have.size, total: SAGAS.length, fresh };
  }
  const sagaCount = (w) => one("SELECT COUNT(*) AS n FROM sagas WHERE wallet = ?", lc(w)).n;

  return { codeFor, accept, settleInvite, invites, sagas, sagaCount };
}
