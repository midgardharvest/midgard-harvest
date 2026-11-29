const { expect } = require("chai");
const { ethers } = require("hardhat");
const E = ethers.parseEther, enc = ethers.AbiCoder.defaultAbiCoder();

describe("Hearthlands: deeds, staking, cellars, Silo, rewards, items", function () {
  this.timeout(600000);
  let o, signer, coop, team, a, b, mead, deed, staking, rewards, splitter, items, common, mythic;
  before(async () => {
    [o, signer, coop, team, a, b] = await ethers.getSigners();
    mead = await (await ethers.getContractFactory("MeadToken")).deploy(o.address);
    deed = await (await ethers.getContractFactory("HearthlandsDeed")).deploy(o.address, coop.address, team.address, o.address, E("0.01"));
    staking = await (await ethers.getContractFactory("DeedStaking")).deploy(deed, mead, o.address);
    await deed.setStaking(staking);
    rewards = await (await ethers.getContractFactory("DeedRewards")).deploy(mead, staking, o.address, signer.address);
    splitter = await (await ethers.getContractFactory("RoyaltySplitter")).deploy(staking, coop.address, team.address);
    await deed.setRoyalty(splitter);
    items = await (await ethers.getContractFactory("MidgardItems")).deploy("https://example/items/{id}.json", o.address, signer.address, splitter);
  });

  it("mint: price, wallet limit, 60% Co-op / 40% team, closed mint refused", async () => {
    await expect(deed.connect(a).mint(1, { value: E("0.01") })).to.be.revertedWithCustomError(deed, "MintClosed");
    await deed.setMint(true, E("0.01"), 10);
    await expect(deed.connect(a).mint(2, { value: E("0.01") })).to.be.revertedWithCustomError(deed, "WrongPayment");
    const c = await ethers.provider.getBalance(coop.address), t = await ethers.provider.getBalance(team.address);
    await deed.connect(a).mint(10, { value: E("0.1") });
    expect((await ethers.provider.getBalance(coop.address)) - c).to.equal(E("0.06"));
    expect((await ethers.provider.getBalance(team.address)) - t).to.equal(E("0.04"));
    await expect(deed.connect(a).mint(1, { value: E("0.01") })).to.be.revertedWithCustomError(deed, "WalletLimit");
    expect(await deed.rarityOf(1)).to.equal(0);   // hidden until reveal
  });

  it("all 3,333 minted, then revealed: exactly 1557 / 888 / 555 / 222 / 111", async () => {
    await deed.setMint(true, 0, 3333);
    for (let left = 3333 - 10; left > 0; left -= 200) await deed.connect(b).mint(Math.min(200, left));
    await expect(deed.connect(b).mint(1)).to.be.revertedWithCustomError(deed, "SoldOut");
    await deed.commitReveal(1234567);
    await expect(deed.setMint(true, 0, 1)).to.be.revertedWith("closed");
    await deed.reveal(ethers.keccak256("0x1234"));
    const counts = [0, 0, 0, 0, 0, 0];
    for (let id = 1; id <= 3333; id++) { const r = Number(await deed.rarityOf(id)); counts[r]++; if (r === 1 && !common && id <= 10) common = id; if (r === 5 && !mythic && id > 10) mythic = id; }
    expect(counts.slice(1)).to.deep.equal([1557, 888, 555, 222, 111]);
    expect(await deed.fertilityOf(mythic)).to.equal(9n);
  });

  it("staking fills Root Cellars by Fertility; decks pay the cellars; unstaked deeds keep their cellar", async () => {
    expect(common).to.be.gt(0);
    await deed.connect(b).transferFrom(b.address, a.address, mythic);
    await deed.connect(a).setApprovalForAll(staking, true);
    await staking.connect(a).stake([common, mythic]);
    expect(await staking.totalFert()).to.equal(14n);
    await o.sendTransaction({ to: await staking.getAddress(), value: E("1.4") });
    expect(await staking.cellarOf(common)).to.be.closeTo(E("0.5"), 1000n);
    expect(await staking.cellarOf(mythic)).to.be.closeTo(E("0.9"), 1000n);
    await staking.connect(a).buildDeck(common, { value: E("0.01") });
    await expect(staking.connect(a).buildDeck(common, { value: E("0.01") })).to.be.revertedWithCustomError(staking, "DeckExists");
    await staking.connect(a).unstake([common]);
    expect(await deed.ownerOf(common)).to.equal(a.address);
    const kept = await staking.cellarOf(common);
    await o.sendTransaction({ to: await staking.getAddress(), value: E("0.9") });
    expect(await staking.cellarOf(common)).to.equal(kept);   // no growth while unstaked
    await expect(staking.connect(b).unstake([mythic])).to.be.revertedWithCustomError(staking, "NotStaker");
  });

  it("burn: Root Cellar ETH + Windfall (Fertility x 10% of the Silo), minimums enforced, deed destroyed", async () => {
    await mead.transfer(await staking.getAddress(), E("1000"));
    const cellar = await staking.cellarOf(mythic), wind = await staking.windfallOf(mythic);
    expect(wind).to.equal(E("900"));   // 9 x 10% = 90% of the Silo
    await expect(staking.connect(a).burn(mythic, cellar + 1n, 0)).to.be.revertedWithCustomError(staking, "BelowMinimum");
    const m = await mead.balanceOf(a.address);
    await expect(staking.connect(a).burn(mythic, cellar, wind)).to.changeEtherBalance(a, cellar);
    expect((await mead.balanceOf(a.address)) - m).to.equal(E("900"));
    await expect(deed.ownerOf(mythic)).to.be.reverted;
    expect(await staking.totalFert()).to.equal(0n);
  });

  it("while paused: staking is refused, unstaking still works", async () => {
    await staking.connect(a).stake([common]);
    await staking.setPaused(true);
    await expect(staking.connect(a).stake([2])).to.be.revertedWithCustomError(staking, "IsPaused");
    await staking.connect(a).unstake([common]);
    await staking.setPaused(false);
  });

  it("Co-op Rewards claim: pays 90%, 5% to the Silo, 5% stays for the next day; no replay", async () => {
    await mead.transfer(await rewards.getAddress(), E("1000"));
    const total = E("100"), sig = await signer.signMessage(ethers.getBytes(ethers.keccak256(enc.encode(["string", "uint256", "address", "address", "uint256"], ["MidgardHarvest:rewards", 31337, await rewards.getAddress(), b.address, total]))));
    const s0 = await mead.balanceOf(staking), b0 = await mead.balanceOf(b.address);
    await rewards.connect(b).claim(total, sig);
    expect((await mead.balanceOf(b.address)) - b0).to.equal(E("90"));
    expect((await mead.balanceOf(staking)) - s0).to.equal(E("5"));
    expect(await mead.balanceOf(rewards)).to.equal(E("905"));
    await expect(rewards.connect(b).claim(total, sig)).to.be.revertedWithCustomError(rewards, "NothingToClaim");
  });

  it("royalty splitter: 45% cellars, 45% Co-op, 10% team; deeds report a 5% royalty", async () => {
    const [recv, amt] = await deed.royaltyInfo(1, E("1"));
    expect(recv).to.equal(await splitter.getAddress()); expect(amt).to.equal(E("0.05"));
    await o.sendTransaction({ to: await splitter.getAddress(), value: E("1") });
    const c = await ethers.provider.getBalance(coop.address), t = await ethers.provider.getBalance(team.address), s = await ethers.provider.getBalance(staking);
    await splitter.split();
    expect((await ethers.provider.getBalance(coop.address)) - c).to.equal(E("0.45"));
    expect((await ethers.provider.getBalance(team.address)) - t).to.equal(E("0.1"));
    expect((await ethers.provider.getBalance(staking)) - s).to.equal(E("0.45"));
  });

  it("items: one-time export vouchers, import burns", async () => {
    const h = ethers.keccak256(enc.encode(["string", "uint256", "address", "address", "uint256", "uint256", "uint256"], ["MidgardHarvest:export", 31337, await items.getAddress(), a.address, 1, 3, 7]));
    const sig = await signer.signMessage(ethers.getBytes(h));
    await expect(items.connect(a).exportItems(1, 3, 7, sig)).to.emit(items, "Exported");
    expect(await items.balanceOf(a.address, 1)).to.equal(3n);
    await expect(items.connect(a).exportItems(1, 3, 7, sig)).to.be.revertedWithCustomError(items, "Used");
    await expect(items.connect(b).exportItems(1, 3, 7, sig)).to.be.revertedWithCustomError(items, "BadSignature");
    await expect(items.connect(a).importItems(1, 2)).to.emit(items, "Imported").withArgs(a.address, 1, 2);
    expect(await items.balanceOf(a.address, 1)).to.equal(1n);
  });
});
