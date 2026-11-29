// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MeadToken} from "./MeadToken.sol";

/// @title MeadLauncher: mints $MEAD and opens the official pool, once.
/// @notice launch(): creates the ETH/$MEAD pool with MeadHook, puts 80M $MEAD in it single-sided (no ETH needed) and
///         keeps the position forever (this contract has no way to remove it, and the hook blocks removal anyway),
///         sends 10M to the Rune Vault and 10M to the treasury. Nothing is left with the deployer.
contract MeadLauncher is IUnlockCallback {
    using SafeERC20 for IERC20;

    uint256 public constant POOL_SHARE = 80_000_000 ether;
    uint256 public constant RUNE_SHARE = 10_000_000 ether;
    uint256 public constant TREASURY_SHARE = 10_000_000 ether;
    uint24 public constant FEE = 0;            // no LP fee: the hook takes the taxes
    int24 public constant TICK_SPACING = 60;

    IPoolManager public immutable poolManager;
    MeadToken public immutable mead;
    address public immutable deployer;
    bool public launched;
    PoolKey public key;

    event Launched(address hook, int24 tickLower, int24 tickUpper, uint128 liquidity);

    constructor(IPoolManager pm) { poolManager = pm; mead = new MeadToken(address(this)); deployer = msg.sender; }

    /// @param startTick the opening price as a tick (MEAD per ETH); the 80M sit from tickLower up to startTick.
    function launch(IHooks hook, int24 startTick, int24 tickLower, address runeVault, address treasury) external returns (PoolKey memory) {
        require(msg.sender == deployer && !launched, "no");
        require(startTick % TICK_SPACING == 0 && tickLower % TICK_SPACING == 0 && tickLower < startTick, "ticks");
        launched = true;
        key = PoolKey({currency0: Currency.wrap(address(0)), currency1: Currency.wrap(address(mead)), fee: FEE, tickSpacing: TICK_SPACING, hooks: hook});
        poolManager.initialize(key, TickMath.getSqrtPriceAtTick(startTick));
        uint160 a = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 b = TickMath.getSqrtPriceAtTick(startTick);
        uint128 liquidity = uint128(POOL_SHARE * (1 << 96) / (b - a));   // all MEAD (currency1) between a and b
        poolManager.unlock(abi.encode(tickLower, startTick, liquidity));
        IERC20(address(mead)).safeTransfer(runeVault, RUNE_SHARE);
        IERC20(address(mead)).safeTransfer(treasury, TREASURY_SHARE);
        emit Launched(address(hook), tickLower, startTick, liquidity);
        return key;
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(poolManager), "not pool manager");
        (int24 lo, int24 hi, uint128 liq) = abi.decode(data, (int24, int24, uint128));
        (BalanceDelta d, ) = poolManager.modifyLiquidity(key, ModifyLiquidityParams({tickLower: lo, tickUpper: hi, liquidityDelta: int256(uint256(liq)), salt: 0}), "");
        require(d.amount0() == 0, "needs no ETH");
        uint256 owe = uint256(uint128(-d.amount1()));
        poolManager.sync(key.currency1);
        IERC20(address(mead)).safeTransfer(address(poolManager), owe);
        poolManager.settle();
        return "";
    }

    /// @notice MEAD left over from rounding goes to the Rune Vault too (callable once launched).
    function sweepDust(address runeVault) external { require(launched && msg.sender == deployer, "no"); IERC20(address(mead)).safeTransfer(runeVault, mead.balanceOf(address(this))); }
}

/// @notice Deploys a contract with CREATE2 so the hook lands on an address with the right permission bits.
contract Create2Deployer {
    event Deployed(address addr, bytes32 salt);
    function deploy(bytes calldata initCode, bytes32 salt) external returns (address addr) {
        bytes memory code = initCode;
        assembly { addr := create2(0, add(code, 0x20), mload(code), salt) }
        require(addr != address(0), "create2 failed");
        emit Deployed(addr, salt);
    }
}
