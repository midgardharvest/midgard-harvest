# Midgard Harvest

An onchain pixel farming game at the roots of Yggdrasil, on Robinhood Chain. Plant, harvest, brew mead, sell, let
Gullinbursti dig up Rune Stones, and own Hearthlands deeds. $MEAD has its taxes in a Uniswap v4 hook and liquidity that can
never be removed.

- Play: https://midgardharvest.fun/play
- Docs (every rule and number): https://midgardharvest.fun/docs
- On-chain proof page: https://midgardharvest.fun/proof
- X: https://x.com/midgardharvest

## Status

The game is **live in practice mode**: every new wallet gets test ETH, nothing moves on chain, and a banner says so on every
screen. The contracts in `contracts/` are tested but **not deployed yet**. When they are, their addresses go on `/docs` and
`/proof` and in this README. Until then, any token or contract that claims to be Midgard Harvest is not ours.

## What is in here

| Part | Where |
|---|---|
| Rules (every economy number) | `game/rules.js` |
| Game engine, Hearthlands | `game/engine.js`, `game/lands.js` |
| Weather, the ravens' errands, mead barrels | `game/midgard.js` |
| Randomness (drand beacon) | `game/random.js` |
| Server, chain watcher, signed claims | `server/server.js`, `server/chain.js` |
| Realtime Asgard lobby and chat | `server/lobby.js` |
| Pages and pixel art (drawn in code) | `web/` (`/`, `/play`, `/docs`, `/proof`, `/deploy`), `web/art.js`, `web/world.js` |
| Contracts | `contracts/contracts/` |
| Deploy to a server | `deploy/push.sh`, `deploy/remote.sh` |

## Check it yourself

- **Seed packs and Rune Stones** are rolled with the public [drand](https://drand.love) quicknet beacon, using a round that is
  published *after* you buy. Nobody, including us, can know the result in advance. See `game/random.js`.
- **Weather** for any hour is `sha256("midgard-weather:" + hourIndex)`: the first 4 bytes over 2^32 give storm below 0.1, rain
  below 0.3, snow below 0.4, clear otherwise. Anyone can compute the forecast. See `weatherOf` in `game/midgard.js`.
- **Ravens' errands** are `sha256("ravens:" + wallet + ":" + day + ":" + k)`, the same way.
- Nothing in the weather, errands or mead barrels creates ETH or $MEAD. Their rewards are Idunn's Dew, an in-game item that
  only speeds up a crop and cannot be exported.

## Tests

```
npm install
npm test                                        # game engine, lands, weather, errands, barrels (26)
cd contracts && npm install && npx hardhat test # contracts on a real Uniswap v4 PoolManager (23)
```

Browser end-to-end tests (practice mode, and live mode on a local Hardhat chain with the browser deploy) run before every release.

## Run it locally

```
npm install
node server/server.js          # http://127.0.0.1:5990, practice mode
DEV_SPEED=200 node server/server.js   # practice only: game time runs 200x faster for testing
```

Node 22.5 or newer (it uses `node:sqlite`).

## Launch order

1. `DOMAIN=… HOSTIP=… SSH_KEY=… bash deploy/push.sh`, then again with `GET_CERT=1` once DNS points at the server. The site runs in practice mode.
2. Open `https://DOMAIN/deploy` with the deployer wallet. Owner = a Safe multisig if possible. About 18 transactions. Copy the block it prints.
3. Save that block as `data/contracts.json` on the server, set `PRACTICE=0` in `midgard.env`, restart `midgard-harvest`.
4. Owner (multisig) follow-ups:
   - `FreyrsBarn.setReserve(…)` once there is revenue: what stays for player claims; the rest can be swept to the Co-op.
   - `HearthlandsDeed.setBaseURI("https://DOMAIN/deeds/")` and `setMint(true, price, maxPerWallet)` when the deed mint opens.
   - After the mint: `commitReveal(round)` with a drand round at least 10 rounds ahead, then `reveal(randomness of that round)`.
   - If the owner is a Safe, also run the calls /deploy lists (setPool, setStaking, setRoyalty, setPayouts on the Co-op and the hook).
5. Post the contract addresses on `/docs` (official links) and pin them.

See `SECURITY.md` for the trust assumptions and what the team can change. Art credits: `web/assets/CREDITS.txt` (CC0 tileset)
plus our own pixel art drawn in `web/art.js`.
