import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with:", deployer.address);

  const Token = await ethers.getContractFactory("BNBTopToken");
  const token = await Token.deploy();
  await token.deployed();
  console.log("BNBTopToken deployed at:", token.address);

  const RewardManager = await ethers.getContractFactory("RewardManager");
  const rewardManager = await RewardManager.deploy(token.address);
  await rewardManager.deployed();
  console.log("RewardManager deployed at:", rewardManager.address);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
