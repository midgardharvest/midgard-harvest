const { ethers } = require("hardhat");
(async () => { const [o] = await ethers.getSigners(); const pm = await (await ethers.getContractFactory("PoolManager")).deploy(o.address); console.log(await pm.getAddress()); })();
