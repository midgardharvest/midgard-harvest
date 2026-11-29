// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {BaseTestHooks} from "@uniswap/v4-core/src/test/BaseTestHooks.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title MeadHook: the taxes and the liquidity lock of the official ETH/$MEAD pool.
/// @notice
///  - Only the launcher can create a pool with this hook, and only one: the official ETH/$MEAD pool.
///  - Liquidity can be added by anyone and can never be removed (beforeRemoveLiquidity always reverts).
///  - Every swap pays a tax in the swap's unspecified currency: buy 2%, sell 3% (base, hard-capped at 5%).
///    Heavy net selling adds a surge on sells, up to 12% more (15% total), which goes 100% to the Mead Co-op.
///    For 6 hours after launch, buys pay a launch tax easing from 90% to 2% (quadratic); the part above 2% goes to the treasury.
///  - Base taxes split 60% Co-op, 30% land (the Co-op until land launches), 10% team. Anyone can call distribute().
///  - Swaps sent by an exempt address (the Mead Co-op's own buys) pay no tax.
/// @dev The deploy address must carry the flags for beforeInitialize, beforeRemoveLiquidity, afterSwap and
///      afterSwapReturnsDelta (mined with CREATE2).
contract MeadHook is BaseTestHooks {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint256 public constant BUY_BPS = 200;
    uint256 public constant SELL_BPS = 300;
    uint256 public constant MAX_SURGE_BPS = 1_200;
    uint256 public constant LAUNCH_WINDOW = 6 hours;
    uint256 public constant LAUNCH_START_BPS = 9_000;
    uint256 public constant SURGE_DECAY = 6 hours;   // net-sell pressure falls to zero over 6 hours without new sells

    IPoolManager public immutable poolManager;
    address public immutable mead;
    address public immutable launcher;

    address public owner;            // a multisig: can only point the payouts at new addresses and set the surge threshold
    address public coop;
    address public land;             // zero until land launches: its share then goes to the Co-op
    address public team;
    address public treasury;
    mapping(address => bool) public exempt;

    bool public initialized;
    uint256 public launchTime;
    uint256 public surgeThreshold = 2 ether;   // net ETH sold before the surge starts
    uint256 public pressure;                   // net ETH sold, decaying
    uint256 public pressureAt;

    // owed amounts per currency (0 = ETH, 1 = MEAD)
    uint256[2] public owedCoop;
    uint256[2] public owedLand;
    uint256[2] public owedTeam;
    uint256[2] public owedTreasury;

    event Taxed(bool buy, uint256 base, uint256 surge, uint256 launch, bool inEth);
    event Distributed(uint256[2] coop, uint256[2] team, uint256[2] treasury);
    event PayoutsSet(address coop, address land, address team, address treasury);

    error NotPoolManager();
    error NotOwner();
    error OnlyLauncherPool();
    error LiquidityIsLocked();
    error BadThreshold();

    modifier onlyPoolManager() { if (msg.sender != address(poolManager)) revert NotPoolManager(); _; }
    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }

    constructor(IPoolManager pm, address mead_, address launcher_, address owner_, address coop_, address team_, address treasury_) {
        poolManager = pm; mead = mead_; launcher = launcher_; owner = owner_;
        coop = coop_; team = team_; treasury = treasury_; exempt[coop_] = true;
    }

    // ---------------- hook callbacks ----------------
    function beforeInitialize(address sender, PoolKey calldata key, uint160) external override onlyPoolManager returns (bytes4) {
        if (initialized || sender != launcher || !key.currency0.isAddressZero() || Currency.unwrap(key.currency1) != mead) revert OnlyLauncherPool();
        initialized = true; launchTime = block.timestamp; pressureAt = block.timestamp;
        return IHooks.beforeInitialize.selector;
    }

    function beforeRemoveLiquidity(address, PoolKey calldata, ModifyLiquidityParams calldata, bytes calldata) external view override onlyPoolManager returns (bytes4) {
        revert LiquidityIsLocked();
    }

    function afterSwap(address sender, PoolKey calldata key, SwapParams calldata params, BalanceDelta delta, bytes calldata)
        external override onlyPoolManager returns (bytes4, int128)
    {
        bool buy = params.zeroForOne;   // ETH (currency0) in, MEAD out
        int128 eth = delta.amount0();
        if (exempt[sender]) return (IHooks.afterSwap.selector, 0);   // Co-op buys: no tax, and they do not ease the surge
        _updatePressure(buy, eth);

        bool specifiedIs0 = (params.amountSpecified < 0 == params.zeroForOne);
        (Currency cur, int128 amt) = specifiedIs0 ? (key.currency1, delta.amount1()) : (key.currency0, delta.amount0());
        uint256 base = _abs(amt);
        uint256 baseBps = buy ? BUY_BPS : SELL_BPS;
        uint256 extraBps = buy ? _launchExtraBps() : surgeBps();
        uint256 baseFee = base * baseBps / BPS;
        uint256 extraFee = base * extraBps / BPS;
        uint256 total = baseFee + extraFee;
        if (total == 0) return (IHooks.afterSwap.selector, 0);

        uint256 i = cur.isAddressZero() ? 0 : 1;
        owedCoop[i] += baseFee * 60 / 100;
        owedLand[i] += baseFee * 30 / 100;
        owedTeam[i] += baseFee - baseFee * 60 / 100 - baseFee * 30 / 100;
        if (buy) owedTreasury[i] += extraFee; else owedCoop[i] += extraFee;
        emit Taxed(buy, baseFee, buy ? 0 : extraFee, buy ? extraFee : 0, i == 0);

        poolManager.take(cur, address(this), total);
        return (IHooks.afterSwap.selector, int128(int256(total)));
    }

    // ---------------- taxes ----------------
    /// @notice Extra buy tax during the first 6 hours: 2% + 88% x (time left / 6h)^2, i.e. 90% at launch, ~63% at 1h, ~24% at 3h, 2% at 6h.
    function launchTaxBps() public view returns (uint256) { return BUY_BPS + _launchExtraBps(); }
    function _launchExtraBps() internal view returns (uint256) {
        if (launchTime == 0 || block.timestamp >= launchTime + LAUNCH_WINDOW) return 0;
        uint256 left = launchTime + LAUNCH_WINDOW - block.timestamp;
        return (LAUNCH_START_BPS - BUY_BPS) * left * left / (LAUNCH_WINDOW * LAUNCH_WINDOW);
    }
    /// @notice Extra sell tax right now: 0 until net selling passes the threshold, rising to 12% at twice the threshold.
    function surgeBps() public view returns (uint256) {
        uint256 p = _decayed();
        if (p <= surgeThreshold) return 0;
        uint256 s = (p - surgeThreshold) * MAX_SURGE_BPS / surgeThreshold;
        return s > MAX_SURGE_BPS ? MAX_SURGE_BPS : s;
    }
    function _decayed() internal view returns (uint256) {
        uint256 dt = block.timestamp - pressureAt;
        return dt >= SURGE_DECAY ? 0 : pressure * (SURGE_DECAY - dt) / SURGE_DECAY;
    }
    function _updatePressure(bool buy, int128 eth) internal {
        uint256 p = _decayed();
        uint256 v = _abs(eth);
        p = buy ? (p > v ? p - v : 0) : p + v;
        pressure = p; pressureAt = block.timestamp;
    }

    // ---------------- payouts ----------------
    /// @notice Sends everything owed. Anyone can call it.
    function distribute() external {
        uint256[2] memory c; uint256[2] memory t; uint256[2] memory tr;
        for (uint256 i; i < 2; i++) {
            c[i] = owedCoop[i] + (land == address(0) ? owedLand[i] : 0);
            uint256 l = land == address(0) ? 0 : owedLand[i];
            t[i] = owedTeam[i]; tr[i] = owedTreasury[i];
            owedCoop[i] = 0; owedLand[i] = 0; owedTeam[i] = 0; owedTreasury[i] = 0;
            _pay(i, coop, c[i]); _pay(i, land, l); _pay(i, team, t[i]); _pay(i, treasury, tr[i]);
        }
        emit Distributed(c, t, tr);
    }
    function _pay(uint256 i, address to, uint256 amount) internal {
        if (amount == 0 || to == address(0)) return;
        if (i == 0) { (bool ok, ) = to.call{value: amount}(""); require(ok, "ETH send failed"); }
        else IERC20(mead).safeTransfer(to, amount);
    }

    // ---------------- owner (multisig) ----------------
    function setPayouts(address coop_, address land_, address team_, address treasury_) external onlyOwner {
        require(coop_ != address(0) && team_ != address(0) && treasury_ != address(0), "zero");
        exempt[coop] = false; coop = coop_; exempt[coop_] = true; land = land_; team = team_; treasury = treasury_;
        emit PayoutsSet(coop_, land_, team_, treasury_);
    }
    function setSurgeThreshold(uint256 t) external onlyOwner { if (t < 0.1 ether || t > 1000 ether) revert BadThreshold(); surgeThreshold = t; }
    function setOwner(address o) external onlyOwner { require(o != address(0), "zero"); owner = o; }

    receive() external payable {}

    function _abs(int128 x) internal pure returns (uint256) { return uint256(uint128(x < 0 ? -x : x)); }
}
