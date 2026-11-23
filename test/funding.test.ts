import { describe, expect, it, vi } from "vitest";
import { chainFunder, knownFunder, rememberFunder, type Rpc } from "../src/funding.js";

const W = "0x44303a1a02d464d5a35d01b63fcc79d18f30fcf7";
const F = "0xb34cbf1175e0ec4466fc6f5f2d9c8ee15de57090";
const hex = (n: number) => `0x${n.toString(16)}`;

/** A fake EVM node: the wallet gets money at `fundedAt` and, optionally, spends it all later. */
function evm(opts: { fundedAt: number | null; head?: number; spentAt?: number; tx?: { from: string; to: string | null; value: string; input: string } }) {
  const head = opts.head ?? 40_000_000;
  const calls: string[] = [];
  const rpc: Rpc = async (_url, method, params) => {
    calls.push(method);
    const block = (p: unknown) => Number(BigInt(String(p)));
    if (method === "eth_blockNumber") return hex(head);
    if (method === "eth_getBalance") {
      const b = block(params[1]);
      if (opts.fundedAt === null || b < opts.fundedAt) return "0x0";
      return opts.spentAt !== undefined && b >= opts.spentAt ? "0x0" : "0xde0b6b3a7640000";
    }
    if (method === "eth_getTransactionCount") {
      const b = block(params[1]);
      return opts.spentAt !== undefined && b >= opts.spentAt ? "0x3" : "0x0";
    }
    if (method === "eth_getBlockByNumber") {
      expect(block(params[0])).toBe(opts.fundedAt);
      return { timestamp: hex(1_795_430_373), transactions: [{ hash: "0xother", from: "0x1111111111111111111111111111111111111111", to: "0x2222222222222222222222222222222222222222", value: "0x1", input: "0x" }, { hash: "0xfund", ...opts.tx! }] };
    }
    throw new Error(`unexpected ${method}`);
  };
  return { rpc, calls };
}

describe("first funder from the chain", () => {
  it("finds the block a wallet was first funded in and names the sender (EVM)", async () => {
    const { rpc, calls } = evm({ fundedAt: 39_123_457, tx: { from: F.toUpperCase().replace("0X", "0x"), to: W, value: "0x2386f26fc10000", input: "0x" } });
    const f = await chainFunder("base", W, rpc);
    expect(f).toEqual({ wallet: W, funder: F, tx: "0xfund", at: 1_795_430_373_000, how: "transfer" });
    // A binary search over 40M blocks, not a scan.
    expect(calls.filter((c) => c === "eth_getBalance").length).toBeLessThan(40);
  });

  it("still finds the funder of a wallet that has since spent everything", async () => {
    const { rpc } = evm({ fundedAt: 39_000_000, spentAt: 39_000_500, tx: { from: F, to: W, value: "0x1", input: "0x" } });
    expect((await chainFunder("base", W, rpc))?.funder).toBe(F);
  });

  it("names the caller when the money came through a batch sender carrying the wallet's address", async () => {
    const { rpc } = evm({ fundedAt: 39_000_001, tx: { from: F, to: "0x3333333333333333333333333333333333333333", value: "0x0", input: `0xa9059cbb000000000000000000000000${W.slice(2)}` } });
    expect(await chainFunder("base", W, rpc)).toMatchObject({ funder: F, how: "batch" });
  });

  it("returns nothing for a wallet that was never funded, rather than guessing", async () => {
    const { rpc, calls } = evm({ fundedAt: null });
    expect(await chainFunder("base", W, rpc)).toBeNull();
    expect(calls).not.toContain("eth_getBlockByNumber");
  });

  it("pages Solana's signatures back to the oldest and reads who sent the SOL", async () => {
    const wallet = "B4FdybSLQhrNhHGwDkza4uwxWgXS7x1AzN47AumAzaTW";
    const funder = "5AdWxW47WXHPpe6QptCbFzQABdrAvkS9FY7cV35pKu6n";
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ signature: `sig${from + i}`, blockTime: 1_795_000_000 - (from + i) }));
    const rpc: Rpc = async (_url, method, params) => {
      if (method === "getSignaturesForAddress") return (params[1] as { before?: string }).before ? page(3, 1000) : page(1000, 0);
      if (method === "getTransaction") {
        expect(params[0]).toBe("sig1002");
        return { transaction: { message: { instructions: [{ parsed: { type: "transfer", info: { source: funder, destination: wallet, lamports: 50_000_000 } } }] } } };
      }
      throw new Error(method);
    };
    expect(await chainFunder("solana", wallet, rpc)).toEqual({ wallet, funder, tx: "sig1002", at: (1_795_000_000 - 1002) * 1000, how: "transfer" });
  });

  it("waits and retries when the public node is busy, and reports a node's own error", async () => {
    const answers = [{ status: 429 }, { status: 503 }, { status: 200, body: { result: "0x10" } }, { status: 200, body: { error: { message: "header not found" } } }];
    vi.stubGlobal("fetch", async () => {
      const a = answers.shift()!;
      return { status: a.status, json: async () => a.body };
    });
    vi.useFakeTimers();
    try {
      // First call: two busy answers, then the head block; second call: the node's error.
      const run = chainFunder("base", W).catch((e: Error) => e.message);
      await vi.runAllTimersAsync();
      expect(await run).toBe("eth_getBalance: header not found");
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
    await expect(chainFunder("dogechain", W)).rejects.toThrow(/no RPC for dogechain/);
  });

  it("keeps a live lookup, once, in the data folder tests are given", () => {
    const f = { wallet: "0x9999999999999999999999999999999999999999", funder: F, tx: "0xabc", at: 1, how: "transfer" as const };
    expect(knownFunder("base", f.wallet)).toBeNull();
    rememberFunder("base", f);
    rememberFunder("base", f);
    expect(knownFunder("base", f.wallet.toUpperCase().replace("0X", "0x"))).toMatchObject({ funder: F });
    expect(knownFunder("bsc", f.wallet)).toBeNull();
  });
});
