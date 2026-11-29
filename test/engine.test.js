import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, launchPool } from "../game/engine.js";
import * as R from "../game/rules.js";

const W = "0x" + "ab".repeat(20), W2 = "0x" + "cd".repeat(20);
function setup(opts = {}) {
  let t = Date.parse("2026-12-01T15:00:00Z");
  const clock = { now: () => t, add: (ms) => (t += ms) };
  let rnd = (round) => "aa".repeat(32);   // deterministic "beacon"
  const e = createEngine({ roundReady: () => true, now: clock.now, beacon: async (round) => rnd(round), launchDay: "2026-12-01", ...opts });
  return { e, clock, setRnd: (f) => (rnd = f) };
}

test("rules: odds sum to 1, expected seed value is 99.5% of the pack price", () => {
  assert.ok(Math.abs(R.RARITIES.reduce((s, r) => s + r.odds, 0) - 1) < 1e-12);
  assert.ok(Math.abs(R.expectedValueShare() - 0.995) < 1e-12);
  assert.equal(R.rollRarity(0), "common"); assert.equal(R.rollRarity(0.9999), "mythic");
  assert.equal(R.growMs("wood", "mythic"), 12 * 36e5); assert.equal(R.growMs("rune", "common"), 36e5);
  assert.equal(R.growMs("wood", "mythic", 2), 6 * 36e5);
});

test("the launch pool pays about 10M MEAD over 30 days, 441k down to 226k", () => {
  assert.equal(launchPool(0), 441000); assert.equal(launchPool(29), 226000); assert.equal(launchPool(30), 0);
  const sum = Array.from({ length: 30 }, (_, i) => launchPool(i)).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 10_000_000) < 10_000, String(sum));
});

test("buy, reveal, plant, wait, harvest, sell at the Dwarf Exchange", async () => {
  const { e, clock } = setup();
  const b = e.buyPacks(W, "gold", 2); assert.equal(b.packs.length, 2); assert.equal(e.state(W).eth, 0.8);
  assert.throws(() => e.plant(W, b.packs[0], 0), /still being opened/);
  const seeds = await e.reveal(W); assert.equal(seeds.length, 2);
  const p = e.plant(W, b.packs[0], 3); assert.ok(p.ripe > clock.now());
  assert.throws(() => e.plant(W, b.packs[1], 3), /already growing/);
  assert.throws(() => e.harvest(W, 3), /Not ripe/);
  clock.add(13 * 36e5);
  const h = e.harvest(W, 3); assert.equal(h.value, R.cropValue("gold", seeds[0].rarity));
  const s = e.sell(W, [h.crop], "dwarf"); assert.ok(Math.abs(s.eth - h.value * 0.92) < 1e-6);
  assert.throws(() => e.sell(W, [h.crop], "dwarf"), /not in your bag/);
  assert.throws(() => e.sell(W, [b.packs[1]], "mead"), /not in your bag/);   // still a seed, not a crop
});

test("Gullinbursti: only crops planted after the boar can find a stone; 1 in 10 via drand; weight = value x size", async () => {
  const { e, clock, setRnd } = setup();
  const [p1, p2] = e.buyPacks(W, "silver", 2).packs; await e.reveal(W);
  e.plant(W, p1, 0);                     // before the boar: no dig
  e.buyBoar(W); clock.add(1000);
  e.plant(W, p2, 1);                     // after the boar: dig
  clock.add(13 * 36e5);
  assert.equal(e.harvest(W, 0).boarDigging, false);
  assert.equal(e.harvest(W, 1).boarDigging, true);
  setRnd(() => "00".repeat(32));         // find whatever hash this gives; try beacons until one is a hit
  let found = []; for (let i = 0; i < 200 && !found.length; i++) { setRnd(() => i.toString(16).padStart(64, "0")); e.db.exec("UPDATE digs SET done = 0"); found = await e.resolveDigs(W); }
  assert.equal(found.length, 1); assert.ok(Math.abs(found[0].weight - R.cropValue("silver", e.state(W).bag.find((c) => c.id === p2).rarity)) < 1e-9);
});

test("a stone is lost if the harvest is more than 48h after ripening, the crop still sells", async () => {
  const { e, clock } = setup();
  e.buyBoar(W); clock.add(1000);
  const [p] = e.buyPacks(W, "wood", 1).packs; await e.reveal(W); e.plant(W, p, 0);
  clock.add(13 * 36e5 + 49 * 36e5);
  assert.equal(e.harvest(W, 0).boarDigging, false);
});

test("daily settlement splits the pool by weight with a 5% cap and claims pay MEAD", async () => {
  const { e, clock } = setup();
  for (const w of [W, W2]) { e.buyBoar(w); }
  e.db.exec(`INSERT INTO stones (crop, wallet, day, tier, rarity, weight, found) VALUES (1, '${W}', '2026-12-01', 'gold', 'rare', 0.16, 0), (2, '${W2}', '2026-12-01', 'wood', 'common', 0.0025, 0)`);
  clock.add(24 * 36e5);                  // next farm day
  const s = await e.settle(); assert.equal(s.length, 1); assert.equal(s[0].pool, 441000);
  const c = e.claimStones(W); assert.equal(c.mead, 441000 * 0.05);   // capped at 5%
  const c2 = e.claimStones(W2); assert.equal(c2.mead, 441000 * 0.0025 / 0.1625);
  assert.equal((await e.settle()).length, 0);   // idempotent
});

test("boar levels: wait 16h x level, normal +1, feeding cuts 25% and costs Fertilizer = level", async () => {
  const { e, clock } = setup();
  e.buyBoar(W); assert.equal(e.boar(W).ready, false);
  await assert.rejects(e.train(W), /not ready/);
  clock.add(16 * 36e5); assert.equal((await e.train(W)).level, 2);
  e.grantFert(W, 10); const f = e.feed(W); assert.equal(f.feeds, 1); assert.equal(e.state(W).fert, 8);
  clock.add(32 * 36e5 * 0.75); assert.equal(e.boar(W).ready, true);
});

test("two requests at once never report the same pack twice", async () => {
  const slowBeacon = async () => { await new Promise((r) => setTimeout(r, 20)); return "bb".repeat(32); };
  const { e } = setup({ beacon: slowBeacon });
  e.buyPacks(W, "wood", 5);
  const [a, b] = await Promise.all([e.reveal(W), e.reveal(W)]);
  assert.equal(a.length + b.length, 5);
  assert.equal(new Set([...a, ...b].map((s) => s.pack)).size, 5);
});

test("two requests at once never report the same Rune Stone twice", async () => {
  const { e, clock, setRnd } = setup();
  e.buyBoar(W); clock.add(1000);
  const [p] = e.buyPacks(W, "wood", 1).packs; await e.reveal(W); e.plant(W, p, 0); clock.add(13 * 36e5);
  assert.equal(e.harvest(W, 0).boarDigging, true);
  let hit = null;   // find a beacon that makes this dig find a stone
  for (let i = 0; i < 400 && !hit; i++) { const hex = i.toString(16).padStart(64, "0"); setRnd(() => hex); e.db.exec("UPDATE digs SET done = 0"); e.db.exec("DELETE FROM stones"); if ((await e.resolveDigs(W)).length) hit = hex; }
  assert.ok(hit, "found a winning beacon");
  setRnd(() => hit); e.db.exec("UPDATE digs SET done = 0"); e.db.exec("DELETE FROM stones");
  const both = (await Promise.all([e.resolveDigs(W), e.resolveDigs(W)])).flat();
  assert.equal(both.length, 1, "one stone, reported once");
  assert.equal(e.db.prepare("SELECT COUNT(*) AS n FROM stones").get().n, 1);
});

test("training twice at once only counts once (a late lucky roll cannot undo a normal level)", async () => {
  const slowBeacon = async () => { await new Promise((r) => setTimeout(r, 30)); return "00".repeat(32); };
  const { e, clock } = setup({ beacon: slowBeacon });
  e.buyBoar(W); clock.add(16 * 36e5);
  const results = await Promise.allSettled([e.train(W, "lucky"), e.train(W, "normal")]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, "exactly one training applies");
  assert.equal(e.boar(W).level, 2, "the normal +1 stands");
  assert.match(results.find((r) => r.status === "rejected").reason.message, /already trained/);
});
