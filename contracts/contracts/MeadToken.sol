// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title $MEAD
/// @notice 100,000,000 tokens, minted once to the launcher. No owner, no mint, no pause, no tax in the token itself:
///         taxes are taken by the official pool's hook (MeadHook), so plain transfers stay free.
contract MeadToken is ERC20 {
    uint256 public constant SUPPLY = 100_000_000 ether;

    constructor(address to) ERC20("Mead", "MEAD") {
        _mint(to, SUPPLY);
    }
}
