// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract RewardManager is Ownable {
    IERC20 public rewardToken;

    uint256 public roundInterval = 10 minutes;
    uint256 public lastRoundTimestamp;

    struct RoundInfo {
        uint256 roundId;
        uint256 timestamp;
        address[10] topHolders;
        uint256 totalReward;
    }

    mapping(uint256 => RoundInfo) public rounds;
    uint256 public currentRound;

    mapping(address => bool) public distributors;

    event DistributorUpdated(address indexed distributor, bool enabled);
    event RewardDistributed(
        uint256 indexed roundId,
        address[10] topHolders,
        uint256 totalReward
    );

    constructor(address _rewardToken) {
        rewardToken = IERC20(_rewardToken);
        lastRoundTimestamp = block.timestamp;
    }

    modifier onlyDistributor() {
        require(distributors[msg.sender], "not distributor");
        _;
    }

    function setDistributor(address _addr, bool _enabled) external onlyOwner {
        distributors[_addr] = _enabled;
        emit DistributorUpdated(_addr, _enabled);
    }

    function distributeRewards(
        address[10] calldata topHolders,
        uint256 totalReward
    ) external onlyDistributor {
        require(
            block.timestamp >= lastRoundTimestamp + roundInterval,
            "round interval not reached"
        );
        require(
            rewardToken.balanceOf(address(this)) >= totalReward,
            "not enough reward balance"
        );

        currentRound += 1;
        lastRoundTimestamp = block.timestamp;

        uint256 perAddress = totalReward / 10;

        for (uint256 i = 0; i < 10; i++) {
            if (topHolders[i] != address(0)) {
                rewardToken.transfer(topHolders[i], perAddress);
            }
        }

        RoundInfo storage info = rounds[currentRound];
        info.roundId = currentRound;
        info.timestamp = block.timestamp;
        info.topHolders = topHolders;
        info.totalReward = totalReward;

        emit RewardDistributed(currentRound, topHolders, totalReward);
    }

    function fund(uint256 amount) external {
        require(amount > 0, "invalid amount");
        rewardToken.transferFrom(msg.sender, address(this), amount);
    }
}
