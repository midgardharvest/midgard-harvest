const { expect } = require("chai");
const { ethers, network } = require("hardhat");

const FLAGS = (1n << 13n) | (1n << 9n) | (1n << 6n) | (1n << 2n);   // beforeInitialize, beforeRemoveLiquidity, afterSwap, afterSwapReturnsDelta
const MIN_SQRT = 4295128739n + 1n, MAX_SQRT = 1461446703485210103287273052203988822378723970342n - 1n;
const E = ethers.parseEther, ZERO = ethers.ZeroAddress;
const time = async (s) => { await network.provider.send("evm_increaseTime", [s]); await network.provider.send("evm_mine"); };

async function mineSalt(deployer, initCode) {
  const h = ethers.keccak256(initCode);
  for (let i = 0n; ; i++) {
    const salt = ethers.zeroPadValue(ethers.toBeHex(i), 32);
    const addr = ethers.getCreate2Address(deployer, salt, h);
    if ((BigInt(addr) & 0x3fffn) === FLAGS) return { salt, addr };
  }
}

async function deploy() {
  const [owner, signer, team, treasury, alice, bob, keeper] = await ethers.getSigners();
  const pm = await (await ethers.getContractFactory("PoolManager")).deploy(owner.address);
  const launcher = await (await ethers.getContractFactory("MeadLauncher")).deploy(pm);
  const mead = await ethers.getContractAt("MeadToken", await launcher.mead());
  const coop = await (await ethers.getContractFactory("MeadCoop")).deploy(pm, mead, owner.address);
  const c2 = await (await ethers.getContractFactory("Create2Deployer")).deploy();
  const HookF = await ethers.getContractFactory("MeadHook");
  const init = HookF.bytecode + HookF.interface.encodeDeploy([await pm.getAddress(), await mead.getAddress(), await launcher.getAddress(), owner.address, await coop.getAddress(), team.address, treasury.address]).slice(2);
  const { salt, addr } = await mineSalt(await c2.getAddress(), init);
  await c2.deploy(init, salt);
  const hook = await ethers.getContractAt("MeadHook", addr);
  const vault = await (await ethers.getContractFactory("RuneVault")).deploy(mead, owner.address, signer.address);
  const startTick = 166200, tickLower = startTick - 60 * 3000;
  await launcher.launch(hook, startTick, tickLower, vault, treasury.address);
  const key = await launcher.key();
  const k = { currency0: key[0], currency1: key[1], fee: key[2], tickSpacing: key[3], hooks: key[4] };
  await coop.setPool(k);
  const prices = [E("0.005"), E("0.01"), E("0.05"), E("0.1"), E("0.25")];
  const barn = await (await ethers.getContractFactory("FreyrsBarn")).deploy(owner.address, signer.address, coop, prices, E("0.01"));
  await coop.setPayouts(vault, ZERO, barn);
  const router = await (await ethers.getContractFactory("PoolSwapTest")).deploy(pm);
  const lp = await (await ethers.getContractFactory("PoolModifyLiquidityTest")).deploy(pm);
  const S = { takeClaims: false, settleUsingBurn: false };
  const buy = (who, eth) => router.connect(who).swap(k, { zeroForOne: true, amountSpecified: -eth, sqrtPriceLimitX96: MIN_SQRT }, S, "0x", { value: eth });
  const sell = async (who, amt) => { await mead.connect(who).approve(router, amt); return router.connect(who).swap(k, { zeroForOne: false, amountSpecified: -amt, sqrtPriceLimitX96: MAX_SQRT }, S, "0x"); };
  return { owner, signer, team, treasury, alice, bob, keeper, pm, launcher, mead, coop, hook, vault, barn, router, lp, k, buy, sell, prices, startTick, tickLower };
}

describe("Midgard Harvest contracts", function () {
  this.timeout(600000);
  let x;
  before(async () => { x = await deploy(); });

  it("launch: 80M locked in the pool, 10M to the Rune Vault, 10M to the treasury, nothing to the deployer", async () => {
    expect(await x.mead.totalSupply()).to.equal(E("100000000"));
    expect(await x.mead.balanceOf(x.vault)).to.equal(E("10000000"));
    expect(await x.mead.balanceOf(x.treasury.address)).to.equal(E("10000000"));
    expect(await x.mead.balanceOf(x.owner.address)).to.equal(0n);
    expect(await x.mead.balanceOf(x.pm)).to.be.closeTo(E("80000000"), E("1"));
    expect(await x.hook.initialized()).to.equal(true);
  });

  it("nobody can create a second pool with the hook", async () => {
    const other = { ...x.k, tickSpacing: 120 };
    await expect(x.pm.initialize(other, 79228162514264337593543950336n)).to.be.reverted;
  });

  it("launch tax: a buy at launch pays ~90%, mostly to the treasury", async () => {
    expect(await x.hook.launchTaxBps()).to.be.closeTo(9000n, 5n);
    const before = await x.mead.balanceOf(x.alice.address);
    await x.buy(x.alice, E("0.01"));
    const got = (await x.mead.balanceOf(x.alice.address)) - before;
    const tr = await x.hook.owedTreasury(1), base = (await x.hook.owedCoop(1)) + (await x.hook.owedLand(1)) + (await x.hook.owedTeam(1));
    expect(got).to.be.gt(0n);
    expect(tr * 100n / (tr + base + got)).to.be.within(85n, 89n);    // ~88% extra
  });

  it("launch tax eases: ~63% at 1h, ~24% at 3h, 2% after 6h", async () => {
    await time(3600); expect(await x.hook.launchTaxBps()).to.be.closeTo(6311n, 30n);
    await time(7200); expect(await x.hook.launchTaxBps()).to.be.closeTo(2400n, 30n);
    await time(3 * 3600); expect(await x.hook.launchTaxBps()).to.equal(200n);
  });

  it("after launch: buys pay 2%, sells pay 3% in ETH, split 60/30/10 (land -> Co-op)", async () => {
    const c0 = await x.hook.owedCoop(1), l0 = await x.hook.owedLand(1), t0 = await x.hook.owedTeam(1);
    const bal = await x.mead.balanceOf(x.bob.address);
    await x.buy(x.bob, E("1"));
    const got = (await x.mead.balanceOf(x.bob.address)) - bal;
    const fee = (await x.hook.owedCoop(1)) - c0 + (await x.hook.owedLand(1)) - l0 + (await x.hook.owedTeam(1)) - t0;
    expect(fee * 10000n / (fee + got)).to.be.closeTo(200n, 1n);
    const e0 = await x.hook.owedCoop(0) + await x.hook.owedLand(0) + await x.hook.owedTeam(0);
    const ethBefore = await ethers.provider.getBalance(x.bob.address);
    const tx = await x.sell(x.bob, got / 10n); const rc = await tx.wait();
    const ethFee = (await x.hook.owedCoop(0)) + (await x.hook.owedLand(0)) + (await x.hook.owedTeam(0)) - e0;
    expect(ethFee).to.be.gt(0n);
    const received = (await ethers.provider.getBalance(x.bob.address)) - ethBefore + rc.gasUsed * rc.gasPrice;
    expect(ethFee * 10000n / (ethFee + received)).to.be.closeTo(300n, 1n);
  });

  it("liquidity can never be removed", async () => {
    await expect(x.lp.modifyLiquidity(x.k, { tickLower: x.tickLower, tickUpper: x.startTick, liquidityDelta: -1n, salt: ethers.ZeroHash }, "0x")).to.be.reverted;
  });

  it("heavy selling raises the sell tax (surge to the Co-op), and it decays", async () => {
    await x.buy(x.alice, E("8"));
    const all = await x.mead.balanceOf(x.alice.address);
    await x.sell(x.alice, all / 2n);
    expect(await x.hook.surgeBps()).to.be.gt(0n);
    await time(6 * 3600 + 1);
    expect(await x.hook.surgeBps()).to.equal(0n);
  });

  it("distribute pays the Co-op, team and treasury (land share goes to the Co-op)", async () => {
    const t = await ethers.provider.getBalance(x.team.address), c = await ethers.provider.getBalance(x.coop);
    const owedTeam = await x.hook.owedTeam(0);
    await x.hook.connect(x.keeper).distribute();
    expect((await ethers.provider.getBalance(x.team.address)) - t).to.equal(owedTeam);
    expect((await ethers.provider.getBalance(x.coop)) - c).to.be.gt(0n);
    expect(await x.hook.owedCoop(0)).to.equal(0n);
    expect(await x.mead.balanceOf(x.coop)).to.be.gt(0n);
  });

  it("Freyr's Barn: packs and boar; boar ETH goes to the Co-op", async () => {
    await expect(x.barn.connect(x.alice).buyPacks(3, 2, { value: E("0.2") })).to.emit(x.barn, "PackBought").withArgs(x.alice.address, 3, 1, 2, E("0.2"));
    await expect(x.barn.connect(x.alice).buyPacks(3, 2, { value: E("0.1") })).to.be.revertedWithCustomError(x.barn, "WrongPayment");
    const c = await ethers.provider.getBalance(x.coop);
    await x.barn.connect(x.alice).buyBoar({ value: E("0.01") });
    expect((await ethers.provider.getBalance(x.coop)) - c).to.equal(E("0.01"));
    await expect(x.barn.connect(x.alice).buyBoar({ value: E("0.01") })).to.be.revertedWithCustomError(x.barn, "AlreadyHasBoar");
  });

  it("Dwarf Exchange claims: signed running total, no replay, wrong signer refused", async () => {
    const total = E("0.05"), sig = await x.signer.signMessage(ethers.getBytes(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["string", "uint256", "address", "address", "uint256"], ["MidgardHarvest:dwarf", 31337, await x.barn.getAddress(), x.alice.address, total]))));
    await expect(x.barn.connect(x.alice).claim(total, sig)).to.changeEtherBalance(x.alice, total);
    await expect(x.barn.connect(x.alice).claim(total, sig)).to.be.revertedWithCustomError(x.barn, "NothingToClaim");
    await expect(x.barn.connect(x.bob).claim(total, sig)).to.be.revertedWithCustomError(x.barn, "BadSignature");
    const fake = await x.bob.signMessage(ethers.getBytes(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["string", "uint256", "address", "address", "uint256"], ["MidgardHarvest:dwarf", 31337, await x.barn.getAddress(), x.bob.address, total]))));
    await expect(x.barn.connect(x.bob).claim(total, fake)).to.be.revertedWithCustomError(x.barn, "BadSignature");
  });

  it("Mead Hall claims: the Barn buys $MEAD through the Co-op tax-free and sends it to the player", async () => {
    const total = E("0.02"), enc = ethers.AbiCoder.defaultAbiCoder().encode(["string", "uint256", "address", "address", "uint256"], ["MidgardHarvest:meadhall", 31337, await x.barn.getAddress(), x.bob.address, total]);
    const sig = await x.signer.signMessage(ethers.getBytes(ethers.keccak256(enc)));
    const owed = await x.hook.owedCoop(1), m = await x.mead.balanceOf(x.bob.address);
    await x.barn.connect(x.bob).claimMead(total, 1n, sig);
    expect((await x.mead.balanceOf(x.bob.address)) - m).to.be.gt(0n);
    expect(await x.hook.owedCoop(1)).to.equal(owed);   // no tax taken
  });

  it("Co-op buy: 3%/day released over time, 0.1% to the trigger, $MEAD forwarded to the Rune Vault, no tax", async () => {
    await x.owner.sendTransaction({ to: await x.coop.getAddress(), value: E("10") });
    await time(86400);
    const v = await x.mead.balanceOf(x.vault), owed = await x.hook.owedCoop(1);
    const due = await x.coop.due(), kb = await ethers.provider.getBalance(x.keeper.address);
    const rc = await (await x.coop.connect(x.keeper).buy()).wait();
    const reward = (await ethers.provider.getBalance(x.keeper.address)) - kb + rc.gasUsed * rc.gasPrice;
    expect(reward).to.be.closeTo(due * 10n / 10000n, due / 100000n + 1n);
    expect((await x.mead.balanceOf(x.vault)) - v).to.be.gt(0n);
    expect(await x.hook.owedCoop(1)).to.equal(owed);
    await expect(x.coop.connect(x.keeper).buy()).to.be.revertedWithCustomError(x.coop, "TooSoon");
  });

  it("Rune Vault claims: signed running total, paid once", async () => {
    const total = E("1234"), enc = ethers.AbiCoder.defaultAbiCoder().encode(["string", "uint256", "address", "address", "uint256"], ["MidgardHarvest:runes", 31337, await x.vault.getAddress(), x.alice.address, total]);
    const sig = await x.signer.signMessage(ethers.getBytes(ethers.keccak256(enc)));
    const m = await x.mead.balanceOf(x.alice.address);
    await x.vault.connect(x.alice).claim(total, sig);
    expect((await x.mead.balanceOf(x.alice.address)) - m).to.equal(total);
    await expect(x.vault.connect(x.alice).claim(total, sig)).to.be.revertedWithCustomError(x.vault, "NothingToClaim");
  });

  it("only the owner can change payouts; nobody can withdraw the Co-op's ETH", async () => {
    await expect(x.hook.connect(x.alice).setPayouts(x.alice.address, ZERO, x.alice.address, x.alice.address)).to.be.revertedWithCustomError(x.hook, "NotOwner");
    await expect(x.coop.connect(x.alice).setPayouts(x.alice.address, ZERO, x.alice.address)).to.be.revertedWithCustomError(x.coop, "NotOwner");
    await expect(x.coop.connect(x.owner).setPool(x.k)).to.be.revertedWith("pool already set");
    expect(x.coop.interface.fragments.some((f) => f.type === "function" && /withdraw/i.test(f.name))).to.equal(false);
  });
});

describe("Freyr's Barn reserve", function () {
  it("nothing can be swept until the owner sets a reserve; then only what is above it", async () => {
    const [o, s, c] = await ethers.getSigners();
    const barn = await (await ethers.getContractFactory("FreyrsBarn")).deploy(o.address, s.address, c.address, [1n, 1n, 1n, 1n, 1n], 1n);
    await o.sendTransaction({ to: await barn.getAddress(), value: ethers.parseEther("1") });
    const before = await ethers.provider.getBalance(c.address);
    await barn.sweep();
    expect(await ethers.provider.getBalance(c.address)).to.equal(before);
    await barn.setReserve(ethers.parseEther("0.4"));
    await barn.sweep();
    expect((await ethers.provider.getBalance(c.address)) - before).to.equal(ethers.parseEther("0.6"));
    await expect(barn.connect(s).setReserve(0)).to.be.reverted;
  });
});
