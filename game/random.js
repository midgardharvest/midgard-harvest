// Public randomness from drand quicknet (a new beacon every 3 s, signed by the League of Entropy).
// A pack or a stone roll uses a round that did not exist yet when the action was taken, so nobody (us included)
// could know the outcome in advance, and anyone can recompute it from the round number.
import { createHash } from "node:crypto";

export const DRAND = {
  chain: "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  genesis: 1692803367, period: 3,
  urls: ["https://api.drand.sh", "https://drand.cloudflare.com", "https://api2.drand.sh"],
};

/** The first round strictly after time t (ms), plus one more so it cannot already be public. */
export const futureRound = (t = Date.now()) => Math.floor((t / 1000 - DRAND.genesis) / DRAND.period) + 2;
export const roundTime = (round) => (DRAND.genesis + (round - 1) * DRAND.period) * 1000;

const cache = new Map(), inflight = new Map();
/** Ask every drand relay at once and take the first valid answer (a slow or blocked relay never holds a pack up). */
export async function beacon(round, fetchImpl = fetch) {
  if (cache.has(round)) return cache.get(round);
  if (inflight.has(round)) return inflight.get(round);
  const one = async (u) => {
    const r = await fetchImpl(`${u}/${DRAND.chain}/public/${round}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`drand ${u} HTTP ${r.status}`);
    const j = await r.json(); if (!j.randomness || j.round !== round) throw new Error(`drand ${u} sent another round`);
    return j.randomness;
  };
  const p = Promise.any(DRAND.urls.map(one))
    .then((rnd) => { cache.set(round, rnd); if (cache.size > 5000) cache.clear(); return rnd; })
    .catch((e) => { throw e.errors?.[0] || new Error("drand unavailable"); })
    .finally(() => inflight.delete(round));
  inflight.set(round, p);
  return p;
}

/** A uniform number in [0,1) from a beacon and a label (e.g. "pack:123"). 52 bits, so it is exact in a double. */
export function uniform(randomness, label) {
  const h = createHash("sha256").update(randomness + ":" + label).digest();
  return Number(h.readBigUInt64BE(0) >> 12n) / 2 ** 52;
}
