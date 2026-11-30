// Midgard Harvest server: static web, wallet sign-in, and the game API. Settlement runs every minute.
//   PRACTICE=1 (default for now): every new wallet gets test ETH, nothing on-chain moves. The UI says so on every screen.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import { createEngine } from "../game/engine.js";
import { createChain, signerKey } from "./chain.js";
import { attachLands } from "../game/lands.js";
import { attachLobby } from "./lobby.js";
import { attachMidgard } from "../game/midgard.js";
import { attachSocial, SAGAS } from "../game/social.js";
import { HATS, PETS, GREETINGS } from "../game/looks.js";
import { createToken } from "./token.mjs";
import * as R from "../game/rules.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url)), WEB = path.join(ROOT, "web");
const PORT = Number(process.env.PORT || 5990), HOST = process.env.HOST || "127.0.0.1";
const PRACTICE = process.env.PRACTICE !== "0";
// DEV_SPEED (practice only, for local testing): game time runs this many times faster than real time
// never on Robinhood mainnet (chain 4663): only in practice mode or on a local test chain
const TEST_CHAIN = Number(process.env.CHAIN_ID || 4663) !== 4663;
const SPEED = PRACTICE || TEST_CHAIN ? Math.max(1, Number(process.env.DEV_SPEED || 1)) : 1, T0 = Date.now(), now = () => T0 + (Date.now() - T0) * SPEED;
const DATA = process.env.DATA_DIR || path.join(ROOT, "data");
const game = createEngine({ chain: !PRACTICE, // practice and live never share a database: test balances must never become signed claims
  file: process.env.DB_FILE || path.join(DATA, PRACTICE ? "practice.db" : "game.db"), now, testEth: PRACTICE ? 1 : 0, launchDay: process.env.LAUNCH_DAY || R.dayId(now()) });

const lands = attachLands(game, { now, chain: !PRACTICE });
game.hooks.onPlant = lands.tend;
const midgard = attachMidgard(game, { now }); game.hooks.chore = midgard.chore;   // weather, the ravens' errands, mead barrels
const social = attachSocial(game, { now });   // invite links and Sagas

// in live mode the server watches the contracts and signs claims; in practice mode nothing touches the chain
const chain = PRACTICE ? null : createChain({ game, lands, dataDir: DATA });
const SIGNER = chain?.signer || signerKey(DATA).address;   // shown on /deploy so the contracts trust this server
console.log((PRACTICE ? "practice" : "live") + " · claim signer " + SIGNER);
const token = createToken({ dataDir: DATA });   // the owner panel: CA, buy & burn, dev burn (the owner's wallet signs everything)
const LINKS = { x: process.env.X_URL || null, github: process.env.GITHUB_URL || null };

// ---------- sign-in: one free signature, then a 30-day HttpOnly session ----------
const nonces = new Map();
// sessions live in the game database (hashed tokens), so a restart does not sign everyone out
game.db.exec("CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, wallet TEXT NOT NULL, exp INTEGER NOT NULL)");
const sessions = { set: (h, v) => game.db.prepare("INSERT OR REPLACE INTO sessions (h, wallet, exp) VALUES (?, ?, ?)").run(h, v.w, v.exp),
  get: (h) => { const r = game.db.prepare("SELECT wallet, exp FROM sessions WHERE h = ?").get(h); return r && { w: r.wallet, exp: r.exp }; },
  delete: (h) => game.db.prepare("DELETE FROM sessions WHERE h = ?").run(h) };
setInterval(() => game.db.prepare("DELETE FROM sessions WHERE exp < ?").run(Date.now()), 36e5).unref?.();
const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
const COOKIE = "mh_s";
function nonce(wallet) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(String(wallet || ""))) throw Object.assign(new Error("Connect a wallet first."), { status: 400 });
  const n = crypto.randomBytes(16).toString("hex"), w = wallet.toLowerCase();
  const message = `Welcome to Midgard Harvest!\n\nSign to enter the fields. This is free and sends nothing.\n\nWallet: ${w}\nNonce: ${n}`;
  for (const [k, v] of nonces) if (v.exp < Date.now()) nonces.delete(k);
  nonces.set(n, { w, message, exp: Date.now() + 5 * 60_000 });
  return { nonce: n, message };
}
function verify(wallet, n, sig) {
  const r = nonces.get(String(n)); nonces.delete(String(n));
  if (!r || r.exp < Date.now() || r.w !== String(wallet).toLowerCase()) throw Object.assign(new Error("Sign-in expired. Try again."), { status: 401 });
  let who; try { who = ethers.verifyMessage(r.message, String(sig)).toLowerCase(); } catch { who = ""; }
  if (who !== r.w) throw Object.assign(new Error("That signature is not from this wallet."), { status: 401 });
  const t = crypto.randomBytes(32).toString("hex"); sessions.set(hash(t), { w: who, exp: Date.now() + 30 * 864e5 });
  return t;
}
const who = (req) => { const t = (/(?:^|;\s*)mh_s=([0-9a-f]{64})/.exec(req.headers.cookie || "") || [])[1]; const s = t && sessions.get(hash(t)); return s && s.exp > Date.now() ? s.w : null; };

// ---------- ranks: the statue in the Lobby ----------
let rankCache = { at: 0, v: null };
function ranks() {
  if (Date.now() - rankCache.at < 30_000 && rankCache.v) return rankCache.v;
  const q = (sql, ...a) => game.db.prepare(sql).all(...a), week = now() - 7 * 864e5;
  const harvest = q("SELECT wallet, COUNT(*) AS n, SUM(value) AS v FROM crops GROUP BY wallet ORDER BY v DESC LIMIT 10");
  const weekly = q("SELECT wallet, COUNT(*) AS n, SUM(value) AS v FROM crops WHERE harvested >= ? GROUP BY wallet ORDER BY v DESC LIMIT 10", week);
  const stones = q("SELECT wallet, COUNT(*) AS n, SUM(COALESCE(amount, 0)) AS v FROM stones GROUP BY wallet ORDER BY n DESC, v DESC LIMIT 10");
  const boars = q("SELECT wallet, level AS n FROM boars ORDER BY level DESC, bought ASC LIMIT 10");
  const sagaRank = q("SELECT wallet, COUNT(*) AS n, MAX(at) AS last FROM sagas GROUP BY wallet ORDER BY n DESC, last ASC LIMIT 10");
  const friends = q("SELECT by AS wallet, COUNT(*) AS n FROM invited WHERE paid = 1 GROUP BY by ORDER BY n DESC, MIN(at) ASC LIMIT 10");
  const brewers = q("SELECT wallet, COUNT(*) AS n, SUM(value) AS v FROM crops WHERE brewed >= ? GROUP BY wallet ORDER BY n DESC, v DESC LIMIT 10", week);
  const ws = [...new Set([...harvest, ...weekly, ...stones, ...boars, ...brewers, ...sagaRank, ...friends].map((r) => r.wallet))], names = lobby.names(ws);
  const tag = (rows, val) => rows.map((r, i) => ({ rank: i + 1, name: names[r.wallet], short: r.wallet.slice(0, 6) + "…" + r.wallet.slice(-4), n: r.n, v: val ? val(r) : undefined }));
  const E = (r) => r.v / 1e6;
  return (rankCache = { at: Date.now(), v: { harvest: tag(harvest, E), week: tag(weekly, E), stones: tag(stones, (r) => r.v), boars: tag(boars), brewers: tag(brewers, E), sagas: tag(sagaRank), friends: tag(friends), online: lobby.online() } }).v;
}

// ---------- live news: rare seeds and Rune Stones, for the landing page and the Asgard chat ----------
const FEED = [], BIG = new Set(["epic", "legendary", "mythic"]), an = (w) => (/^[aeiou]/i.test(w) ? "an " : "a ") + w;
function news(w, seeds = [], stones = []) {
  const name = () => lobby.names([w])[w];
  for (const s of seeds) if (BIG.has(s.rarity)) push({ kind: "seed", rarity: s.rarity, text: `${name()} opened ${an(s.rarity)} ${s.crop}!` }, s.rarity !== "epic");
  for (const st of stones) push({ kind: "stone", rarity: st.rarity, text: `Gullinbursti dug up ${an(st.rarity)} Rune Stone for ${name()}!` }, true);
}
const LOUD_SAGAS = new Set(["mythic", "boar-5", "master-brewer", "hundred", "full-field"]);
function sagaNews(w, fresh = []) {
  for (const id of fresh) { const s = SAGAS.find((x) => x.id === id); if (s) push({ kind: "saga", text: `${lobby.names([w])[w]} earned the Saga "${s.name}"!` }, LOUD_SAGAS.has(id)); }
}
function push(item, loud) { FEED.push({ ...item, at: Date.now() }); if (FEED.length > 50) FEED.shift(); if (loud) lobby.announce(item.text); }

// ---------- http ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".webp": "image/webp", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8" };
const send = (res, code, o, extra = {}) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...extra }); res.end(JSON.stringify(o)); };
const body = (req) => new Promise((ok, no) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 20000) { no(Object.assign(new Error("Too large."), { status: 413 })); req.destroy(); } }); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch { no(Object.assign(new Error("Body must be JSON."), { status: 400 })); } }); });
const hits = new Map();
function limited(req, n = 120) { const k = String(req.headers["x-real-ip"] || req.socket.remoteAddress), t = Date.now(), a = (hits.get(k) || []).filter((x) => t - x < 60_000); a.push(t); hits.set(k, a); if (hits.size > 20000) hits.clear(); return a.length > n; }
const sameOrigin = (req) => { try { return new URL(req.headers.origin || "").host === req.headers.host; } catch { return false; } };

function file(res, p, req) {
  let PANEL_OK = false;
  if (p === "/") p = "/index.html"; else if (p.endsWith("/")) p = p.slice(0, -1);
  if (!path.extname(p)) p += ".html";   // /play, /docs, /deploy, /proof
  if (p === "/styleboard.html" || p === "/meta-art.html" || p === "/panel.html") { res.writeHead(404); return res.end(); }
  if (p === "/owner-" + token.panelKey() + ".html") p = "/panel.html", PANEL_OK = true;
  let rel; try { rel = decodeURIComponent(p); } catch { res.writeHead(400); return res.end(); }   // a broken %-escape is a bad request, not a crash
  if (rel === "/panel.html" && !PANEL_OK) { res.writeHead(404); return res.end(); }
  const f = path.join(WEB, rel); if (!f.startsWith(WEB + path.sep)) { res.writeHead(404); return res.end(); }
  if (path.extname(f) === ".mp4") {   // videos: byte ranges, which Safari needs to play them
    return fs.stat(f, (e, st) => {
      if (e || !st.isFile()) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
      const h = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req?.headers.range || "");
      if (!m) { res.writeHead(200, { ...h, "content-length": st.size }); return fs.createReadStream(f).pipe(res); }
      let a = m[1] === "" ? st.size - Number(m[2]) : Number(m[1]), b = m[1] === "" || m[2] === "" ? st.size - 1 : Math.min(Number(m[2]), st.size - 1);
      if (!(a >= 0 && a <= b && b < st.size)) { res.writeHead(416, { "content-range": `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(res);
    });
  }
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
    const ext = path.extname(f); res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600", "x-content-type-options": "nosniff", ...(ext === ".html" ? { "x-frame-options": "DENY" } : {}) }); res.end(b); });
}

async function api(req, res, p) {
  if (limited(req)) return send(res, 429, { error: "Slow down a little." });
  if (req.method === "POST" && !sameOrigin(req)) return send(res, 403, { error: "Use the game on this site." });
  const k = `${req.method} ${p}`;
  if (k === "GET /api/world") return send(res, 200, { ...game.world(), weather: midgard.weather(), looks: { hats: HATS, pets: PETS, greetings: Object.keys(GREETINGS) }, practice: PRACTICE, links: LINKS, signer: SIGNER, contracts: chain?.config() || null, rules: { packs: R.PACKS, rarities: R.RARITIES, boarPrice: R.BOAR_PRICE_ETH, boarSize: R.BOAR_SIZE, sale: R.SALE } });
  if (k === "GET /api/ranks") return send(res, 200, ranks());
  if (k === "GET /api/feed") return send(res, 200, { items: FEED.slice(-12).reverse(), online: lobby.online(), practice: PRACTICE });
  if (k === "GET /api/token") return send(res, 200, await token.publicView().catch(() => ({ live: false })));
  if (k === "GET /api/onchain") return send(res, 200, chain ? (await chain.summary().catch((e) => ({ error: e.shortMessage || e.message }))) || { live: false } : { live: false, practice: true });
  if (k === "POST /api/auth/nonce") return send(res, 200, nonce((await body(req)).wallet));
  if (k === "POST /api/auth/verify") { const b = await body(req), t = verify(b.wallet, b.nonce, b.signature); return send(res, 200, { ok: true }, { "set-cookie": `${COOKIE}=${t}; Path=/; Max-Age=${30 * 86400}; HttpOnly; SameSite=Strict${req.headers["x-forwarded-proto"] === "https" || process.env.SECURE_COOKIE === "1" ? "; Secure" : ""}` }); }
  if (k === "POST /api/auth/logout") { const t = (/(?:^|;s*)mh_s=([0-9a-f]{64})/.exec(req.headers.cookie || "") || [])[1]; if (t) sessions.delete(hash(t)); } if (k === "POST /api/auth/logout") return send(res, 200, { ok: true }, { "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict` });
  const w = who(req); if (!w) return send(res, 401, { error: "Sign in first." });
  if (k === "GET /api/me") { const seeds = await game.reveal(w); const stones = await game.resolveDigs(w); news(w, seeds, stones);
    social.settleInvite(w); const sg = social.sagas(w); sagaNews(w, sg.fresh); return send(res, 200, { ...game.state(w), errands: midgard.errands(w), barrel: midgard.barrel(w), sagas: sg, weather: midgard.weather(), revealed: seeds, practice: PRACTICE, speed: SPEED }); }
  const b = req.method === "POST" ? await body(req) : {};
  if (k === "POST /api/packs/buy") { if (!PRACTICE) return send(res, 409, { error: "Buy packs with your wallet at Freyr's Barn." }); return send(res, 200, game.buyPacks(w, b.tier, b.qty)); }
  if (k === "GET /api/claims") return send(res, 200, chain ? (await chain.claims(w)) || { live: false } : { live: false });
  if (k === "GET /api/lands") { const v = lands.view(w); const values = chain?.live() ? await chain.deedValues(v.deeds.map((d) => d.id)).catch(() => ({})) : {};
    return send(res, 200, { ...v, deeds: v.deeds.map((d) => ({ ...d, ...(values[d.id] || {}) })), practice: PRACTICE }); }
  if (k === "POST /api/lands/test-deed") return send(res, 200, lands.testDeed(w));
  if (k === "POST /api/lands/stake") return send(res, 200, lands.testStake(w, b.id));
  if (k === "POST /api/lands/unstake") return send(res, 200, lands.testUnstake(w, b.id));
  if (k === "POST /api/lands/deck") return send(res, 200, lands.testDeck(w, b.id));
  if (k === "POST /api/lands/fert") return send(res, 200, lands.claimFert(w));
  if (k === "POST /api/lands/rewards") return send(res, 200, lands.claimRewardsPractice(w));
  if (k === "POST /api/lands/export") {
    if (!chain?.live() || !chain.config()?.items) return send(res, 409, { error: "Exporting Fertilizer opens when the items contract is live." });
    const x = lands.exportFert(w, b.amount); return send(res, 200, { ...x, ...(await chain.exportVoucher(w, x.amount, x.nonce)) });
  }
  if (k === "GET /api/profile") return send(res, 200, lobby.getProfile(w));
  if (k === "POST /api/profile") { const r = lobby.setProfile(w, { name: b.name, avatar: b.avatar, hat: b.hat, pet: b.pet }); return send(res, r.error ? 400 : 200, r); }
  if (k === "POST /api/plant") return send(res, 200, game.plant(w, b.pack, b.slot));
  if (k === "POST /api/fertilize") return send(res, 200, game.fertilize(w, b.slot));
  if (k === "POST /api/dew") return send(res, 200, midgard.useDew(w, b.slot));
  if (k === "POST /api/ravens/claim") return send(res, 200, midgard.claimErrand(w, b.idx));
  if (k === "POST /api/brew") return send(res, 200, midgard.brew(w, b.ids));
  if (k === "POST /api/brew/tap") return send(res, 200, midgard.tapBarrel(w));
  if (k.startsWith("GET /api/panel/") || k.startsWith("POST /api/panel/")) {
    // the private panel address is the key: any wallet signed in from that page may use the panel (like the Ragnarok panel)
    const owner = String(req.headers["x-panel-key"] || "") === token.panelKey() || await token.isOwner(w);
    if (k === "POST /api/panel/claim") { token.claim(w, b.key); return send(res, 200, { owner: true }); }
    if (k === "GET /api/panel/me") { const c = token.config(); return send(res, 200, { wallet: w, owner, claimable: token.claimable(), ownersSet: (await token.owners()).length > 0, chainId: token.chainId, ca: c.ca || null, symbol: c.symbol, route: c.route || null, practice: PRACTICE }); }
    if (!owner) return send(res, 403, { error: "This wallet is not an owner of the panel." });
    if (k === "POST /api/panel/ca") return send(res, 200, await token.setCa(b.ca, w));
    if (k === "POST /api/panel/quote") return send(res, 200, await token.quote(b.usd, w));
    if (k === "POST /api/panel/devburn") return send(res, 200, await token.devBurnTx(w));
    if (k === "POST /api/panel/record") return send(res, 200, await token.recordBurn(b.hash));
    return send(res, 404, { error: "Not found." });
  }
  if (k === "GET /api/invite") return send(res, 200, social.invites(w));
  if (k === "GET /api/farmer") {   // another farmer's card in Asgard: their sagas, boar and field (by lobby id, never by wallet)
    const fw = lobby.walletOf(new URL(req.url, "http://x").searchParams.get("id")); if (!fw) return send(res, 404, { error: "This farmer just sailed off." });
    const st = game.state(fw), sg = social.sagas(fw), t = st.now;
    return send(res, 200, { boar: st.boar ? st.boar.level : 0, harvests: game.db.prepare("SELECT COUNT(*) AS n FROM crops WHERE wallet = ?").get(fw).n,
      sagas: { earned: sg.earned, total: sg.total, recent: sg.list.filter((x) => x.at).sort((a, b) => b.at - a.at).slice(0, 4).map((x) => ({ id: x.id, name: x.name })) },
      plot: st.plot.map((s) => ({ slot: s.slot, crop: s.crop, rarity: s.rarity, p: Math.max(0, Math.min(1, (t - s.planted) / (s.ripe - s.planted))) })) });
  }
  if (k === "POST /api/invite/accept") return send(res, 200, social.accept(w, b.code));
  if (k === "POST /api/harvest") {
    const slots = b.slot === "all" ? game.state(w).plot.filter((s) => s.ripeNow).map((s) => s.slot) : [b.slot];
    const out = slots.map((s) => game.harvest(w, s)); return send(res, 200, { harvested: out });
  }
  if (k === "POST /api/sell") return send(res, 200, game.sell(w, b.ids, b.venue, null));
  if (k === "POST /api/boar/buy") { if (!PRACTICE) return send(res, 409, { error: "Buy Gullinbursti with your wallet." }); return send(res, 200, game.buyBoar(w)); }
  if (k === "POST /api/boar/train") return send(res, 200, await game.train(w, b.kind === "lucky" ? "lucky" : "normal"));
  if (k === "POST /api/boar/feed") return send(res, 200, game.feed(w));
  if (k === "POST /api/stones/claim") return send(res, 200, game.claimStones(w));
  return send(res, 404, { error: "Not found." });
}

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  try {
    const dm = /^\/deeds\/(\d+)(?:\.json)?$/.exec(p);
    if (dm) {   // ERC-721 metadata for Hearthlands deeds (tokenURI = <site>/deeds/<id>)
      const id = Number(dm[1]), row = game.db.prepare("SELECT rarity FROM deeds WHERE id = ?").get(id), r = row?.rarity || 0;
      const names = ["unrevealed", "common", "rare", "epic", "legendary", "mythic"], base = `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`;
      return send(res, 200, { name: `Hearthlands Deed #${id}`, description: "A plot of land in Midgard Harvest. Stake it to build a Fert Deck, fill its Root Cellar with ETH and share the Co-op Rewards. Rarity sets Fertility.",
        image: `${base}/img/deed-${names[r]}.png`, attributes: r ? [{ trait_type: "Rarity", value: ["", "Common", "Rare", "Epic", "Legendary", "Mythic"][r] },
          { trait_type: "Realm", value: ["", "Midgard", "Niflheim", "Muspelheim", "Alfheim", "Asgard"][r] }, { trait_type: "Fertility", value: 4 + r, display_type: "number" }] : [{ trait_type: "Rarity", value: "Unrevealed" }] }, { "cache-control": "public, max-age=300" });
    }
    if (p.startsWith("/api/")) return await api(req, res, p); if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." }); return file(res, p, req); }
  catch (e) { if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong." }); if (!e.status) console.error(e); }
});
const lobby = attachLobby(server, { db: game.db, who, hasPlayed: (w) => !!game.db.prepare("SELECT 1 FROM packs WHERE wallet = ? LIMIT 1").get(w), onJoin: (w) => midgard.chore(w, "asgard", 1), sagasOf: (w) => new Set(game.db.prepare("SELECT id FROM sagas WHERE wallet = ?").all(w).map((r) => r.id)) });
server.listen(PORT, HOST, () => console.log(`Midgard Harvest on http://${HOST}:${PORT} · ${PRACTICE ? "PRACTICE (test ETH)" : "live"}`));

setInterval(() => { game.settle().catch((e) => console.error("settle", e.message)); try { lands.settleRewards(); } catch (e) { console.error("rewards", e.message); } }, 60_000).unref?.();
setInterval(() => {
  try { const r = midgard.weatherTick(); if (r) push({ kind: "storm", text: r.crops ? `⚡ Thor's storm over Midgard! ${r.crops} growing crop${r.crops === 1 ? "" : "s"} just grew 20% faster.` : "⚡ Thor's storm rolls over Midgard. Plant now and the next one helps you." }, true); }
  catch (e) { console.error("weather", e.message); }
}, 15_000).unref?.();
