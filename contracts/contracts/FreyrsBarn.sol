// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

interface ICoopBuy { function buyFor(address recipient, uint256 minOut) external payable returns (uint256); }

/// @title Freyr's Barn: the Midgard Harvest shop on Robinhood Chain.
/// @notice Players buy seed packs and Gullinbursti with ETH. The game server watches the events, rolls each pack with
///         drand, and later signs how much ETH a wallet has earned at the Dwarf Exchange; the wallet claims it here.
/// @dev Claims use a running total signed by the game server: claim(total, sig) pays total - alreadyClaimed, so a
///      signature can never be replayed for more. Claims keep working while the shop is paused.
contract FreyrsBarn is Ownable2Step, ReentrancyGuard {
    uint8 public constant TIERS = 5;
    uint16 public constant MAX_QTY = 25;

    uint256[TIERS] public packPrice;     // wei, per tier: wood, iron, silver, gold, rune
    uint256 public boarPrice;            // wei
    address public signer;               // game server key that signs Dwarf Exchange totals
    address payable public coop;         // Mead Co-op: receives boar sales and swept pack revenue
    uint256 public reserve = type(uint256).max;   // ETH kept here for player claims; anything above it can be swept to the Co-op.
                                                 // Starts at "everything" so nothing can be swept before the owner sets it.
    bool public paused;                  // stops buying (packs and boars), never claims

    uint256 public nextPackId = 1;
    mapping(address => bool) public hasBoar;
    mapping(address => uint256) public claimed;   // ETH already paid to each wallet

    event PackBought(address indexed buyer, uint8 indexed tier, uint256 firstId, uint16 qty, uint256 paid);
    event BoarBought(address indexed buyer, uint256 paid);
    event Claimed(address indexed wallet, uint256 amount, uint256 total);
    event Swept(uint256 amount);
    event PricesSet(uint256[TIERS] packPrice, uint256 boarPrice);
    event SignerSet(address signer);
    event CoopSet(address coop);
    event ReserveSet(uint256 reserve);
    event Paused(bool paused);

    error BadTier();
    error BadQty();
    error WrongPayment(uint256 expected);
    error ShopPaused();
    error AlreadyHasBoar();
    error BadSignature();
    error NothingToClaim();
    error NotEnoughEth(uint256 available);
    error ZeroAddress();

    constructor(address owner_, address signer_, address payable coop_, uint256[TIERS] memory prices_, uint256 boarPrice_) Ownable(owner_) {
        if (signer_ == address(0) || coop_ == address(0)) revert ZeroAddress();
        signer = signer_; coop = coop_; packPrice = prices_; boarPrice = boarPrice_;
        emit SignerSet(signer_); emit CoopSet(coop_); emit PricesSet(prices_, boarPrice_);
    }

    // ---------------- buying ----------------
    function buyPacks(uint8 tier, uint16 qty) external payable {
        if (paused) revert ShopPaused();
        if (tier >= TIERS) revert BadTier();
        if (qty == 0 || qty > MAX_QTY) revert BadQty();
        uint256 cost = packPrice[tier] * qty;
        if (msg.value != cost) revert WrongPayment(cost);
        uint256 first = nextPackId;
        nextPackId = first + qty;
        emit PackBought(msg.sender, tier, first, qty, msg.value);
    }

    function buyBoar() external payable nonReentrant {
        if (paused) revert ShopPaused();
        if (hasBoar[msg.sender]) revert AlreadyHasBoar();
        if (msg.value != boarPrice) revert WrongPayment(boarPrice);
        hasBoar[msg.sender] = true;
        emit BoarBought(msg.sender, msg.value);
        _send(coop, msg.value);   // boar sales go straight to the Co-op
    }

    // ---------------- Dwarf Exchange payouts ----------------
    /// @notice The message the game server signs for a wallet's running total of Dwarf Exchange earnings.
    function claimHash(address wallet, uint256 total) public view returns (bytes32) {
        return MessageHashUtils.toEthSignedMessageHash(keccak256(abi.encode("MidgardHarvest:dwarf", block.chainid, address(this), wallet, total)));
    }

    function claim(uint256 total, bytes calldata sig) external nonReentrant {
        if (ECDSA.recover(claimHash(msg.sender, total), sig) != signer) revert BadSignature();
        uint256 done = claimed[msg.sender];
        if (total <= done) revert NothingToClaim();
        uint256 amount = total - done;
        if (address(this).balance < amount) revert NotEnoughEth(address(this).balance);
        claimed[msg.sender] = total;
        emit Claimed(msg.sender, amount, total);
        _send(payable(msg.sender), amount);
    }

    // ---------------- Mead Hall payouts ----------------
    mapping(address => uint256) public claimedMead;   // ETH value already paid out as $MEAD to each wallet
    event MeadClaimed(address indexed wallet, uint256 ethValue, uint256 meadOut, uint256 total);

    function meadHash(address wallet, uint256 total) public view returns (bytes32) {
        return MessageHashUtils.toEthSignedMessageHash(keccak256(abi.encode("MidgardHarvest:meadhall", block.chainid, address(this), wallet, total)));
    }

    /// @notice Mead Hall sales: the server signs the running ETH value a wallet sold there; the Barn buys $MEAD with it
    ///         through the Co-op (no pool tax) and the $MEAD goes straight to the wallet. minOut protects against price moves.
    function claimMead(uint256 total, uint256 minOut, bytes calldata sig) external nonReentrant {
        if (ECDSA.recover(meadHash(msg.sender, total), sig) != signer) revert BadSignature();
        uint256 done = claimedMead[msg.sender];
        if (total <= done) revert NothingToClaim();
        uint256 amount = total - done;
        if (address(this).balance < amount) revert NotEnoughEth(address(this).balance);
        claimedMead[msg.sender] = total;
        uint256 out = ICoopBuy(coop).buyFor{value: amount}(msg.sender, minOut);
        emit MeadClaimed(msg.sender, amount, out, total);
    }

    /// @notice Anyone may move ETH above the reserve to the Mead Co-op.
    function sweep() external nonReentrant {
        uint256 bal = address(this).balance;
        if (bal <= reserve) return;
        uint256 amount = bal - reserve;
        emit Swept(amount);
        _send(coop, amount);
    }

    // ---------------- owner (a multisig) ----------------
    function setPrices(uint256[TIERS] calldata prices_, uint256 boarPrice_) external onlyOwner { packPrice = prices_; boarPrice = boarPrice_; emit PricesSet(prices_, boarPrice_); }
    function setSigner(address s) external onlyOwner { if (s == address(0)) revert ZeroAddress(); signer = s; emit SignerSet(s); }
    function setCoop(address payable c) external onlyOwner { if (c == address(0)) revert ZeroAddress(); coop = c; emit CoopSet(c); }
    function setReserve(uint256 r) external onlyOwner { reserve = r; emit ReserveSet(r); }
    function setPaused(bool p) external onlyOwner { paused = p; emit Paused(p); }

    /// @notice Top up the reserve for Dwarf Exchange claims.
    receive() external payable {}

    function prices() external view returns (uint256[TIERS] memory) { return packPrice; }

    function _send(address payable to, uint256 amount) private {
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "ETH transfer failed");
    }
}
