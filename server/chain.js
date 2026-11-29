// The on-chain side of the server: watches Freyr's Barn and the Mead Co-op, credits packs and boars from real
// purchases, and signs the running totals players claim (Dwarf Exchange ETH, Mead Hall $MEAD, Rune Stone $MEAD).
// The server's signing key lives in data/signer.json (0600). It can only sign claims; it holds no funds.
import fs from "node:fs";
import path from "node:path";
import { ethers } from "ethers";
import * as R from "../game/rules.js";

const BARN_ABI = [
  "event PackBought(address indexed buyer, uint8 indexed tier, uint256 firstId, uint16 qty, uint256 paid)",
  "event BoarBought(address indexed buyer, uint256 paid)",
  "function claimed(address) view returns (uint256)", "function claimedMead(address) view returns (uint256)",
];
const COOP_ABI = ["event Forwarded(uint256 toRunes, uint256 toRewards)", "function due() view returns (uint256)"];
const VAULT_ABI = ["function claimed(address) view returns (uint256)"];
const DEED_ABI = ["event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)", "function fertilityOf(uint256) view returns (uint256)"];
const STAKING_ABI = ["event Staked(address indexed who, uint256 indexed id, uint256 fertility)", "event Unstaked(address indexed who, uint256 indexed id)",
  "event DeckBuilt(address indexed who, uint256 indexed id, uint256 paid)", "event Burned(address indexed who, uint256 indexed id, uint256 cellarEth, uint256 windfall)",
  "function cellarOf(uint256) view returns (uint256)", "function windfallOf(uint256) view returns (uint256)"];
const ITEMS_ABI = ["event Imported(address indexed wallet, uint256 indexed id, uint256 amount)"];
const POOL_MANAGER = process.env.POOL_MANAGER || "0x8366a39CC670B4001A1121B8F6A443A643e40951";

export function signerKey(dir) {
  const f = path.join(dir, "signer.json");
  try { return new ethers.Wallet(JSON.parse(fs.readFileSync(f, "utf8")).key); } catch {}
  const w = ethers.Wallet.createRandom(); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ address: w.address, key: w.privateKey }), { mode: 0o600 });
  return new ethers.Wallet(w.privateKey);
}

export function createChain({ game, lands = null, dataDir, rpc = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com", confirmations = Number(process.env.CONFIRMATIONS ?? 2), log = console.log }) {
  const signer = signerKey(dataDir);
  const cfgFile = path.join(dataDir, "contracts.json");
  const cfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile, "utf8")); } catch { return null; } };
  const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
  const provider = new ethers.JsonRpcProvider(rpc, CHAIN_ID, { staticNetwork: true });
  const live = () => { const c = cfg(); return !!(c && c.barn && c.vault && c.coop); };
  const enc = ethers.AbiCoder.defaultAbiCoder();
  const wei = (eth) => ethers.parseEther(Number(eth).toFixed(18).replace(/0+$/, "").replace(/\.$/, "") || "0");
  const sign = (label, contract, wallet, total) => signer.signMessage(ethers.getBytes(ethers.keccak256(enc.encode(["string", "uint256", "address", "address", "uint256"], [label, CHAIN_ID, contract, wallet, total]))));

  // ---------- watcher ----------
  let busy = false;
  async function poll() {
    if (busy || !live()) return; busy = true;
    try {
      const c = cfg(), head = (await provider.getBlockNumber()) - confirmations;
      const seen = game.meta("chain:block");   // last block already processed
      let from = seen != null ? Number(seen) + 1 : c.fromBlock != null ? Number(c.fromBlock) : head;
      if (from > head) return;
      const barn = new ethers.Contract(c.barn, BARN_ABI, provider), coop = new ethers.Contract(c.coop, COOP_ABI, provider);
      while (from <= head) {
        const to = Math.min(head, from + 4999);
        for (const l of await barn.queryFilter(barn.filters.PackBought(), from, to)) {
          const { buyer, tier, qty } = l.args, t = R.PACKS[Number(tier)];
          if (!t) continue;
          for (let i = 0; i < Number(qty); i++) game.creditPack(buyer, t.id, `${l.transactionHash}:${l.index}:${i}`);
          log(`packs ${qty}× ${t.id} → ${buyer.slice(0, 10)}`);
        }
        for (const l of await barn.queryFilter(barn.filters.BoarBought(), from, to)) {
          const b = await l.getBlock(); if (game.creditBoar(l.args.buyer, Number(b.timestamp) * 1000)) log(`boar → ${l.args.buyer.slice(0, 10)}`);
        }
        for (const l of await coop.queryFilter(coop.filters.Forwarded(), from, to)) {
          const b = await l.getBlock(), day = R.dayId(Number(b.timestamp) * 1000);
          game.addRefill(day, Number(ethers.formatEther(l.args.toRunes)));
          game.setMeta("rewards:" + day, Number(game.meta("rewards:" + day, 0)) + Number(ethers.formatEther(l.args.toRewards)));
        }
        if (lands && c.deed && c.staking) await syncLands(c, from, to);
        game.setMeta("chain:block", to); from = to + 1;
      }
    } catch (e) { log("chain poll: " + (e.shortMessage || e.message)); } finally { busy = false; }
  }
  setInterval(poll, 6000).unref?.(); poll();

  // deeds: owners, staking, decks and burns from events; Fertilizer imports from the items contract
  async function syncLands(c, from, to) {
    const deed = new ethers.Contract(c.deed, DEED_ABI, provider), st = new ethers.Contract(c.staking, STAKING_ABI, provider);
    const at = async (l) => Number((await l.getBlock()).timestamp) * 1000;
    for (const l of await deed.queryFilter(deed.filters.Transfer(), from, to)) {
      const id = Number(l.args.tokenId), toA = l.args.to.toLowerCase();
      if (toA === c.staking.toLowerCase() || l.args.from.toLowerCase() === c.staking.toLowerCase()) continue;   // staking moves are covered by Staked/Unstaked
      if (toA === ethers.ZeroAddress) lands.syncDeed(id, { burned: 1, staked: 0 });
      else { const f = Number(await deed.fertilityOf(id)); lands.syncDeed(id, { wallet: toA, rarity: f ? f - 4 : 0, staked: 0, at: await at(l) }); }
    }
    for (const l of await st.queryFilter(st.filters.Staked(), from, to)) lands.syncDeed(Number(l.args.id), { wallet: l.args.who, rarity: Number(l.args.fertility) - 4, staked: 1, at: await at(l) });
    for (const l of await st.queryFilter(st.filters.Unstaked(), from, to)) lands.syncDeed(Number(l.args.id), { staked: 0, at: await at(l) });
    for (const l of await st.queryFilter(st.filters.DeckBuilt(), from, to)) lands.syncDeed(Number(l.args.id), { deck: 1, at: await at(l) });
    for (const l of await st.queryFilter(st.filters.Burned(), from, to)) lands.syncDeed(Number(l.args.id), { burned: 1, staked: 0 });
    for (const id of lands.unrevealed()) { const f = Number(await deed.fertilityOf(id)); if (f) lands.syncDeed(id, { rarity: f - 4 }); }   // after the reveal
    if (c.items) { const it = new ethers.Contract(c.items, ITEMS_ABI, provider);
      for (const l of await it.queryFilter(it.filters.Imported(), from, to)) if (Number(l.args.id) === 1) lands.importFert(l.args.wallet, Number(l.args.amount), l.transactionHash + ':' + l.index); }
  }

  // ---------- quotes and claims ----------
  /** MEAD per ETH at the pool's current price (from the PoolManager's slot0). */
  async function meadPerEth() {
    const c = cfg(); if (!c?.poolId) return null;
    const slot = BigInt(ethers.keccak256(enc.encode(["bytes32", "uint256"], [c.poolId, 6n])));
    const s0 = await provider.send("eth_call", [{ to: POOL_MANAGER, data: new ethers.Interface(["function extsload(bytes32) view returns (bytes32)"]).encodeFunctionData("extsload", [ethers.toBeHex(slot, 32)]) }, "latest"]);
    const sqrtP = BigInt(s0) & ((1n << 160n) - 1n); if (!sqrtP) return null;
    return (Number(sqrtP) / 2 ** 96) ** 2;
  }
  async function claims(wallet) {
    const c = cfg(); if (!live()) return null;
    const t = game.totals(wallet), barn = new ethers.Contract(c.barn, BARN_ABI, provider), vault = new ethers.Contract(c.vault, VAULT_ABI, provider);
    const dwarf = wei(t.dwarfEth), meadhall = wei(t.meadhallEth), runes = ethers.parseEther(t.runesMead.toFixed(6));
    const [dDone, mDone, rDone, price] = await Promise.all([barn.claimed(wallet), barn.claimedMead(wallet), vault.claimed(wallet), meadPerEth().catch(() => null)]);
    const mOwed = meadhall > mDone ? meadhall - mDone : 0n;
    return {
      barn: c.barn, vault: c.vault,
      dwarf: { total: dwarf.toString(), owed: (dwarf > dDone ? dwarf - dDone : 0n).toString(), sig: dwarf > dDone ? await sign("MidgardHarvest:dwarf", c.barn, wallet, dwarf) : null },
      meadhall: { total: meadhall.toString(), owedEth: mOwed.toString(), sig: meadhall > mDone ? await sign("MidgardHarvest:meadhall", c.barn, wallet, meadhall) : null,
        minOut: price && mOwed ? (BigInt(Math.floor(Number(ethers.formatEther(mOwed)) * price * 0.95 * 1e6)) * 10n ** 12n).toString() : "0" },
      runes: { total: runes.toString(), owed: (runes > rDone ? runes - rDone : 0n).toString(), sig: runes > rDone ? await sign("MidgardHarvest:runes", c.vault, wallet, runes) : null },
      rewards: lands ? await rewardsClaim(wallet).catch(() => null) : null,
    };
  }

  /** Public numbers for /proof, read straight from the contracts. */
  async function summary() {
    const c = cfg(); if (!live()) return null;
    const e = (a) => provider.getBalance(a), erc = new ethers.Contract(c.mead, ["function balanceOf(address) view returns (uint256)"], provider);
    const hook = new ethers.Contract(c.hook, ["function owedCoop(uint256) view returns (uint256)", "function owedLand(uint256) view returns (uint256)", "function owedTeam(uint256) view returns (uint256)", "function owedTreasury(uint256) view returns (uint256)", "function surgeBps() view returns (uint256)", "function launchTaxBps() view returns (uint256)"], provider);
    const coop = new ethers.Contract(c.coop, ["function due() view returns (uint256)", "function lastBuy() view returns (uint256)"], provider);
    const barn = new ethers.Contract(c.barn, ["function reserve() view returns (uint256)"], provider);
    const [coopEth, due, lastBuy, vaultMead, barnEth, reserve, surge, launchTax, price, dead, ...owed] = await Promise.all([e(c.coop), coop.due(), coop.lastBuy(), erc.balanceOf(c.vault), e(c.barn), barn.reserve(), hook.surgeBps(), hook.launchTaxBps(), meadPerEth().catch(() => null), erc.balanceOf("0x000000000000000000000000000000000000dEaD"),
      hook.owedCoop(0), hook.owedLand(0), hook.owedTeam(0), hook.owedTreasury(0), hook.owedCoop(1), hook.owedLand(1), hook.owedTeam(1), hook.owedTreasury(1)]);
    const f = (x) => Number(ethers.formatEther(x));
    return { contracts: c, coopEth: f(coopEth), coopDue: f(due), coopLastBuy: Number(lastBuy) * 1000, vaultMead: f(vaultMead), barnEth: f(barnEth), barnReserve: f(reserve),
      sellSurgeBps: Number(surge), buyTaxBps: Number(launchTax), meadPerEth: price, owedEth: f(owed[0] + owed[1] + owed[2] + owed[3]), owedMead: f(owed[4] + owed[5] + owed[6] + owed[7]) };
  }

  async function exportVoucher(wallet, amount, nonce) {
    const c = cfg(); if (!c?.items) throw Object.assign(new Error("Items contract not set."), { status: 409 });
    const h = ethers.keccak256(enc.encode(["string", "uint256", "address", "address", "uint256", "uint256", "uint256"], ["MidgardHarvest:export", CHAIN_ID, c.items, wallet, 1, amount, nonce]));
    return { items: c.items, id: 1, sig: await signer.signMessage(ethers.getBytes(h)) };
  }
  async function rewardsClaim(wallet) {
    const c = cfg(); if (!c?.rewards) return null;
    const total = ethers.parseEther((lands.view(wallet).rewardsTotal || 0).toFixed(6));
    const done = await new ethers.Contract(c.rewards, VAULT_ABI, provider).claimed(wallet);
    return { contract: c.rewards, total: total.toString(), owed: (total > done ? total - done : 0n).toString(), sig: total > done ? await sign("MidgardHarvest:rewards", c.rewards, wallet, total) : null };
  }
  async function deedValues(ids) {
    const c = cfg(); if (!c?.staking) return {};
    const st = new ethers.Contract(c.staking, STAKING_ABI, provider), out = {};
    for (const id of ids.slice(0, 50)) { const [cel, wind] = await Promise.all([st.cellarOf(id), st.windfallOf(id)]); out[id] = { cellarEth: Number(ethers.formatEther(cel)), windfall: Number(ethers.formatEther(wind)), cellarWei: cel.toString(), windfallWei: wind.toString() }; }
    return out;
  }

  return { signer: signer.address, live, config: cfg, claims, meadPerEth, summary, poll, exportVoucher, rewardsClaim, deedValues };
}
