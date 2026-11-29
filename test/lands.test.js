import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../game/engine.js";
import { attachLands } from "../game/lands.js";

const W = "0x" + "ab".repeat(20), W2 = "0x" + "cd".repeat(20), DAY = 864e5;
function setup(chain = false) {
  let t = Date.parse("2026-12-01T15:00:00Z");
  const clock = { now: () => t, add: (ms) => (t += ms) };
  const e = createEngine({ roundReady: () => true, now: clock.now, beacon: async () => "aa".repeat(32), launchDay: "2026-12-01", chain });
  const L = attachLands(e, { now: clock.now, chain, practiceRewardsPerDay: 1000 });
  e.hooks.onPlant = L.tend;
  return { e, L, clock };
}

test("Fert Deck makes 0.5 x Fertility per day and stores at most 3 days", () => {
  const { e, L, clock } = setup();
  e.state(W); L.syncDeed(1, { wallet: W, rarity: 5, staked: 1, deck: 1 });   // Mythic, Fertility 9
  clock.add(DAY); assert.equal(L.view(W).deeds[0].fertStored, 4.5);
  clock.add(10 * DAY); assert.equal(L.view(W).deeds[0].fertStored, 13.5);    // capped at 3 days
  assert.equal(L.claimFert(W).fertilizer, 13); assert.equal(e.state(W).fert, 13);
});

test("the network slows decks when too much Fertilizer circulates", () => {
  const { e, L } = setup();
  e.state(W); L.syncDeed(1, { wallet: W, rarity: 1, staked: 1, deck: 1 });   // 2.5 / day network output
  e.grantFert(W, 25);   // 10 days of output -> 70%
  assert.ok(Math.abs(L.networkRate() - 0.7) < 1e-9);
  e.grantFert(W, 100); assert.equal(L.networkRate(), 0.5);
});

test("each seed tends the staked deed with the fewest days left (rarer first), 7 days, extras just farm", async () => {
  const { e, L } = setup();
  e.state(W); L.syncDeed(1, { wallet: W, rarity: 1, staked: 1 }); L.syncDeed(2, { wallet: W, rarity: 4, staked: 1 });
  const packs = e.buyPacks(W, "wood", 3).packs; await e.reveal(W);
  assert.equal(e.plant(W, packs[0], 0).tended, 2);   // rarer first
  assert.equal(e.plant(W, packs[1], 1).tended, 1);
  assert.equal(e.plant(W, packs[2], 2).tended, null); // both full for 7 days
  assert.deepEqual(L.view(W).deeds.map((d) => d.tendedDays), [7, 7]);
});

test("daily Co-op Rewards split by Fertility among tended deeds staked the whole day; untended days roll over", async () => {
  const { e, L, clock } = setup();
  e.state(W); e.state(W2);
  L.syncDeed(1, { wallet: W, rarity: 5, staked: 1, at: clock.now() - DAY });   // Fertility 9
  L.syncDeed(2, { wallet: W2, rarity: 1, staked: 1, at: clock.now() - DAY });  // Fertility 5
  L.settleRewards();                                  // first call only records the day
  clock.add(DAY); assert.equal(L.settleRewards()[0].deeds, 0);   // nobody tended: 1000 rolls over
  for (const w of [W, W2]) { const [p] = e.buyPacks(w, "wood", 1).packs; await e.reveal(w); e.plant(w, p, 0); }
  clock.add(DAY); const s = L.settleRewards();
  assert.equal(s[0].pool, 2000); assert.equal(s[0].deeds, 2);
  assert.ok(Math.abs(L.view(W).rewardsTotal - 2000 * 9 / 14) < 1e-6);
  assert.ok(Math.abs(L.view(W2).rewardsTotal - 2000 * 5 / 14) < 1e-6);
  const c = L.claimRewardsPractice(W); assert.ok(Math.abs(c.paid - 0.9 * 2000 * 9 / 14) < 1e-6);
  assert.throws(() => L.claimRewardsPractice(W), /No Co-op Rewards/);
});

test("export limit is half the decks' daily output per 24h; exports take Fertilizer out of the Bag; imports credit once", () => {
  const { e, L } = setup();
  e.state(W); L.syncDeed(1, { wallet: W, rarity: 5, staked: 1, deck: 1 }); e.grantFert(W, 10);
  assert.equal(L.exportLimit(W).limit, 2);   // 4.5 / 2 rounded down
  assert.throws(() => L.exportFert(W, 3), /2 more/);
  const x = L.exportFert(W, 2); assert.equal(x.amount, 2); assert.equal(e.state(W).fert, 8);
  assert.throws(() => L.exportFert(W, 1), /0 more/);
  assert.equal(L.importFert(W, 1, "tx:1"), true); assert.equal(L.importFert(W, 1, "tx:1"), false);
});

test("practice deeds: up to 3, stake, deck costs 0.01 test ETH, unstake drops deck and tending", () => {
  const { e, L } = setup();
  const d = L.testDeed(W); L.testStake(W, d.id); L.testDeck(W, d.id);
  assert.equal(e.state(W).eth, 0.99);
  L.testUnstake(W, d.id); const v = L.view(W).deeds[0]; assert.equal(v.staked, false); assert.equal(v.deck, false);
  L.testDeed(W); L.testDeed(W); assert.throws(() => L.testDeed(W), /up to 3/);
});
