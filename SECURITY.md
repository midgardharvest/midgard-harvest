# Security notes

Internal review, 2026-11-28. This is not an external audit: have the contracts audited before large amounts of money go in.

## What is enforced by the contracts

| Property | Where | Tested |
|---|---|---|
| $MEAD supply fixed at 100,000,000, no owner, no mint, no pause | MeadToken | yes |
| Pool liquidity can never be removed (`beforeRemoveLiquidity` reverts) | MeadHook | yes |
| Only the launcher can open a pool with the hook, once | MeadHook | yes |
| Base tax hard-capped: buy 2%, sell 3%; surge at most +12%; launch tax only in the first 6 hours | MeadHook (constants) | yes |
| Nobody can withdraw the Co-op's ETH; it only leaves as $MEAD buys, the 0.1% trigger reward and Mead Hall purchases | MeadCoop | yes |
| A Co-op buy moves the price at most ~3% (the rest waits for the next buy) | MeadCoop | partly (buy runs) |
| Claims pay a signed running total minus what was already paid: no replay, no double pay | FreyrsBarn, RuneVault, DeedRewards | yes |
| Export vouchers are single-use | MidgardItems | yes |
| Unstaking works while staking is paused | DeedStaking | yes |
| A burn fails rather than pay less than the minimum the player accepted | DeedStaking | yes |
| Nothing can be swept from Freyr's Barn until the owner sets a reserve | FreyrsBarn | yes |

## Trust assumptions (said plainly in /docs)

1. **The game server's signing key.** It signs Dwarf Exchange, Mead Hall, Rune Stone and Co-op Rewards totals and item vouchers. If it leaked, an attacker could claim up to what those contracts hold (Barn ETH above nothing, Rune Vault $MEAD, Co-op Rewards $MEAD) until the owner rotates the signer with `setSigner`. The key lives in `data/signer.json` (mode 0600) on the server and holds no funds.
2. **The owner (use a Safe multisig).** It can point tax and Co-op payouts at new addresses, set prices (deck price capped at 0.1 ETH), pause the shop and staking (never claims or unstaking), rotate signers, and set the Barn reserve. It cannot mint $MEAD, remove liquidity, raise taxes above the caps, pause $MEAD trading, or take ETH out of the Co-op or the Root Cellars.
3. **Deed reveal.** The owner commits a future drand round, then submits that round's randomness. The contract cannot verify a drand signature, so anyone should check the published randomness against drand for that round.
4. **Off-chain game state.** Plots, growth, Rune Stone weights, Fertilizer and tending are counted by the server and paid through signed totals. Randomness for packs and digs comes from drand and can be recomputed by anyone.
5. **Barn solvency.** Dwarf Exchange claims are paid from pack revenue held in the Barn. Set the reserve above what players are owed before sweeping to the Co-op.

## Known limits

- `distribute()` (hook) and `split()` (royalties) send ETH to the configured addresses; a reverting recipient blocks them until the owner points payouts elsewhere.
- A Co-op buy can be front-run within its 3% price band.
- Server sessions are 30-day HttpOnly cookies (Secure, SameSite=Strict); the API checks Origin on every POST and rate-limits per IP.
