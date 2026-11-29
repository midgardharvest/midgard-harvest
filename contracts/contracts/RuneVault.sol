// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title RuneVault: pays the $MEAD players earn from Rune Stones.
/// @notice Holds the 10M $MEAD launch seed and the Co-op's share of each daily buy. The game server settles each day
///         and signs a running total per wallet; the wallet claims total - alreadyClaimed. A signature can never pay twice.
contract RuneVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable mead;
    address public owner;    // multisig: may rotate the signer
    address public signer;   // game server key
    mapping(address => uint256) public claimed;

    event Claimed(address indexed wallet, uint256 amount, uint256 total);
    event SignerSet(address signer);
    error BadSignature();
    error NothingToClaim();

    constructor(IERC20 mead_, address owner_, address signer_) { mead = mead_; owner = owner_; signer = signer_; emit SignerSet(signer_); }

    function claimHash(address wallet, uint256 total) public view returns (bytes32) {
        return MessageHashUtils.toEthSignedMessageHash(keccak256(abi.encode("MidgardHarvest:runes", block.chainid, address(this), wallet, total)));
    }

    function claim(uint256 total, bytes calldata sig) external nonReentrant {
        if (ECDSA.recover(claimHash(msg.sender, total), sig) != signer) revert BadSignature();
        uint256 done = claimed[msg.sender]; if (total <= done) revert NothingToClaim();
        claimed[msg.sender] = total;
        emit Claimed(msg.sender, total - done, total);
        mead.safeTransfer(msg.sender, total - done);
    }

    function setSigner(address s) external { require(msg.sender == owner && s != address(0), "no"); signer = s; emit SignerSet(s); }
    function setOwner(address o) external { require(msg.sender == owner && o != address(0), "no"); owner = o; }
}
