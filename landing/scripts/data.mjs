// Builds the landing page's numbers from the committed census, so every figure on the
// page traces to docs/census/latest.json. Runs before `next dev` and `next build`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const census = JSON.parse(readFileSync(path.join(here, "..", "..", "docs", "census", "latest.json"), "utf8"));
const readd = JSON.parse(readFileSync(path.join(here, "..", "..", "docs", "census", "readd-check.json"), "utf8")).summary;
const registry = JSON.parse(readFileSync(path.join(here, "..", "..", "data", "pullers.json"), "utf8"));
const s = census.summary;

// The census rule, mirrored from src/census-rule.ts (test/surfaces.test.ts keeps the copies equal).
const counted = census.coins.filter((r) => !r.error && (r.sellUsd >= 1000 || (r.buyUsd ?? 0) >= 1000));
const pulled = counted
  .filter((r) => r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0 && r.minutesToPull !== null)
  .map((r) => ({
    symbol: r.symbol,
    chain: r.chain,
    token: r.token,
    addedUsd: Math.round(r.insiderAddUsd),
    tookUsd: Math.round(r.insiderPullUsd),
    netUsd: Math.round(r.netFromPoolUsd),
    minutes: r.minutesToPull,
    tx: r.pullTx,
    evidence: r.onchain?.evidence ?? null,
    confirmed: !!(r.onchain?.signedByWallet && r.onchain?.succeeded && r.onchain?.removesLiquidity),
    nativeReceived: r.onchain?.nativeReceived ?? null,
    byCreator: !!(r.pullWallet && r.creator && r.pullWallet.toLowerCase() === r.creator.toLowerCase()),
  }))
  .sort((a, b) => b.netUsd - a.netUsd);

const out = {
  ranAt: s.ranAt,
  windowHours: s.windowHours,
  counted: s.coinsCounted,
  byChain: { solana: counted.filter((r) => r.chain === "solana").length, bsc: counted.filter((r) => r.chain === "bsc").length },
  pulledCoins: s.poolPulledByInsiders.coins,
  pulledShare: s.poolPulledByInsiders.share,
  medianMinutes: s.poolPulledByInsiders.medianMinutesToPull,
  fastestSeconds: Math.round(Math.min(...pulled.map((p) => p.minutes)) * 60),
  takenUsd: s.poolPulledByInsiders.takenFromBuyersUsd,
  medianTakenUsd: s.poolPulledByInsiders.medianTakenUsd,
  dumpedCoins: s.dumpedByOneGroup.coins,
  confirmed: s.onchain?.confirmed ?? 0,
  checked: s.onchain?.pulls ?? 0,
  calls: s.calls,
  credits: s.credits,
  // Did any pulling wallet put the liquidity back afterwards? (scripts/readd-check.ts)
  putBackChecked: readd.pulls,
  putBackNone: readd.noReadd,
  // Creators that emptied more than one coin in the census (data/pullers.json).
  creators: registry.wallets,
  repeatCreators: registry.walletsWithMoreThanOne,
  pulled,
};

// The page says "the creator" took the money; that must hold for every pull it shows.
const notCreator = pulled.filter((p) => !p.byCreator);
if (notCreator.length) throw new Error(`${notCreator.length} pulls were not signed by the creator's wallet: reword the landing before building (${notCreator.map((p) => p.symbol).join(", ")})`);

mkdirSync(path.join(here, "..", "src", "data"), { recursive: true });
writeFileSync(path.join(here, "..", "src", "data", "census.json"), JSON.stringify(out, null, 2));
console.log(`landing data: ${out.counted} coins, ${out.pulled.length} pulls, ${out.confirmed}/${out.checked} confirmed`);
