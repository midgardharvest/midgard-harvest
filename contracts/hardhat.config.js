require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
module.exports = {
  solidity: { version: "0.8.26", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", viaIR: true } },
  networks: {
    hardhat: { allowUnlimitedContractSize: true, hardfork: "cancun" },
    robinhood: { url: process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com", chainId: 4663 },
  },
};
