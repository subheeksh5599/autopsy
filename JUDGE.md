# Reviewing Autopsy

One page: what it does, the three claims worth checking, and where each is proven. Nothing here needs a CoinMarketCap key.

## What it does

You paste a meme coin you lost money on and your wallet. Autopsy reads every trade on the coin from CoinMarketCap's on-chain data and tells you who took the money: the creator emptying the pool, a group of linked wallets selling into your buys, or nobody hidden, in which case it says so. Every claim comes with its transaction. While you still hold, a live watch over CoinMarketCap's WebSocket warns you when the creator's wallets sell or pull the pool.

## Try it in two minutes, in the browser

1. Open https://autopsy.187.127.137.136.sslip.io/dashboard/#/cases and click **SLOP**. The verdict is *Pool emptied*; the red card underneath shows the same creator emptied another coin's pool seven minutes earlier. Every transaction opens on the chain's explorer.
2. Click **UOFD** (Base). The creator is a fresh wallet, but the red card names three other coins emptied by creators that the same wallet funded: one operator, a new wallet for each coin. **Basecat** shows the same for a creator CoinMarketCap has no funder for: the funder was read from the chain.
3. Click **IMAGINE**. The other verdict: no pool pull, but the creator and 19 linked wallets (15 tagged as its launch bundle, 10 sharing a funder) made 65% of the selling while this buyer bought; one of them sold $72,653 alone. Each wallet in the group lists why it is there.
4. Click **Dot**. The honest negative: 396 unrelated sellers, no hidden seller.
5. Open **Live watch** and play **HUBLEND**: a stream recorded as the coin launched, in which the creator's $104,341 pull arrives as an alert.
6. Open **Autopsy**, pick a chain, paste any coin and wallet from the last seven days, and run it live.

Or message **@autopsy567_bot** on Telegram: `/case slop`, `/census`, `/check <chain> <coin> <wallet>`.

## The three claims

| Claim | Where it is proven | Check it yourself |
|---|---|---|
| On 68% of 65 new coins, the creator emptied the pool, a median 12 minutes after launch | `docs/census/latest.json`, one row per coin with the pull transaction | `npx tsx scripts/verify.ts` reads each pull back from the chain |
| Every pull Autopsy names was signed by the named wallet, succeeded, and removed liquidity | `docs/proof/verify.txt` | the same command; public RPC only, independent of CoinMarketCap |
| It runs live with no API key | `docs/proof/keyless-elon.txt`: 27 calls to the keyless tier, same verdict and figures as the keyed recording | `env -u CMC_API_KEY npx tsx src/cli.ts bsc 0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab 0x605c1f229115c7312c286bf9eadaa39ec4b19c84` |

## Where to look in the code

| Question | File |
|---|---|
| How is "one person" decided, and what never links wallets? | `src/cluster.ts`, rules in [docs/SPEC.md](docs/SPEC.md) |
| How is the verdict reached? | `src/autopsy.ts` |
| How does the record and replay stay faithful? | `src/cmc.ts`, `test/replay.test.ts` |
| What stops a public copy from burning the API plan? | `src/server.ts`, `src/bot.ts` |
| What can an AI agent ask, and what can it not pass in? | `src/mcp.ts`, `docs/proof/mcp-transcript.jsonl` |

The rest: [QUICKSTART.md](QUICKSTART.md) runs everything locally in five minutes, [ARCHITECTURE.md](ARCHITECTURE.md) shows how the pieces fit, [docs/proof/README.md](docs/proof/README.md) indexes every piece of evidence, and [docs/API-FEEDBACK.md](docs/API-FEEDBACK.md) lists what the live API did that its documentation does not say.
