// The on-chain check: CoinMarketCap's record is the claim, the chain is the judge.
// Shaped like real RPC answers (Solana getTransaction, EVM transaction + receipt).
import { describe, expect, it } from "vitest";
import { checkPull } from "../src/verify.js";

const W = "Creator11111111111111111111111111111111111";
const answer = (by: Record<string, unknown>) => async (_url: string, init: { body: string }) => {
  const m = (JSON.parse(init.body) as { method: string }).method;
  const result = by[m];
  return { status: 200, json: async () => (result instanceof Error ? { error: { message: result.message } } : { result }) };
};
const solTx = (signer: boolean, err: unknown, logs: string[]) => ({
  meta: { err, logMessages: logs, preBalances: [1_000_000_000, 5], postBalances: [43_500_000_000, 5] },
  transaction: { message: { accountKeys: [{ pubkey: W, signer }, { pubkey: "Pool1111111111111111111111111111111111111111", signer: false }] } },
});

describe("checking a pull against the chain", () => {
  it("Solana: confirms a removal the named wallet signed, and what it received", async () => {
    const r = await checkPull("solana", "sig", W, answer({ getTransaction: solTx(true, null, ["Program log: Instruction: RemoveLiquidity", "Program log: Instruction: Transfer"]) }));
    expect(r).toMatchObject({ signedByWallet: true, succeeded: true, removesLiquidity: true, evidence: "RemoveLiquidity", nativeReceived: 42.5 });
  });

  it("Solana: does not confirm when the wallet only appears in the transaction without signing it", async () => {
    const r = await checkPull("solana", "sig", W, answer({ getTransaction: solTx(false, null, ["Program log: Instruction: RemoveLiquidity"]) }));
    expect(r.signedByWallet).toBe(false);
  });

  it("Solana: a failed transaction is not a pull, and a swap is not a removal", async () => {
    expect((await checkPull("solana", "sig", W, answer({ getTransaction: solTx(true, { InstructionError: [0, "Custom"] }, ["Program log: Instruction: RemoveLiquidity"]) }))).succeeded).toBe(false);
    expect((await checkPull("solana", "sig", W, answer({ getTransaction: solTx(true, null, ["Program log: Instruction: Swap"]) }))).removesLiquidity).toBe(false);
  });

  it("BNB Chain: confirms a v2 Burn event in a successful transaction sent by the wallet", async () => {
    const from = "0xb0adb9166c5c47f7dc2d138631737443e954863b";
    const r = await checkPull("bsc", "0xabc", from.toUpperCase().replace("0X", "0x"), answer({
      eth_getTransactionByHash: { from, input: "0xbaa2abde0000", blockNumber: "0x1" },
      eth_getTransactionReceipt: { status: "0x1", logs: [{ topics: ["0xdccd412f0b1252819cb1fd330b93224ca42612892bb3f4f789976e6d81936496"] }] },
    }));
    expect(r).toMatchObject({ signedByWallet: true, succeeded: true, removesLiquidity: true, evidence: "Burn (v2 pair)" });
  });

  it("BNB Chain: a transaction sent by someone else is not the named wallet's pull", async () => {
    const r = await checkPull("bsc", "0xabc", "0x0000000000000000000000000000000000000001", answer({
      eth_getTransactionByHash: { from: "0x0000000000000000000000000000000000000002", input: "0xbaa2abde", blockNumber: "0x1" },
      eth_getTransactionReceipt: { status: "0x1", logs: [] },
    }));
    expect(r.signedByWallet).toBe(false);
    expect(r.evidence).toBe("method 0xbaa2abde");
  });

  it("says so when the node cannot find it, errors, or keeps rate-limiting, instead of confirming", async () => {
    expect((await checkPull("solana", "sig", W, answer({ getTransaction: null }))).error).toBe("transaction not found");
    expect((await checkPull("solana", "sig", W, answer({ getTransaction: new Error("node down") }))).error).toBe("node down");
    const limited = async () => ({ status: 429, json: async () => ({}) });
    const r = await checkPull("solana", "sig", W, limited, async () => {});
    expect(r.error).toBe("rate-limited by the public RPC node");
    expect(r.signedByWallet).toBe(false);
    expect((await checkPull("ethereum", "x", W)).error).toBe("no RPC for ethereum");
  });
});
