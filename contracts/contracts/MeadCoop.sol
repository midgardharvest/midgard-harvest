// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title MeadCoop: the Mead Co-op.
/// @notice Holds the ETH that sale dues, Gullinbursti sales and pool taxes send it, and buys $MEAD with it:
///         3% of its ETH per day, released continuously. Anyone can trigger a buy (at most hourly) and earns 0.1% of it.
///         70% of the $MEAD bought goes to the Rune Vault (the daily Rune Stone pool), 30% to Co-op rewards
///         (the Rune Vault too until land launches). $MEAD the Co-op receives from taxes is forwarded the same way.
///         Freyr's Barn also uses it to buy $MEAD for Mead Hall sales (buyFor), tax-free.
///         Nobody can withdraw its ETH: it only leaves as $MEAD buys, trigger rewards and Mead Hall purchases.
/// @dev Each buy can move the pool price at most MAX_IMPACT; whatever would go past it stays in the Co-op.
contract MeadCoop is IUnlockCallback, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;

    uint256 public constant DAILY_BPS = 300;      // 3% of the fund per day
    uint256 public constant TRIGGER_BPS = 10;     // 0.1% of each buy to whoever triggers it
    uint256 public constant MIN_INTERVAL = 1 hours;
    uint256 public constant MAX_IMPACT_BPS = 300; // a single buy stops after moving the price 3%

    IPoolManager public immutable poolManager;
    IERC20 public immutable mead;
    address public owner;          // multisig: may only point the payouts at new addresses
    address public runeVault;
    address public rewards;        // zero until land launches
    address public barn;           // Freyr's Barn, allowed to call buyFor
    PoolKey public key;
    bool public keySet;
    uint256 public lastBuy;

    event Bought(uint256 ethIn, uint256 meadOut, address trigger, uint256 reward);
    event BoughtFor(address indexed recipient, uint256 ethIn, uint256 meadOut);
    event Forwarded(uint256 toRunes, uint256 toRewards);

    error NotOwner();
    error TooSoon(uint256 next);
    error NotBarn();
    error Slippage(uint256 out, uint256 minOut);
    error NoPool();

    constructor(IPoolManager pm, IERC20 mead_, address owner_) { poolManager = pm; mead = mead_; owner = owner_; lastBuy = block.timestamp; }

    receive() external payable {}

    // ---------------- daily buys ----------------
    /// @notice ETH the next buy() would spend now.
    function due() public view returns (uint256) {
        uint256 dt = block.timestamp - lastBuy; if (dt > 1 days) dt = 1 days;
        return address(this).balance * DAILY_BPS * dt / (10_000 * 1 days);
    }

    function buy() external nonReentrant returns (uint256 out) {
        if (!keySet) revert NoPool();
        if (block.timestamp < lastBuy + MIN_INTERVAL) revert TooSoon(lastBuy + MIN_INTERVAL);
        uint256 amount = due(); lastBuy = block.timestamp;
        uint256 reward = amount * TRIGGER_BPS / 10_000; amount -= reward;
        uint256 spent; (spent, out) = _swap(amount, true);
        emit Bought(spent, out, msg.sender, reward);
        _forward();
        if (reward > 0) { (bool ok, ) = msg.sender.call{value: reward}(""); require(ok, "reward failed"); }
    }

    /// @notice Sends the Co-op's $MEAD (bought or received from taxes): 70% Rune Vault, 30% rewards.
    function forward() external nonReentrant { _forward(); }
    function _forward() internal {
        uint256 bal = mead.balanceOf(address(this)); if (bal == 0) return;
        uint256 toRewards = rewards == address(0) ? 0 : bal * 30 / 100;
        mead.safeTransfer(runeVault, bal - toRewards);
        if (toRewards > 0) mead.safeTransfer(rewards, toRewards);
        emit Forwarded(bal - toRewards, toRewards);
    }

    // ---------------- Mead Hall: buy $MEAD for a player, tax-free ----------------
    function buyFor(address recipient, uint256 minOut) external payable nonReentrant returns (uint256 out) {
        if (msg.sender != barn) revert NotBarn();
        if (!keySet) revert NoPool();
        uint256 spent; (spent, out) = _swap(msg.value, false);
        if (out < minOut) revert Slippage(out, minOut);
        mead.safeTransfer(recipient, out);
        if (spent < msg.value) { (bool ok, ) = barn.call{value: msg.value - spent}(""); require(ok, "refund failed"); }
        emit BoughtFor(recipient, spent, out);
    }

    // ---------------- swapping through the pool ----------------
    function _swap(uint256 ethIn, bool capImpact) internal returns (uint256 spent, uint256 out) {
        if (ethIn == 0) return (0, 0);
        (uint160 sqrtP, , , ) = poolManager.getSlot0(key.toId());
        // buying MEAD with ETH lowers the MEAD-per-ETH price: limit the move to MAX_IMPACT (sqrt ~ half of it)
        uint160 limit = capImpact ? uint160(uint256(sqrtP) * (10_000 - MAX_IMPACT_BPS / 2) / 10_000) : TickMath.MIN_SQRT_PRICE + 1;
        if (limit <= TickMath.MIN_SQRT_PRICE) limit = TickMath.MIN_SQRT_PRICE + 1;
        bytes memory r = poolManager.unlock(abi.encode(ethIn, limit));
        (spent, out) = abi.decode(r, (uint256, uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(poolManager), "not pool manager");
        (uint256 ethIn, uint160 limit) = abi.decode(data, (uint256, uint160));
        BalanceDelta d = poolManager.swap(key, SwapParams({zeroForOne: true, amountSpecified: -int256(ethIn), sqrtPriceLimitX96: limit}), "");
        uint256 spent = uint256(uint128(-d.amount0()));
        uint256 out = uint256(uint128(d.amount1()));
        poolManager.settle{value: spent}();
        poolManager.take(key.currency1, address(this), out);
        return abi.encode(spent, out);
    }

    // ---------------- owner (multisig) ----------------
    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }
    function setPool(PoolKey calldata k) external onlyOwner { require(!keySet, "pool already set"); key = k; keySet = true; }
    function setPayouts(address runeVault_, address rewards_, address barn_) external onlyOwner { require(runeVault_ != address(0), "zero"); runeVault = runeVault_; rewards = rewards_; barn = barn_; }
    function setOwner(address o) external onlyOwner { require(o != address(0), "zero"); owner = o; }
}
