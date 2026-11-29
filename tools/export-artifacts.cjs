// Copies the ABI and bytecode the /deploy page needs from the Hardhat build into web/build.json.
const fs = require("fs"), path = require("path");
const A = path.join(__dirname, "../contracts/artifacts/contracts");
const pick = (file, name) => { const j = JSON.parse(fs.readFileSync(path.join(A, file, name + ".json"), "utf8")); return { abi: j.abi, bytecode: j.bytecode }; };
const out = {
  Create2Deployer: pick("MeadLauncher.sol", "Create2Deployer"), MeadLauncher: pick("MeadLauncher.sol", "MeadLauncher"),
  MeadCoop: pick("MeadCoop.sol", "MeadCoop"), MeadHook: pick("MeadHook.sol", "MeadHook"), RuneVault: pick("RuneVault.sol", "RuneVault"),
  FreyrsBarn: pick("FreyrsBarn.sol", "FreyrsBarn"), HearthlandsDeed: pick("Hearthlands.sol", "HearthlandsDeed"), DeedStaking: pick("Hearthlands.sol", "DeedStaking"),
  DeedRewards: pick("Hearthlands.sol", "DeedRewards"), RoyaltySplitter: pick("Hearthlands.sol", "RoyaltySplitter"), MidgardItems: pick("MidgardItems.sol", "MidgardItems"), MeadToken: { abi: pick("MeadToken.sol", "MeadToken").abi },
};
fs.writeFileSync(path.join(__dirname, "../web/build.json"), JSON.stringify(out));
console.log("web/build.json", Object.entries(out).map(([k, v]) => `${k} ${v.bytecode ? (v.bytecode.length - 2) / 2 + "B" : "abi"}`).join(" · "));
