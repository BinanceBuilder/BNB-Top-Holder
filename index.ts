import { ethers } from "ethers";
import * as dotenv from "dotenv";
dotenv.config();

const RPC_URL = process.env.RPC_URL as string;
const PRIVATE_KEY = process.env.PRIVATE_KEY as string;
const TOKEN_ADDRESS = process.env.TOKEN_ADDRESS as string;
const REWARD_MANAGER_ADDRESS = process.env.REWARD_MANAGER_ADDRESS as string;
const ROUND_REWARD_AMOUNT = ethers.BigNumber.from(
  process.env.ROUND_REWARD_AMOUNT || "0"
);

const provider = new ethers.providers.JsonRpcProvider(RPC_URL);
const wallet = new ethers.Wallet(PRIVATE_KEY, provider);

const erc20Abi = [
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "function balanceOf(address account) view returns (uint256)"
];

const rewardManagerAbi = [
  "function distributeRewards(address[10] calldata topHolders, uint256 totalReward) external",
  "function lastRoundTimestamp() view returns (uint256)",
  "function roundInterval() view returns (uint256)"
];

const tokenContract = new ethers.Contract(TOKEN_ADDRESS, erc20Abi, provider);
const rewardManager = new ethers.Contract(
  REWARD_MANAGER_ADDRESS,
  rewardManagerAbi,
  wallet
);

const balances: Map<string, ethers.BigNumber> = new Map();

async function bootstrapBalances(fromBlock: number, toBlock: number) {
  const step = Number(process.env.SCAN_BATCH_SIZE || 2000);
  for (let start = fromBlock; start <= toBlock; start += step) {
    const end = Math.min(start + step - 1, toBlock);
    const events = await tokenContract.queryFilter(
      tokenContract.filters.Transfer(),
      start,
      end
    );
    for (const ev of events) {
      const from = ev.args?.from as string;
      const to = ev.args?.to as string;
      const value = ev.args?.value as ethers.BigNumber;

      if (from !== ethers.constants.AddressZero) {
        const prev = balances.get(from) || ethers.constants.Zero;
        balances.set(from, prev.sub(value));
      }

      if (to !== ethers.constants.AddressZero) {
        const prev = balances.get(to) || ethers.constants.Zero;
        balances.set(to, prev.add(value));
      }
    }
  }
}

function getTop10Holders(): string[] {
  const entries = Array.from(balances.entries()).filter(
    ([, balance]) => balance.gt(0)
  );

  entries.sort((a, b) => {
    if (a[1].eq(b[1])) return 0;
    return a[1].gt(b[1]) ? -1 : 1;
  });

  return entries.slice(0, 10).map(([addr]) => addr);
}

async function canStartNewRound(): Promise<boolean> {
  const last = await rewardManager.lastRoundTimestamp();
  const interval = await rewardManager.roundInterval();
  const now = Math.floor(Date.now() / 1000);
  return now >= last.toNumber() + interval.toNumber();
}

async function startDistributor() {
  const currentBlock = await provider.getBlockNumber();
  const startBlock = currentBlock - 100000;
  console.log(`Bootstrap balances from block ${startBlock} to ${currentBlock}`);
  await bootstrapBalances(startBlock, currentBlock);

  tokenContract.on(
    "Transfer",
    (from: string, to: string) => {
      if (from !== ethers.constants.AddressZero) {
        const prev = balances.get(from) || ethers.constants.Zero;
        balances.set(from, prev.sub(1)); // 简化示例, 实际应使用真实 value
      }
      if (to !== ethers.constants.AddressZero) {
        const prev = balances.get(to) || ethers.constants.Zero;
        balances.set(to, prev.add(1));
      }
    }
  );

  setInterval(async () => {
    try {
      const ok = await canStartNewRound();
      if (!ok) return;

      const top10 = getTop10Holders();
      if (top10.length === 0) {
        console.log("no holders for this round");
        return;
      }

      const fixedTop10: string[] = new Array(10).fill(
        ethers.constants.AddressZero
      );
      for (let i = 0; i < top10.length && i < 10; i++) {
        fixedTop10[i] = top10[i];
      }

      console.log("start new round, top10:", fixedTop10);

      const tx = await rewardManager.distributeRewards(
        fixedTop10,
        ROUND_REWARD_AMOUNT
      );
      console.log("distribute tx sent:", tx.hash);
      await tx.wait();
      console.log("distribute tx confirmed");
    } catch (err) {
      console.error("distribute error", err);
    }
  }, 60 * 1000);
}

startDistributor().catch(console.error);
