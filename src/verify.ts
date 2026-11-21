// Independent check of a liquidity pull against the chain itself, using public RPC
// nodes: did the named wallet sign the transaction, did it remove liquidity, and how
// much did it receive? CoinMarketCap's record is the claim; the chain is the judge.

export interface PullCheck {
  tx: string;
  wallet: string;
  /** The wallet signed (Solana) or sent (EVM) the transaction. */
  signedByWallet: boolean;
  succeeded: boolean;
  /** Program instructions (Solana) or the method id (EVM) seen in the transaction. */
  instructions: string[];
  /** Whether an instruction names a liquidity removal. */
  removesLiquidity: boolean;
  /** The instruction or event that shows the removal. */
  evidence: string | null;
  /** Native coin the wallet received (SOL, BNB), net of fees. */
  nativeReceived: number | null;
  rpc: string;
  error?: string;
}

const RPC: Record<string, string> = {
  solana: process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
  bsc: process.env.BSC_RPC_URL ?? "https://bsc-dataseed.bnbchain.org",
  base: process.env.BASE_RPC_URL ?? "https://mainnet.base.org",
};

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

async function rpc<T>(url: string, method: string, params: unknown[], f: Fetch = fetch as unknown as Fetch, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await f(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.status === 429) {
      await wait(1500 * (attempt + 1));
      continue;
    }
    const j = (await r.json()) as { result?: T; error?: { message: string } };
    if (j.error) throw new Error(j.error.message);
    return j.result as T;
  }
  throw new Error("rate-limited by the public RPC node");
}

const REMOVE = /remove|withdraw|decrease|burn/i;

/** `f` and `wait` are the network and the clock; tests pass their own. */
export async function checkPull(platform: string, tx: string, wallet: string, f?: Fetch, wait?: (ms: number) => Promise<void>): Promise<PullCheck> {
  const url = RPC[platform];
  const base: PullCheck = { tx, wallet, signedByWallet: false, succeeded: false, instructions: [], removesLiquidity: false, evidence: null, nativeReceived: null, rpc: url ?? "" };
  if (!url) return { ...base, error: `no RPC for ${platform}` };
  try {
    if (platform === "solana") {
      type Tx = { meta: { err: unknown; logMessages: string[]; preBalances: number[]; postBalances: number[] }; transaction: { message: { accountKeys: { pubkey: string; signer: boolean }[] } } } | null;
      const t = await rpc<Tx>(url, "getTransaction", [tx, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }], f, wait);
      if (!t) return { ...base, error: "transaction not found" };
      const keys = t.transaction.message.accountKeys;
      const i = keys.findIndex((k) => k.pubkey === wallet);
      const instructions = [...new Set(t.meta.logMessages.filter((l) => l.includes("Instruction:")).map((l) => l.split("Instruction:")[1]!.trim()))];
      return {
        ...base,
        signedByWallet: i >= 0 && keys[i]!.signer,
        succeeded: t.meta.err === null,
        instructions,
        removesLiquidity: instructions.some((x) => REMOVE.test(x)),
        evidence: instructions.find((x) => REMOVE.test(x)) ?? null,
        nativeReceived: i >= 0 ? (t.meta.postBalances[i]! - t.meta.preBalances[i]!) / 1e9 : null,
      };
    }
    type EvmTx = { from: string; input: string; blockNumber: string } | null;
    type Receipt = { status: string; logs: { topics: string[] }[] } | null;
    const t = await rpc<EvmTx>(url, "eth_getTransactionByHash", [tx], f, wait);
    const rc = await rpc<Receipt>(url, "eth_getTransactionReceipt", [tx], f, wait);
    if (!t || !rc) return { ...base, error: "transaction not found" };
    // Burn (Uniswap v2), DecreaseLiquidity (v3 position manager), Collect: the common removal events.
    const REMOVAL_TOPICS: Record<string, string> = {
      "0xdccd412f0b1252819cb1fd330b93224ca42612892bb3f4f789976e6d81936496": "Burn (v2 pair)",
      "0x26f6a048ee9138f2c0ce266f322cb99228e8d619ae2bff30c67f8dcf9d2377b4": "DecreaseLiquidity (v3 position)",
      "0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c": "Burn (v3 pool)",
    };
    const topics = rc.logs.map((l) => l.topics[0] ?? "");
    // removeLiquidity, removeLiquidityETH, removeLiquidityETHSupportingFeeOnTransferTokens, decreaseLiquidity (v3), modifyLiquidities (v4: add or remove).
    const REMOVAL_METHODS = ["0xbaa2abde", "0x02751cec", "0xaf2979eb", "0x0c49ccbe", "0xdd46508f"];
    return {
      ...base,
      signedByWallet: t.from.toLowerCase() === wallet.toLowerCase(),
      succeeded: rc.status === "0x1",
      instructions: [t.input.slice(0, 10)],
      removesLiquidity: topics.some((x) => x in REMOVAL_TOPICS) || REMOVAL_METHODS.includes(t.input.slice(0, 10)),
      evidence: REMOVAL_TOPICS[topics.find((x) => x in REMOVAL_TOPICS) ?? ""] ?? (REMOVAL_METHODS.includes(t.input.slice(0, 10)) ? `method ${t.input.slice(0, 10)}` : null),
      nativeReceived: null,
    };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}
