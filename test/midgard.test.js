import test from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../game/engine.js";
import { attachMidgard, weatherOf, errandsFor, HOUR, BREW_MS } from "../game/midgard.js";

const W = "0x00000000000000000000000000000000000000a1";
function setup(start = "2026-12-01T15:00:00Z") {
  let t = Date.parse(start);
  const clock = { now: () => t, add: (ms) => (t += ms), set: (v) => (t = v) };
  const e = createEngine({ roundReady: () => true, now: clock.now, beacon: async () => "aa".repeat(32), launchDay: "2026-12-01" });
  const m = attachMidgard(e, { now: clock.now }); e.hooks.chore = m.chore;
  return { e, m, clock };
}
async function grow(e, clock, n) {   // buy, open and plant n seeds, then let them ripen
  e.buyPacks(W, "wood", n); await e.reveal(W);
  e.state(W).seeds.forEach((s, i) => e.plant(W, s.id, i));
  clock.add(13 * HOUR);
}
const stormHour = (from) => { let h = Math.floor(from / HOUR) + 1; while (weatherOf(h) !== "storm") h++; return h; };

test("weather: fixed per hour, every kind shows up, about 1 hour in 10 is a storm", () => {
  assert.equal(weatherOf(123456), weatherOf(123456));
  const n = { clear: 0, rain: 0, snow: 0, storm: 0 }; for (let h = 0; h < 5000; h++) n[weatherOf(h)]++;
  assert.ok(n.storm > 400 && n.storm < 600, JSON.stringify(n)); assert.ok(n.rain && n.snow && n.clear);
});

test("a storm speeds up every growing crop by 20% of what is left, once per storm, offline farmers included", async () => {
  const { e, m, clock } = setup();
  const h = stormHour(clock.now()); clock.set(h * HOUR - 10 * 60_000);   // plant 10 minutes before the storm
  e.buyPacks(W, "wood", 1); await e.reveal(W); const seed = e.state(W).seeds[0]; e.plant(W, seed.id, 0);
  clock.set(h * HOUR + 1000);
  const before = e.state(W).plot[0].ripe, left = before - clock.now();
  assert.ok(left > 0, "the crop is still growing when the storm comes");
  const r = m.weatherTick(); assert.equal(r.crops, 1);
  assert.equal(e.state(W).plot[0].ripe, before - Math.floor(left * 0.2));
  assert.equal(m.weatherTick(), null, "the same storm never applies twice");
  assert.equal(e.state(W).plot[0].ripe, before - Math.floor(left * 0.2));
});

test("no storm, no change", () => {
  const { m, clock } = setup(); let h = Math.floor(clock.now() / HOUR); while (weatherOf(h) === "storm") h++;
  clock.set(h * HOUR + 5); assert.equal(m.weatherTick(), null);
});

test("ravens: three errands, progress from real play, each claim once, bonus after all three", async () => {
  const { e, m, clock } = setup();
  const list = m.errands(W).items; assert.equal(list.length, 3);
  assert.deepEqual(list.map((x) => x.kind).slice(0, 2), ["plant", "harvest"]);
  assert.throws(() => m.claimErrand(W, 0), /still waiting/);
  await grow(e, clock, 5);
  const day = m.errands(W); assert.ok(day.items[0].done, "planting counted");
  m.claimErrand(W, 0); assert.equal(e.state(W).dew, 1);
  assert.throws(() => m.claimErrand(W, 0), /Already claimed/);
  for (const s of e.state(W).plot) e.harvest(W, s.slot);
  m.claimErrand(W, 1); assert.equal(e.state(W).dew, 2);
  assert.throws(() => m.claimErrand(W, 3), /all three/);
  const third = m.errands(W).items[2];
  if (third.kind === "sell") e.sell(W, e.state(W).bag.slice(0, third.need).map((c) => c.id), "dwarf");
  else m.brew(W, [e.state(W).bag[0].id]);
  m.claimErrand(W, 2); m.claimErrand(W, 3); assert.equal(e.state(W).dew, 4);
  assert.throws(() => m.claimErrand(W, 3), /Already claimed/);
  assert.throws(() => m.claimErrand(W, 7), /Pick an errand/);
});

test("ravens: errands are the same all day, new the next farm day, and progress resets", async () => {
  const { e, m, clock } = setup();
  assert.deepEqual(errandsFor(W, "2026-12-01"), errandsFor(W, "2026-12-01"));
  await grow(e, clock, 2); assert.equal(m.errands(W).items[0].have, 2);
  clock.add(24 * HOUR); assert.equal(m.errands(W).items[0].have, 0);
});

test("claiming the same errand twice at once pays once", async () => {
  const { e, m, clock } = setup(); await grow(e, clock, 5);
  const rs = await Promise.allSettled([Promise.resolve().then(() => m.claimErrand(W, 0)), Promise.resolve().then(() => m.claimErrand(W, 0))]);
  assert.equal(rs.filter((r) => r.status === "fulfilled").length, 1); assert.equal(e.state(W).dew, 1);
});

test("Idunn's Dew cuts 25% of the full grow time, one per crop, and needs Dew", async () => {
  const { e, m, clock } = setup();
  e.buyPacks(W, "wood", 1); await e.reveal(W); const s = e.state(W).seeds[0]; e.plant(W, s.id, 0);
  assert.throws(() => m.useDew(W, 0), /no Idunn's Dew/);
  e.db.prepare("UPDATE users SET dew = 2 WHERE wallet = ?").run(W);
  const before = e.state(W).plot[0].ripe; m.useDew(W, 0);
  assert.equal(e.state(W).plot[0].ripe, before - Math.round(s.growMs * 0.25)); assert.equal(e.state(W).dew, 1);
  assert.throws(() => m.useDew(W, 0), /already had/);
  assert.throws(() => m.useDew(W, 5), /Nothing is growing/);
});

test("brewing: crops are locked for 4 hours, come back as mead with the same value, a full barrel leaves 1 Dew", async () => {
  const { e, m, clock } = setup(); await grow(e, clock, 4);
  for (const s of e.state(W).plot) e.harvest(W, s.slot);
  const bag = e.state(W).bag, ids = bag.slice(0, 3).map((c) => c.id), value = bag.slice(0, 3).reduce((a, c) => a + c.value, 0);
  assert.throws(() => m.brew(W, []), /1 to 3/); assert.throws(() => m.brew(W, bag.map((c) => c.id)), /1 to 3/);
  m.brew(W, ids);
  assert.equal(e.state(W).bag.length, 1, "brewing crops leave the bag");
  assert.throws(() => e.sell(W, [ids[0]], "dwarf"), /not in your bag/, "a brewing crop cannot be sold");
  assert.throws(() => m.brew(W, [bag[3].id]), /already brewing/);
  assert.throws(() => m.tapBarrel(W), /not ready/);
  clock.add(BREW_MS);
  assert.deepEqual(m.tapBarrel(W), { mead: 3, dew: 1 });
  const after = e.state(W).bag.filter((c) => ids.includes(c.id));
  assert.equal(after.length, 3); assert.ok(after.every((c) => c.brewed > 0));
  assert.equal(after.reduce((a, c) => a + c.value, 0), value, "value unchanged");
  assert.equal(e.state(W).dew, 1); assert.throws(() => m.tapBarrel(W), /Nothing is brewing/);
  assert.throws(() => m.brew(W, [ids[0]]), /already mead/, "mead cannot be brewed again");
  const r = e.sell(W, ids, "dwarf"); assert.equal(r.sold, 3);
});

test("brewing: a small barrel gives no Dew, someone else's crop is refused, tapping twice at once pays once", async () => {
  const { e, m, clock } = setup(); await grow(e, clock, 2);
  for (const s of e.state(W).plot) e.harvest(W, s.slot);
  const other = "0x00000000000000000000000000000000000000b2";
  assert.throws(() => m.brew(other, [e.state(W).bag[0].id]), /not in your bag/);
  m.brew(W, [e.state(W).bag[0].id]); clock.add(BREW_MS);
  const rs = await Promise.allSettled([Promise.resolve().then(() => m.tapBarrel(W)), Promise.resolve().then(() => m.tapBarrel(W))]);
  assert.equal(rs.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(rs.find((r) => r.status === "fulfilled").value.dew, 0); assert.equal(e.state(W).dew, 0);
});

test("brewing a barrel finishes a brew errand the same farm day", async () => {
  const { e, m, clock } = setup();
  let w; for (let i = 1; i < 500 && !w; i++) { const c = "0x" + i.toString(16).padStart(40, "0"); if (errandsFor(c, "2026-12-01")[2].kind === "brew") w = c; }
  e.buyPacks(w, "wood", 2); await e.reveal(w); e.state(w).seeds.forEach((s, i) => e.plant(w, s.id, i)); clock.add(13 * HOUR);
  for (const s of e.state(w).plot) e.harvest(w, s.slot);
  assert.equal(m.errands(w).items[2].done, false);
  m.brew(w, [e.state(w).bag[0].id]);
  assert.equal(m.errands(w).items[2].done, true); assert.equal(m.claimErrand(w, 2).gained, 1);
});
