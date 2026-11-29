// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title Hearthlands Deeds: 3,333 plots of land in Midgard.
/// @notice Rarity is hidden until the mint closes, then revealed for every deed at once with an offset from a drand
///         beacon whose round was committed before it existed (so nobody, the team included, could pick the outcome).
///         Rarity sets Fertility: Common 5 (1,557) · Rare 6 (888) · Epic 7 (555) · Legendary 8 (222) · Mythic 9 (111).
///         Mint money: 60% to the Mead Co-op, 40% to the team, sent as it comes in. Royalty 5% to the RoyaltySplitter.
contract HearthlandsDeed is ERC721, ERC2981 {
    uint256 public constant MAX = 3333;
    uint16[5] public COUNTS = [1557, 888, 555, 222, 111];

    address public owner;
    address payable public coop;
    address payable public team;
    address public staking;           // may burn deeds it holds (the Burn Deeds flow)
    uint256 public price;
    uint256 public maxPerWallet = 10;
    bool public mintOpen;
    uint256 public minted;
    mapping(address => uint256) public mintedBy;

    uint64 public revealRound;        // drand quicknet round committed after the mint closed
    uint256 public offset;            // derived from that round's randomness
    bool public revealed;
    string public baseURI;

    event Minted(address indexed to, uint256 first, uint256 qty);
    event RevealCommitted(uint64 round);
    event Revealed(uint64 round, bytes32 randomness, uint256 offset);

    error NotOwner();
    error MintClosed();
    error SoldOut();
    error WalletLimit();
    error WrongPayment(uint256 expected);
    error NotRevealable();

    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }

    constructor(address owner_, address payable coop_, address payable team_, address royalty, uint256 price_) ERC721("Hearthlands Deed", "HEARTH") {
        owner = owner_; coop = coop_; team = team_; price = price_;
        _setDefaultRoyalty(royalty, 500);
    }

    function mint(uint256 qty) external payable {
        if (!mintOpen) revert MintClosed();
        if (minted + qty > MAX) revert SoldOut();
        if (mintedBy[msg.sender] + qty > maxPerWallet) revert WalletLimit();
        if (msg.value != price * qty) revert WrongPayment(price * qty);
        uint256 first = minted + 1; minted += qty; mintedBy[msg.sender] += qty;
        for (uint256 i; i < qty; i++) _safeMint(msg.sender, first + i);
        emit Minted(msg.sender, first, qty);
        uint256 toCoop = msg.value * 60 / 100;
        (bool a, ) = coop.call{value: toCoop}(""); (bool b, ) = team.call{value: msg.value - toCoop}("");
        require(a && b, "payout failed");
    }

    // ---------------- reveal ----------------
    /// @notice Closes the mint and commits a drand round that must be at least 10 rounds in the future.
    function commitReveal(uint64 round) external onlyOwner {
        require(!revealed && revealRound == 0 && minted > 0, "no");
        mintOpen = false; revealRound = round; emit RevealCommitted(round);
    }
    /// @notice Sets the offset from the committed round's randomness. Anyone can check it against drand.
    function reveal(bytes32 randomness) external onlyOwner {
        if (revealed || revealRound == 0) revert NotRevealable();
        revealed = true; offset = uint256(keccak256(abi.encode(randomness, revealRound))) % MAX;
        emit Revealed(revealRound, randomness, offset);
    }
    /// @notice 0 = unrevealed, 1 Common, 2 Rare, 3 Epic, 4 Legendary, 5 Mythic.
    function rarityOf(uint256 id) public view returns (uint8) {
        if (!revealed || id == 0 || id > MAX) return 0;
        uint256 idx = (id - 1 + offset) % MAX;
        uint256 acc;
        for (uint8 r; r < 5; r++) { acc += COUNTS[r]; if (idx < acc) return r + 1; }
        return 5;
    }
    function fertilityOf(uint256 id) public view returns (uint256) { uint8 r = rarityOf(id); return r == 0 ? 0 : 4 + r; }

    function burn(uint256 id) external { require(msg.sender == staking && ownerOf(id) == staking, "only staking"); _burn(id); }

    // ---------------- owner (multisig) ----------------
    function setMint(bool open, uint256 price_, uint256 maxPerWallet_) external onlyOwner { require(!revealed && revealRound == 0, "closed"); mintOpen = open; price = price_; maxPerWallet = maxPerWallet_; }
    function setRoyalty(address r) external onlyOwner { _setDefaultRoyalty(r, 500); }
    function setStaking(address s) external onlyOwner { require(staking == address(0), "set"); staking = s; }
    function setBaseURI(string calldata u) external onlyOwner { baseURI = u; }
    function setOwner(address o) external onlyOwner { require(o != address(0)); owner = o; }

    function tokenURI(uint256 id) public view override returns (string memory) { _requireOwned(id); return string.concat(baseURI, Strings.toString(id)); }
    function supportsInterface(bytes4 i) public view override(ERC721, ERC2981) returns (bool) { return super.supportsInterface(i); }
}

interface IDeed {
    function ownerOf(uint256) external view returns (address);
    function fertilityOf(uint256) external view returns (uint256);
    function safeTransferFrom(address, address, uint256) external;
    function transferFrom(address, address, uint256) external;
    function burn(uint256) external;
}

/// @title DeedStaking: stake deeds, build Fert Decks, fill Root Cellars, keep the Silo, burn for a Windfall.
/// @notice
///  - Staking is free. Unstake any time, even while paused. A staked deed cannot be sold until it is unstaked.
///  - Root Cellar: every ETH this contract receives (land share of pool taxes, Fert Deck fees, royalty share) is split
///    across staked deeds by Fertility. A deed keeps what its cellar holds when unstaked; it grows again when restaked.
///  - Silo: the $MEAD this contract holds (5% of every Co-op Rewards claim, and land's $MEAD share of pool taxes).
///  - Burn (staked deeds only): pays the deed's Root Cellar in ETH plus a Windfall of Fertility × 10% of the Silo,
///    and destroys the deed. Each burn fails rather than pay less than the minimum the player accepted.
contract DeedStaking is IERC721Receiver, ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 constant ACC = 1e18;

    IDeed public immutable deed;
    IERC20 public immutable mead;
    address public owner;
    bool public paused;               // stops staking, decks and burns; never unstaking
    uint256 public deckPrice = 0.01 ether;

    mapping(uint256 => address) public stakerOf;
    mapping(uint256 => bool) public hasDeck;
    mapping(uint256 => uint256) public debt;      // acc snapshot per deed (×fertility)
    mapping(uint256 => uint256) public stored;    // cellar ETH kept while unstaked
    uint256 public accPerFert;                    // ETH per Fertility point, scaled by ACC
    uint256 public totalFert;                     // Fertility of staked deeds
    uint256 public undistributed;                 // ETH that arrived while nothing was staked

    event Staked(address indexed who, uint256 indexed id, uint256 fertility);
    event Unstaked(address indexed who, uint256 indexed id);
    event DeckBuilt(address indexed who, uint256 indexed id, uint256 paid);
    event Burned(address indexed who, uint256 indexed id, uint256 cellarEth, uint256 windfall);
    event CellarFilled(uint256 amount);

    error NotStaker();
    error IsPaused();
    error Unrevealed();
    error WrongPayment(uint256 expected);
    error DeckExists();
    error BelowMinimum(uint256 eth, uint256 mead);

    constructor(IDeed deed_, IERC20 mead_, address owner_) { deed = deed_; mead = mead_; owner = owner_; }

    receive() external payable { _fill(msg.value); }
    function _fill(uint256 v) internal {
        if (v == 0) return;
        if (totalFert == 0) { undistributed += v; return; }
        v += undistributed; undistributed = 0;
        accPerFert += v * ACC / totalFert; emit CellarFilled(v);
    }

    function cellarOf(uint256 id) public view returns (uint256) {
        if (stakerOf[id] == address(0)) return stored[id];
        return stored[id] + deed.fertilityOf(id) * (accPerFert - debt[id]) / ACC;
    }
    function windfallOf(uint256 id) public view returns (uint256) { return mead.balanceOf(address(this)) * deed.fertilityOf(id) * 10 / 100; }

    function stake(uint256[] calldata ids) external nonReentrant {
        if (paused) revert IsPaused();
        for (uint256 i; i < ids.length; i++) {
            uint256 id = ids[i];
            uint256 f = deed.fertilityOf(id); if (f == 0) revert Unrevealed();
            deed.transferFrom(msg.sender, address(this), id);
            stakerOf[id] = msg.sender; debt[id] = accPerFert; totalFert += f;
            emit Staked(msg.sender, id, f);
        }
        if (undistributed > 0 && totalFert > 0) {   // the first stake picks up ETH that arrived while nothing was staked
            uint256 u = undistributed; undistributed = 0; accPerFert += u * ACC / totalFert; emit CellarFilled(u); }
    }

    function unstake(uint256[] calldata ids) external nonReentrant {
        for (uint256 i; i < ids.length; i++) {
            uint256 id = ids[i]; if (stakerOf[id] != msg.sender) revert NotStaker();
            stored[id] = cellarOf(id); totalFert -= deed.fertilityOf(id);
            delete stakerOf[id]; delete hasDeck[id];
            deed.safeTransferFrom(address(this), msg.sender, id);
            emit Unstaked(msg.sender, id);
        }
    }

    function buildDeck(uint256 id) external payable nonReentrant {
        if (paused) revert IsPaused();
        if (stakerOf[id] != msg.sender) revert NotStaker();
        if (hasDeck[id]) revert DeckExists();
        if (msg.value != deckPrice) revert WrongPayment(deckPrice);
        hasDeck[id] = true; emit DeckBuilt(msg.sender, id, msg.value);
        _fill(msg.value);
    }

    function burn(uint256 id, uint256 minEth, uint256 minMead) external nonReentrant {
        if (paused) revert IsPaused();
        if (stakerOf[id] != msg.sender) revert NotStaker();
        uint256 eth = cellarOf(id);
        uint256 wind = windfallOf(id);
        if (eth < minEth || wind < minMead) revert BelowMinimum(eth, wind);
        totalFert -= deed.fertilityOf(id);
        delete stakerOf[id]; delete hasDeck[id]; delete stored[id];
        deed.burn(id);
        emit Burned(msg.sender, id, eth, wind);
        if (wind > 0) mead.safeTransfer(msg.sender, wind);
        if (eth > 0) { (bool ok, ) = msg.sender.call{value: eth}(""); require(ok, "eth failed"); }
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return IERC721Receiver.onERC721Received.selector; }

    function setPaused(bool p) external { require(msg.sender == owner); paused = p; }
    function setDeckPrice(uint256 p) external { require(msg.sender == owner && p <= 0.1 ether); deckPrice = p; }
    function setOwner(address o) external { require(msg.sender == owner && o != address(0)); owner = o; }
}

/// @title DeedRewards: Co-op Rewards for tended deeds, paid in $MEAD.
/// @notice Holds the 30% share of every Co-op buy. The game server settles each day by Fertility among the deeds tended
///         that day and signs a running gross total per wallet. A claim pays 90%: 5% stays here for the next day's
///         rewards, 5% goes to the Silo (DeedStaking). Settled rewards never expire.
contract DeedRewards is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public immutable mead;
    address public immutable silo;
    address public owner;
    address public signer;
    mapping(address => uint256) public claimed;   // gross amounts already claimed

    event Claimed(address indexed wallet, uint256 gross, uint256 paid, uint256 toSilo, uint256 total);
    error BadSignature();
    error NothingToClaim();

    constructor(IERC20 mead_, address silo_, address owner_, address signer_) { mead = mead_; silo = silo_; owner = owner_; signer = signer_; }

    function claimHash(address wallet, uint256 total) public view returns (bytes32) {
        return MessageHashUtils.toEthSignedMessageHash(keccak256(abi.encode("MidgardHarvest:rewards", block.chainid, address(this), wallet, total)));
    }
    function claim(uint256 total, bytes calldata sig) external nonReentrant {
        if (ECDSA.recover(claimHash(msg.sender, total), sig) != signer) revert BadSignature();
        uint256 done = claimed[msg.sender]; if (total <= done) revert NothingToClaim();
        claimed[msg.sender] = total;
        uint256 gross = total - done;
        uint256 toSilo = gross * 5 / 100;
        uint256 paid = gross - gross / 10;
        emit Claimed(msg.sender, gross, paid, toSilo, total);
        mead.safeTransfer(silo, toSilo);
        mead.safeTransfer(msg.sender, paid);
    }
    function setSigner(address s) external { require(msg.sender == owner && s != address(0)); signer = s; }
    function setOwner(address o) external { require(msg.sender == owner && o != address(0)); owner = o; }
}

/// @title RoyaltySplitter: the 5% royalty on deeds and items.
/// @notice 45% to the Root Cellars (DeedStaking), 45% to the Mead Co-op, 10% to the team (i.e. 2.25% / 2.25% / 0.5% of a sale).
contract RoyaltySplitter is ReentrancyGuard {
    address payable public immutable cellars;
    address payable public immutable coop;
    address payable public immutable team;
    constructor(address payable cellars_, address payable coop_, address payable team_) { cellars = cellars_; coop = coop_; team = team_; }
    receive() external payable {}
    function split() external nonReentrant {
        uint256 b = address(this).balance; if (b == 0) return;
        uint256 a = b * 45 / 100;
        uint256 c = b * 45 / 100;
        (bool x, ) = cellars.call{value: a}(""); (bool y, ) = coop.call{value: c}(""); (bool z, ) = team.call{value: b - a - c}("");
        require(x && y && z, "split failed");
    }
}
