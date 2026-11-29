// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/// @title MidgardItems: game items as ERC-1155 so they can be traded (id 1 = Fertilizer).
/// @notice Export: the game server signs a one-time voucher (wallet, id, amount, nonce) after taking the items out of
///         the player's Bag; the player mints them here. Import: the player burns items here and the game credits the Bag.
///         Royalty 5% to the RoyaltySplitter.
contract MidgardItems is ERC1155, ERC2981 {
    address public owner;
    address public signer;
    mapping(bytes32 => bool) public used;

    event Exported(address indexed wallet, uint256 indexed id, uint256 amount, uint256 nonce);
    event Imported(address indexed wallet, uint256 indexed id, uint256 amount);
    error BadSignature();
    error Used();

    constructor(string memory uri_, address owner_, address signer_, address royalty) ERC1155(uri_) { owner = owner_; signer = signer_; _setDefaultRoyalty(royalty, 500); }

    function voucherHash(address wallet, uint256 id, uint256 amount, uint256 nonce) public view returns (bytes32) {
        return MessageHashUtils.toEthSignedMessageHash(keccak256(abi.encode("MidgardHarvest:export", block.chainid, address(this), wallet, id, amount, nonce)));
    }
    function exportItems(uint256 id, uint256 amount, uint256 nonce, bytes calldata sig) external {
        bytes32 h = voucherHash(msg.sender, id, amount, nonce);
        if (used[h]) revert Used();
        if (ECDSA.recover(h, sig) != signer) revert BadSignature();
        used[h] = true; _mint(msg.sender, id, amount, "");
        emit Exported(msg.sender, id, amount, nonce);
    }
    function importItems(uint256 id, uint256 amount) external { _burn(msg.sender, id, amount); emit Imported(msg.sender, id, amount); }

    function setRoyalty(address r) external { require(msg.sender == owner); _setDefaultRoyalty(r, 500); }
    function setSigner(address s) external { require(msg.sender == owner && s != address(0)); signer = s; }
    function setURI(string calldata u) external { require(msg.sender == owner); _setURI(u); }
    function setOwner(address o) external { require(msg.sender == owner && o != address(0)); owner = o; }
    function supportsInterface(bytes4 i) public view override(ERC1155, ERC2981) returns (bool) { return super.supportsInterface(i); }
}
