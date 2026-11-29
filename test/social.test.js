import test from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../game/engine.js";
import { attachMidgard } from "../game/midgard.js";
import { attachSocial, SAGAS, INVITE_CAP, INVITE_DEW } from "../game/social.js";

const W = (n) => "0x" + n.toString(16).padStart(40, "0");
function setup() {
  let t = Date.parse("2026-12-01T15:00:00Z");
  const clock = { now: () => t, add: (ms) => (t += ms) };
  const e = createEngine({ roundReady: () => true, now: clock.now, beacon: async () => "aa".repeat(32), launchDay: "2026-12-01" });
  const m = attachMidgard(e, { now: clock.now }); e.hooks.chore = m.chore;
  const s = attachSocial(e, { now: clock.now });
  return { e, m, s, clock };
}
const openPack = async (e, w) => { e.buyPacks(w, "wood", 1); await e.reveal(w); };

test("invite codes: 8 letters, the same every time, different per wallet", () => {
  const { s } = setup();
  const a = s.codeFor(W(1)); assert.match(a, /^[a-zA-Z0-9]{8}$/); assert.equal(s.codeFor(W(1)), a); assert.notEqual(s.codeFor(W(2)), a);
});

test("an invite pays both farmers once the new farmer opens a pack, and only once", async () => {
  const { e, s } = setup(); const host = W(1), guest = W(2);
  s.accept(guest, s.codeFor(host));
  assert.equal(s.settleInvite(guest), null, "nothing before the first pack");
  await openPack(e, guest);
  assert.equal(s.settleInvite(guest).dew, INVITE_DEW);
  assert.equal(s.settleInvite(guest), null, "paid once");
  assert.equal(e.state(guest).dew, INVITE_DEW); assert.equal(e.state(host).dew, INVITE_DEW);
  assert.deepEqual([s.invites(host).joined, s.invites(host).opened], [1, 1]);
});

test("invites refuse: own link, a second invite, farmers who already have packs, junk codes", async () => {
  const { e, s } = setup(); const host = W(1);
  assert.throws(() => s.accept(host, s.codeFor(host)), /your own/);
  s.accept(W(2), s.codeFor(host)); assert.throws(() => s.accept(W(2), s.codeFor(W(3))), /already joined/);
  await openPack(e, W(4)); assert.throws(() => s.accept(W(4), s.codeFor(host)), /new farmers/);
  assert.throws(() => s.accept(W(5), "nope"), /not valid/); assert.throws(() => s.accept(W(5), "ZZZZZZZZ"), /not valid/);
});

test("an inviter is rewarded for at most 25 farmers; the new farmers always get theirs", async () => {
  const { e, s } = setup(); const host = W(1), code = s.codeFor(host);
  for (let i = 0; i < INVITE_CAP + 3; i++) { const g = W(100 + i); s.accept(g, code); await openPack(e, g); s.settleInvite(g); assert.equal(e.state(g).dew, INVITE_DEW); }
  assert.equal(e.state(host).dew, INVITE_CAP * INVITE_DEW);
  assert.equal(s.invites(host).rewarded, INVITE_CAP);
});

test("settling the same invite twice at once pays once", async () => {
  const { e, s } = setup(); s.accept(W(2), s.codeFor(W(1))); await openPack(e, W(2));
  const r = await Promise.all([Promise.resolve().then(() => s.settleInvite(W(2))), Promise.resolve().then(() => s.settleInvite(W(2)))]);
  assert.equal(r.filter(Boolean).length, 1); assert.equal(e.state(W(1)).dew, INVITE_DEW);
});

test("sagas: earned from real play, stored, reported as fresh only once", async () => {
  const { e, m, s, clock } = setup(); const w = W(9);
  assert.equal(s.sagas(w).earned, 0);
  e.buyPacks(w, "wood", 2); await e.reveal(w); e.state(w).seeds.forEach((x, i) => e.plant(w, x.id, i));
  let r = s.sagas(w); assert.deepEqual(r.fresh, ["first-seed"]);
  clock.add(13 * 36e5); for (const p of e.state(w).plot) e.harvest(w, p.slot);
  r = s.sagas(w); assert.deepEqual(r.fresh, ["first-harvest"]); assert.equal(s.sagas(w).fresh.length, 0, "not fresh twice");
  m.chore(w, "asgard", 1); assert.deepEqual(s.sagas(w).fresh, ["bifrost"]);
  m.brew(w, [e.state(w).bag[0].id]); clock.add(4 * 36e5 + 1); m.tapBarrel(w); assert.deepEqual(s.sagas(w).fresh, ["brewer"]);
  assert.equal(s.sagas(w).list.length, SAGAS.length); assert.equal(s.sagaCount(w), 4);
});

test("the Hearth-Friend saga comes with the first rewarded invite", async () => {
  const { e, s } = setup(); s.accept(W(2), s.codeFor(W(1))); await openPack(e, W(2)); s.settleInvite(W(2));
  assert.ok(s.sagas(W(1)).fresh.includes("friend"));
});
