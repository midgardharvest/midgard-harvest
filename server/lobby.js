// The Lobby: a shared island where signed-in farmers walk around, chat, toss a coin into Mímir's Well and pet the pig.
// Realtime over WebSocket at /lobby. Everything here is social: no money moves, nothing is signed.
import crypto from "node:crypto";
import { WebSocketServer } from "ws";

export const LOBBY = { W: 48, H: 34 };          // map size in tiles, must match web/world.js
const ROOM_CAP = 60, NAME_EVERY = 7 * 864e5, WISH_EVERY = 10 * 60_000, AVATARS = 18;
const SPAWN = { x: 23.5, y: 27 };

// blocked in chat: links, handles, contract addresses and invitations to move the talk elsewhere (common scam openers)
const BLOCK = [/https?:|www\.|\b[a-z0-9-]+\.(com|io|xyz|fun|net|org|gg|app|link|me|ly|co)\b/i, /0x[0-9a-f]{6,}/i, /@\w{3,}/,
  /\b(telegram|tg|discord|whatsapp|wechat|kik|snapchat|signal app|instagram dm|dm me|private key|seed phrase|recovery phrase|airdrop claim|support team)\b/i,
  /\d{7,}/];
// names that could pose as the game, its team or the characters that speak in it
const RESERVED_WORDS = new Set(["midgard", "midgardharvest", "heimdall", "odin", "thor", "freyr", "mimir", "gullinbursti", "jormungandr", "asgard", "valhalla", "mod", "dev", "team", "system", "news", "bot"]);
const RESERVED_ANYWHERE = /admin|moderator|support|official|staff|midgardharvest/;
const reservedName = (name) => { const low = name.toLowerCase(), squashed = low.replace(/[^a-z0-9]/g, ""); return RESERVED_ANYWHERE.test(squashed) || RESERVED_WORDS.has(squashed.replace(/\d+$/, "")) || low.split(/[\s._-]+/).some((w) => RESERVED_WORDS.has(w)); };
const RUDE = /\b(fuck|shit|cunt|nigg|fag|retard|bitch|whore|kys)\w*/gi;

const FORTUNES = [
  "A ripe harvest is coming. Keep your soil warm.", "The ravens say: plant one more seed.", "Freyr smiles on your field today.",
  "Gullinbursti sniffs something shiny nearby.", "Patience grows the best turnips.", "A friend in the Lobby will bring you luck.",
  "Your mead will be sweet this season.", "The well hums. Something good is near.", "Water the small things. They grow up fast.",
  "Odin's ravens circle your farm. Good sign.", "Rain tomorrow. Your roots will thank you.", "A legendary sprout dreams in your bag.",
  "Share a seed tip. It comes back twice.", "Heimdall sees you farming. He approves.", "The Bifrost glows over your fields tonight.",
];
const RARE = ["Rare fortune! The well sparkled all the way to Asgard.", "Rare fortune! Mímir himself winked at you.",
  "Rare fortune! A perfect toss. Even the pig stopped to watch."];

import { HATS, PETS, GREETINGS, lookAllowed } from "../game/looks.js";
export function attachLobby(server, { db, who, hasPlayed, onJoin = null, sagasOf = () => new Set() }) {
  db.exec(`CREATE TABLE IF NOT EXISTS profiles (wallet TEXT PRIMARY KEY, name TEXT NOT NULL, avatar INTEGER NOT NULL DEFAULT 0,
    name_at INTEGER NOT NULL DEFAULT 0, wish_at INTEGER NOT NULL DEFAULT 0, wishes INTEGER NOT NULL DEFAULT 0)`);
  for (const col of ["hat INTEGER NOT NULL DEFAULT 0", "pet INTEGER NOT NULL DEFAULT 0"]) { try { db.exec("ALTER TABLE profiles ADD COLUMN " + col); } catch {} }
  const get = (w) => db.prepare("SELECT * FROM profiles WHERE wallet = ?").get(w);
  function profile(w) {
    let p = get(w);
    if (!p) { db.prepare("INSERT INTO profiles (wallet, name, avatar) VALUES (?, ?, ?)").run(w, "Farmer " + w.slice(-4).toUpperCase(), parseInt(w.slice(-2), 16) % AVATARS); p = get(w); }
    return p;
  }

  const rooms = [];    // each { id, players: Map(id -> player), chat: [], pig }
  const byWallet = new Map();
  const newRoom = () => { const r = { id: rooms.length + 1, players: new Map(), chat: [], pig: { x: 33, y: 10, tx: 33, ty: 10, hearts: 0 } }; rooms.push(r); return r; };
  const roomFor = () => rooms.find((r) => r.players.size < ROOM_CAP) || newRoom();
  const pub = (p) => ({ id: p.id, name: p.name, avatar: p.avatar, hat: p.hat, pet: p.pet, x: p.x, y: p.y, dir: p.dir, farmer: p.canChat });
  const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const cast = (room, o, except) => { const s = JSON.stringify(o); for (const p of room.players.values()) if (p !== except && p.ws.readyState === 1) p.ws.send(s); };

  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const MAX_PER_IP = 12, perIp = new Map();
  server.on("upgrade", (req, socket, head) => {
    if (new URL(req.url, "http://x").pathname !== "/lobby") return socket.destroy();
    try { if (new URL(req.headers.origin || "").host !== req.headers.host) return socket.destroy(); } catch { return socket.destroy(); }
    const ip = String(req.headers["x-real-ip"] || req.socket.remoteAddress || "");
    if ((perIp.get(ip) || 0) >= MAX_PER_IP) { socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n"); return socket.destroy(); }
    const w = who(req);
    if (!w) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
    const ghost = new URL(req.url, "http://x").searchParams.get("mode") === "chat";   // chat only, no avatar in Asgard
    wss.handleUpgrade(req, socket, head, (ws) => { perIp.set(ip, (perIp.get(ip) || 0) + 1); ws.on("close", () => { const n = (perIp.get(ip) || 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); }); join(ws, w, ghost); });
  });

  function join(ws, w, ghost = false) {
    const old = byWallet.get(w);   // one screen per wallet: the newest one wins
    if (old) { send(old.ws, { t: "kicked", why: "You're in the Lobby on another screen." }); leave(old); old.ws.close(4000, "other screen"); }
    if (!ghost) { try { onJoin?.(w); } catch {} }   // e.g. the Bifröst Walker saga
    const pr = profile(w), room = roomFor();
    const p = { id: crypto.randomBytes(4).toString("hex"), wallet: w, ws, room, name: pr.name, avatar: pr.avatar, hat: pr.hat || 0, pet: pr.pet || 0, x: SPAWN.x + (Math.random() - 0.5) * 3, y: SPAWN.y,
      dir: 1, canChat: hasPlayed(w), last: Date.now(), moveAt: 0, chats: [], lastText: "", ghost };
    room.players.set(p.id, p); byWallet.set(w, p); ws.alive = true; ws.on("pong", () => (ws.alive = true));
    send(ws, { t: "welcome", you: pub(p), room: room.id, players: [...room.players.values()].filter((x) => x !== p && !x.ghost).map(pub), online: byWallet.size, chat: room.chat.slice(-30), pig: room.pig,
      profile: pubProfile(pr), canChat: p.canChat });
    if (!ghost) cast(room, { t: "join", p: pub(p) }, p);
    let budget = 40, last = Date.now(), over = 0;
    ws.on("message", (raw) => {
      const t = Date.now(); budget = Math.min(40, budget + ((t - last) / 1000) * 25); last = t;
      if (budget < 1) { if (++over > 200) { send(ws, { t: "kicked", why: "Too many messages. Take a breath and come back." }); ws.close(4008, "flood"); } return; }
      budget -= 1; over = Math.max(0, over - 1);
      try { onMsg(p, JSON.parse(String(raw))); } catch {}
    });
    ws.on("close", () => { if (byWallet.get(w) === p) leave(p); });
    ws.on("error", () => {});
  }
  function leave(p) {
    if (!p.room.players.has(p.id)) return;
    p.room.players.delete(p.id); if (byWallet.get(p.wallet) === p) byWallet.delete(p.wallet);
    if (!p.ghost) cast(p.room, { t: "leave", id: p.id });
  }

  function say(room, line) { room.chat.push(line); if (room.chat.length > 60) room.chat.shift(); cast(room, { t: "chat", ...line }); }

  function onMsg(p, m) {
    const t = Date.now(); p.last = t;
    if (p.ghost && (m.t === "move" || m.t === "emote" || m.t === "pet")) return;   // no body on the Field side
    if (m.t === "move") {   // positions are clamped to the map and to walking speed
      const x = Number(m.x), y = Number(m.y); if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const dt = Math.max(50, t - p.moveAt) / 1000, max = 9 * dt + 1;
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), k = d > max ? max / d : 1;
      p.x = Math.min(LOBBY.W - 0.5, Math.max(0.5, p.x + dx * k)); p.y = Math.min(LOBBY.H - 0.5, Math.max(0.5, p.y + dy * k));
      p.dir = [0, 1, 2, 3].includes(m.dir) ? m.dir : p.dir; p.moveAt = t;
      return cast(p.room, { t: "move", id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), dir: p.dir }, p);
    }
    if (m.t === "chat" || m.t === "dm") {
      if (!p.canChat) { p.canChat = hasPlayed(p.wallet); if (!p.canChat) return send(p.ws, { t: "notice", text: "Chat opens after your first seed pack. You can listen here." }); }
      let text = String(m.text || "").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!text) return;
      p.chats = p.chats.filter((x) => t - x < 30_000);
      if (p.chats.length >= 6 || t - (p.chats.at(-1) || 0) < 1500) return send(p.ws, { t: "notice", text: "Easy there. Give the chat a breather." });
      if (BLOCK.some((r) => r.test(text))) return send(p.ws, { t: "notice", text: "Links, handles, addresses and off-site invites stay out of the Asgard chat." });
      if (text.toLowerCase() === p.lastText) return send(p.ws, { t: "notice", text: "You just said that." });
      p.chats.push(t); p.lastText = text.toLowerCase();
      const clean = text.replace(RUDE, (s) => s[0] + "*".repeat(s.length - 1));
      if (m.t === "chat") return say(p.room, { id: p.id, name: p.name, text: clean, at: t });
      // a whisper: to a farmer by id or by name, in any room, only the two of them see it
      const want = String(m.to || "").trim().toLowerCase(); let target = null;
      for (const r of rooms) for (const q of r.players.values()) if (q !== p && (q.id === m.to || q.name.toLowerCase() === want)) target = q;
      if (!target) { p.chats.pop(); p.lastText = ""; return send(p.ws, { t: "notice", text: "That farmer isn't online right now." }); }
      send(target.ws, { t: "dm", fromId: target.ghost ? null : p.id, from: p.name, text: clean, at: t });
      return send(p.ws, { t: "dm-sent", to: target.name, text: clean, at: t });
    }
    if (m.t === "greet") {
      const g = GREETINGS[m.kind], o = p.room.players.get(String(m.to));
      if (!g || !o || o === p || o.ghost) return;
      if (t - (p.greetAt || 0) < 1200) return;
      const pair = `${p.id}>${o.id}:${m.kind}`; p.pairs ||= new Map(); if (t - (p.pairs.get(pair) || 0) < 4000) return;
      if (g.near && Math.hypot(o.x - p.x, o.y - p.y) > g.near) return send(p.ws, { t: "notice", text: `Walk next to ${o.name} to ${m.kind === "highfive" ? "high-five" : m.kind}.` });
      p.greetAt = t; p.pairs.set(pair, t); if (p.pairs.size > 50) p.pairs.clear();
      return cast(p.room, { t: "greet", from: p.id, fromName: p.name, to: o.id, toName: o.name, kind: m.kind });
    }
    if (m.t === "emote") { const e = Math.floor(Number(m.e)); if (e >= 1 && e <= 20 && t - (p.emoteAt || 0) > 800) { p.emoteAt = t; cast(p.room, { t: "emote", id: p.id, e }); } return; }
    if (m.t === "pet") {
      const pig = p.room.pig; if (Math.hypot(pig.x - p.x, pig.y - p.y) > 2.5 || t - (p.petAt || 0) < 1500) return;
      p.petAt = t; pig.hearts++; return cast(p.room, { t: "pet", id: p.id, hearts: pig.hearts });
    }
    if (m.t === "wish") {
      const pr = profile(p.wallet);
      if (t < pr.wish_at + WISH_EVERY) return send(p.ws, { t: "notice", text: "The well is still rippling. Try again in a few minutes." });
      const roll = crypto.randomInt(1000), rare = roll < 15;
      const fortune = rare ? RARE[roll % RARE.length] : FORTUNES[crypto.randomInt(FORTUNES.length)];
      db.prepare("UPDATE profiles SET wish_at = ?, wishes = wishes + 1 WHERE wallet = ?").run(t, p.wallet);
      send(p.ws, { t: "wish", fortune, rare, next: t + WISH_EVERY });
      if (rare) say(p.room, { id: "well", name: "Mímir's Well", text: `${p.name} got a rare fortune!`, at: t, system: true });
      return;
    }
    if (m.t === "profile") {
      const r = setProfile(p.wallet, m); if (r.error) return send(p.ws, { t: "notice", text: r.error });
      p.name = r.name; p.avatar = r.avatar; send(p.ws, { t: "profile-ok", ...r });
      return cast(p.room, { t: "profile", id: p.id, name: p.name, avatar: p.avatar });
    }
  }
  const pubProfile = (pr) => ({ name: pr.name, avatar: pr.avatar, hat: pr.hat || 0, pet: pr.pet || 0, nameNext: pr.name_at ? pr.name_at + NAME_EVERY : 0, wishNext: pr.wish_at + WISH_EVERY });
  function setProfile(w, m) {
    const pr = profile(w), t = Date.now();
    if (m.avatar != null) { const av = Math.floor(Number(m.avatar)); if (!(av >= 0 && av < AVATARS)) return { error: "Pick one of the farmers." }; db.prepare("UPDATE profiles SET avatar = ? WHERE wallet = ?").run(av, w); }
    if (m.name != null && String(m.name).trim() !== pr.name) {
      const name = String(m.name).normalize("NFKC").replace(/[^\p{Script=Latin}0-9 _.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
      if (name.length < 3) return { error: "Names need 3 to 16 letters or numbers." };
      if (reservedName(name)) return { error: "That name belongs to Midgard. Pick your own." };
      if (BLOCK.some((r) => r.test(name)) || /fuck|shit|cunt|nigg|fag|retard|bitch|whore|kys/i.test(name)) return { error: "Pick a different name." };
      if (pr.name_at && t < pr.name_at + NAME_EVERY) return { error: "You can change your name once a week." };
      if (db.prepare("SELECT 1 FROM profiles WHERE lower(name) = lower(?) AND wallet != ?").get(name, w)) return { error: "Another farmer has that name." };
      db.prepare("UPDATE profiles SET name = ?, name_at = ? WHERE wallet = ?").run(name, t, w);
    }
    for (const [key, list, label] of [["hat", HATS, "headgear"], ["pet", PETS, "companion"]]) {
      if (m[key] == null) continue;
      const id = Math.floor(Number(m[key])), it = list.find((x) => x.id === id);
      if (!it) return { error: `Pick one of the ${label}.` };
      if (!lookAllowed(list, id, sagasOf(w))) return { error: `${it.name} unlocks with a Saga.` };
      db.prepare(`UPDATE profiles SET ${key} = ? WHERE wallet = ?`).run(id, w);
    }
    const out = pubProfile(profile(w)); const live = byWallet.get(w);
    if (live && (live.name !== out.name || live.avatar !== out.avatar || live.hat !== out.hat || live.pet !== out.pet)) { Object.assign(live, { name: out.name, avatar: out.avatar, hat: out.hat, pet: out.pet }); cast(live.room, { t: "profile", id: live.id, name: out.name, avatar: out.avatar, hat: out.hat, pet: out.pet }); }
    return out;
  }

  // the pig wanders the meadow; idle sockets are dropped
  const MEADOW = { x0: 29.5, x1: 37.5, y0: 8.5, y1: 11.5 };
  setInterval(() => {
    const t = Date.now();
    for (const r of rooms) {
      for (const p of r.players.values()) if (t - p.last > 15 * 60_000) { send(p.ws, { t: "kicked", why: "You dozed off. Come back any time." }); leave(p); p.ws.close(); }
      const g = r.pig; if (!r.players.size) continue;
      if (Math.random() < 0.35) { g.tx = MEADOW.x0 + Math.random() * (MEADOW.x1 - MEADOW.x0); g.ty = MEADOW.y0 + Math.random() * (MEADOW.y1 - MEADOW.y0); cast(r, { t: "pig", x: g.tx, y: g.ty }); g.x = g.tx; g.y = g.ty; }
    }
  }, 4000).unref?.();
  setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 30_000).unref?.();

  // news for everyone in Asgard (rare finds), shown as a system line in the chat
  const announce = (text) => { for (const r of rooms) if (r.players.size) say(r, { id: "news", name: "Midgard", text, at: Date.now(), system: true }); };
  return { walletOf: (id) => { for (const r of rooms) for (const p of r.players.values()) if (p.id === String(id) && !p.ghost) return p.wallet; return null; }, announce, getProfile: (w) => pubProfile(profile(w)), setProfile, online: () => byWallet.size, names: (wallets) => Object.fromEntries(wallets.map((w) => [w, get(w)?.name || "Farmer " + w.slice(-4).toUpperCase()])) };
}
