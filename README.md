<div align="center">

# AUTOPSY

### Who took your money on a meme coin? Paste the coin and your wallet: Autopsy names them, and links every transaction.

![Tests](https://img.shields.io/badge/tests-121%20passing-2ecc71)
![Coverage](https://img.shields.io/badge/coverage-92%25%20lines%2C%20gated%20in%20CI-2ecc71)
![On-chain](https://img.shields.io/badge/pulls%20confirmed%20on--chain-65%2F65-ff4d00)
![Put back](https://img.shields.io/badge/pulls%20put%20back-0%20of%2044-ff4d00)
![No key](https://img.shields.io/badge/no%20API%20key-runs%20live-2563eb)
![Chains](https://img.shields.io/badge/chains-Solana%20%C2%B7%20BNB%20Chain%20%C2%B7%20Base-17181b)
![Data](https://img.shields.io/badge/data-CoinMarketCap%20DEX%20API%20%2B%20WebSocket-17181b)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

[![Live](https://img.shields.io/badge/live-autopsy.187.127.137.136.sslip.io-ff4d00)](https://autopsy.187.127.137.136.sslip.io)
[![Telegram](https://img.shields.io/badge/Telegram-%40autopsy567__bot-229ED9?logo=telegram)](https://t.me/autopsy567_bot)
[![Review in two minutes](https://img.shields.io/badge/review-in%20two%20minutes-2563eb)](JUDGE.md)
[![Run it in five](https://img.shields.io/badge/run%20it-in%20five%20minutes-2563eb)](QUICKSTART.md)

**[ The finding ↓ ](#the-finding)** · **[ Verify in one command ↓ ](#verify-every-claim-in-one-command)** · **[ The rules ↗ ](docs/SPEC.md)** · **[ Architecture ↗ ](ARCHITECTURE.md)** · **[ Proof ↗ ](docs/proof/README.md)** · **[ API feedback ↗ ](docs/API-FEEDBACK.md)**

</div>

Most people who lose money on a new meme coin never find out what happened. They put it down to bad luck, or to the market. Autopsy reads every trade on the coin from CoinMarketCap's on-chain data and gives a plain answer with names and transactions: the creator emptied the pool 71 seconds after you bought; or 94 wallets set up by one wallet in the same two seconds sold into your buys; or nobody hidden was on the other side and you lost to an ordinary market, which is worth knowing too.

While you still hold, a **live watch** follows the creator and every wallet tied to it on CoinMarketCap's WebSocket, and warns you on the page, in Telegram or on any webhook the moment they sell or pull the pool. Before anything trades, it tells you if this creator, or **whoever funded it**, has emptied a pool before.

It runs live with **no API key** on CoinMarketCap's keyless tier. It is also a **Telegram bot** and four **tools for AI agents** over MCP.

```
THE TRADES    say who sold
THE FUNDING   says who they are
THE CHAIN     says it happened
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Hosted site | Live at [autopsy.187.127.137.136.sslip.io](https://autopsy.187.127.137.136.sslip.io) | A live ELON autopsy through the public API on 23 Nov 2026 gave the recorded verdict and figures: 34 calls, 18 credits |
| Autopsy (paste coin + wallet) | Working, live and replay | 8 real recorded cases on all three chains, every verdict among them, in `fixtures/`, replayed by `test/replay.test.ts` |
| With no API key | Working | The ELON autopsy on the keyless `/public-api` matched the keyed recording: 27 calls, `docs/proof/keyless-elon.txt` |
| The creator's record | Working, by wallet and by funder | 55 confirmed pulls by 51 wallets in `data/pullers.json`; funders from CoinMarketCap or, when it has none, from the chain; the SLOP, UOFD and Basecat cases show it |
| Live watch over the WebSocket | Working | 3 sessions recorded at launch, a creator pull alerted in each, replayed by `test/session.test.ts` |
| Telegram bot | Live as [@autopsy567_bot](https://t.me/autopsy567_bot); answered real messages on 23 Nov 2026 | `/check`, `/creator`, `/census`, `/case`, `/watch`; `src/bot.ts`, `test/bot.test.ts` |
| Tools for AI agents (MCP) | Working | `src/mcp.ts`; the protocol exchange in `docs/proof/mcp-transcript.jsonl` |
| Census of new coins | Solana and BNB Chain: 44 of 65 emptied, 20 Nov 2026. Base: 11 of 29 emptied, 23 Nov 2026 | `docs/census/latest.json`, `docs/census/base-2026-11-23.json`, `docs/census/base-factory.json` |
| On-chain confirmation | 65 of 65 pulls | `npm run verify`, output in `docs/proof/verify.txt` |
| Put back afterwards? | 0 of 44 pulling wallets re-added | `docs/census/readd-check.json` |

## Why this is hard

A risk score says a coin *might* be dangerous. Autopsy answers a different question, after the fact, with names: **who was on the other side of your trades, and were they one person?** No single data source holds that answer:

1. **The trades** say who sold while you bought, and who removed liquidity. They do not say who those wallets are.
2. **The funding** says who set each wallet up. But CoinMarketCap drops a wallet's funding record once it sells out, so the evidence fades exactly when someone goes looking. Autopsy saves records while wallets still hold, and for a creator with none left it reads the first funder from the chain itself.
3. **The chain** says it really happened. Every pull Autopsy names is read back from public RPC (signer, success, liquidity removed), independent of CoinMarketCap and of its own recordings: 65 of 65.

Joining these takes rules that survive real data: a service that funds strangers for months is not one person, a launch-bundle tag on 102 wallets ties nobody, first-block snipers are strangers. Each rule came from a false positive in this project's own data, and each has a test. The output is never a number to trust; it is a sentence, the wallets, the reason each is in the group, and the transactions.

## The 20-second pitch

You bought a coin and it went to zero. Was it you, or was it them?

Autopsy takes the coin and your wallet and answers in one sentence, backed by a timeline and transaction links:

> *You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.*

That is a real case: ELON on BNB Chain, wallet `0x605c…9c84`. The pull it names is on the chain, signed by the creator, a liquidity `Burn` on the pair. Across 65 new coins on Solana and BNB Chain the same thing happened to 68% of them.

## Table of contents

- [Why this is hard](#why-this-is-hard)
- [The finding](#the-finding)
- [See it in one command](#-see-it-in-one-command)
- [No API key? It still runs live](#no-api-key-it-still-runs-live)
- [The creator's record](#the-creators-record)
- [The Telegram bot](#the-telegram-bot)
- [Warnings where you are](#warnings-where-you-are)
- [For AI agents](#for-ai-agents)
- [Screenshots](#screenshots)
- [Verify every claim in one command](#verify-every-claim-in-one-command)
- [What Autopsy is NOT](#what-autopsy-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I built](#what-i-built)
- [Architecture](#architecture)
- [The autopsy, step by step](#the-autopsy-step-by-step)
- [Who counts as one person](#who-counts-as-one-person)
- [Where the guarantees are enforced](#where-the-guarantees-are-enforced)
- [CoinMarketCap endpoints and channels used](#coinmarketcap-endpoints-and-channels-used)
- [Engineering decisions & the traps that taught me something](#engineering-decisions--the-traps-that-taught-me-something)
- [What I got wrong, dated and kept](#what-i-got-wrong-dated-and-kept)
- [What's real — the status table](#whats-real--the-status-table)
- [Attack → test](#attack--test)
- [HTTP API](#http-api)
- [Limitations](#limitations)
- [Security](#security)
- [Configuration](#configuration)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Full command reference](#full-command-reference)
- [How it is deployed](#how-it-is-deployed)
- [Tests](#tests)
- [License](#license)

## The finding

On 20 November 2026 Autopsy read 65 coins that CoinMarketCap listed as new on Solana and BNB Chain, trade by trade, over their first two hours. They were aged 2 to 48 hours, had at least $5,000 of 24h volume, and were sampled evenly from four age bands; 43 were on Solana and 22 on BNB Chain.

| | |
|---|---|
| **44 of 65 (68%)** | had liquidity pulled by the wallet that created the coin, or by wallets tied to it, taking out at least as much as they put in |
| **12 minutes** | median time from launch to that pull. The fastest was 18 seconds |
| **$1,251,556** | taken out of those pools beyond what the same wallets had put in. That is buyers' money |
| **$20,534** | median taken per emptied coin |
| **3 of 65 (5%)** | where one group of linked wallets did at least 30% of the early selling |
| **44 of 44** | pulling wallets put nothing back into any pool of the coin afterwards. Liquidity that comes back is a rebalance, not a theft, so this was checked rather than assumed |
| **4 of 40** | creators emptied two coins within a day, the second minutes or hours after the first |

The surprise was which mechanism dominates. Going in, I expected the villain to be a cluster of insider wallets dumping on buyers. The data says the common case is simpler and faster: the creator seeds the pool, waits a few minutes for buyers, and takes the pool back. Insider dumping exists (one live session caught 94 wallets set up by a single wallet within two seconds selling $120,706 in five minutes), but it rarely comes alone. A hunt over 25 Solana coins under 90 minutes old found linked groups selling on 16 of them; of the 36 buyers it checked who bought while those groups sold, 33 also lost the pool to the creator. When both happen, the report now names both. A second hunt found the pure case: on IMAGINE, the creator and 19 linked wallets (15 tagged as its launch bundle) made 65% of the selling while a buyer bought, one of them $72,653 alone, and nobody touched the pool.

**Base works differently.** On 23 November the same sample on Base listed 29 coins. 14 were spam tokens reporting between $2 million and $1.6 billion of liquidity put in. Of the rest, 11 were emptied by their creator a median 35 minutes after launch, $828,512 beyond what went in, and every one traces to one of two wallets. Each creator is a fresh wallet, funded 19 to 24 seconds before its launch: four by `0x9bf4…2c11`, each pool starting at about $26k, and seven by `0xb34c…7090`, each starting at about $69k. CoinMarketCap had a funding record for the first four; the other seven creators hold nothing now, so their funder was read from the chain itself, and the method gave the same answer as CoinMarketCap on the four it could check. The two funders have sent 3,720 and 1,476 transactions, so these 11 coins are likely a small part of what they set up. The buyers on these coins never got to sell, which hid them from the first version of the census rule; see [What I got wrong](#what-i-got-wrong-dated-and-kept).

The full tables, with the pull transaction for every coin, are in `docs/census/` and on the site's Census page. 1,539 CoinMarketCap calls and 976 credits for the first census, 44 more for the put-back check, 130 for the Base census, and 761 to recount both under the corrected rule.

## ▶ See it in one command

Replay a recorded real case with no key:

```
$ npx tsx src/cli.ts --replay=fixtures/slop solana EhTiNtw9iHv7WX5YjmRHLgBeLbS288c8tfmH1NGokw8H 5AdWxW47WXHPpe6QptCbFzQABdrAvkS9FY7cV35pKu6n
replaying the recording in fixtures/slop: no network, no key
  replay GET /v1/dex/token · 0 ms · 1 credit
  replay GET /v1/dex/tokens/transactions · 0 ms · 1 credit
  … 55 more calls, one line each
SLOP · PULLED
You weren't unlucky, the pool was emptied. 6 minutes after your first buy, the coin's creator took $42,899 of liquidity out of the pool you were trading in, $28,316 more than it had put in. There was little left to sell into.

creator's record: it also emptied Artificial ($35,115 out, $14,581 put in) 7 min before this pull · G6ExuVDnGYN6yLXSt1KLvf8tadG5xXaQRguDgY7xgsUwmnMDs8xPfAXcDMddBvDb7gFE2mJzo1cZB5rGMwb6Nc4

you: bought $198, sold $64, holding $0, lost $134
window: $106,307 sold by 115 wallets
pool: 367BkPfZw8krdMWoFY7jpZiFSbXG91F9wfoNdiuzZfSK removed $42899 at 04:20:45 (creator)

note: 20 of the biggest sellers had already sold out, and CoinMarketCap keeps no funding record for wallets that hold nothing, so they could only be tied to a group through the creator or a recorded watch.

note: Your $193 of tokens at the last price can't be sold for that: the coin's pools hold under $1 in total, so they are counted at under $1.

57 calls, 37 credits
```

Drop `--replay=…` to run it live on any coin and wallet from the last seven days. With `CMC_API_KEY` set it uses the Pro API; without one it uses CoinMarketCap's keyless tier. Either way, every call is printed as it happens.

## No API key? It still runs live

With no key, Autopsy calls CoinMarketCap's keyless `/public-api` and sends no key header. That tier answers the swap, token, liquidity and candle endpoints, which is everything the pool-pull verdict needs. It refuses dated swap queries (code 1013) and throttles holder records after a few calls (1022), so Autopsy walks the swap history with the `lastId` cursor from the nearer end of the week, spaces calls two seconds apart, backs off for 15, 30 and then 60 seconds when throttled, and says in the report what a refused holder record left out. The measured limits are in [docs/SPEC.md](docs/SPEC.md#keyless-mode).

The ELON autopsy run this way on 21 Nov 2026 gave the same verdict and the same figures as the keyed recording, over 27 calls that all returned HTTP 200 ([docs/proof/keyless-elon.txt](docs/proof/keyless-elon.txt)). The server takes the same path when it has no key, and falls back to it by itself when a key is refused, for example after a plan reverts.

## The creator's record

Every pull Autopsy has confirmed on the chain goes into `data/pullers.json` with its wallet, its transaction and, where CoinMarketCap has it, the wallet that funded the puller. Live autopsies add what they find to `.autopsy/pullers.jsonl`. A coin's creator is matched two ways:

- **by wallet**: the creator itself emptied a pool before. 4 of 51 creators on record did it twice within a day; SLOP's creator emptied Artificial at 04:14 UTC and SLOP at 04:20;
- **by funder**: the wallet that funded the creator also funded other creators who emptied pools. An operator who makes a new wallet for every coin is still one funder. The funder comes from CoinMarketCap's holder record, or, when it has none because the creator holds nothing, from the chain: the first block the wallet had a balance and the transfer into it (`src/funding.ts`, public RPC only). A funder on CoinMarketCap's exchange list ties nobody.

The UOFD buyer's report, from a real Base loss on 23 Nov 2026:

```
$ npx tsx src/cli.ts --replay=fixtures/uofd base 0xb232ce86d301b7c882ec3d673c232bd9e3f7a0b9 0x6ddc79ce25b796ff6d02ad23a363f77d0e764c7e
replaying the recording in fixtures/uofd: no network, no key
  replay GET /v1/dex/token · 0 ms · 1 credit
  replay GET /v1/dex/tokens/transactions · 0 ms · 1 credit
  … 16 more calls, one line each
UOFD · PULLED
You weren't unlucky, the pool was emptied. 33 minutes after your first buy, the coin's creator took $62,685 of liquidity out of the pool you were trading in, $36,876 more than it had put in. There was little left to sell into.

creator's record: another creator set up by its funder 0x9bf4…2c11 emptied BLESS ($61,965 out, $25,929 put in) 5 h before this pull · 0x743f60e26da3bee65aaea4902483ef6265db80753eba5c3796115333ae923770
creator's record: another creator set up by its funder 0x9bf4…2c11 emptied SSR ($62,310 out, $25,893 put in) 4 h before this pull · 0x70bf1655271d021014f5cf046504bfad99ba8458a925e42727017614235fdde0
creator's record: another creator set up by its funder 0x9bf4…2c11 emptied CONCONAI ($61,986 out, $25,826 put in) 36 min before this pull · 0xf9e8f40ead680c03e86c9590abfe4aadb20d08276d4f6ff9d5ea41987025d6fa

you: bought $560, sold $0, holding $1, lost $559
window: $0 sold by 1 wallets
pool: 0x0398b7d2c59dde12d98d887dd2b0bc48b06a74e6 removed $62685 at 09:12:05 (creator)

note: 1 of the biggest sellers had already sold out, and CoinMarketCap keeps no funding record for wallets that hold nothing, so they could only be tied to a group through the creator or a recorded watch.

note: Your $703 of tokens at the last price can't be sold for that: the coin's pools hold $2 in total, so they are counted at under $1.

18 calls, 17 credits
```

The match shows up in an autopsy as a red card at the top of the report, in a live watch as a warning before anything trades, in the bot's reply, and through the `creator_track_record` tool.

## The Telegram bot

[@autopsy567_bot](https://t.me/autopsy567_bot) runs beside the server and answers in the chat:

| Command | What it does |
|---|---|
| `/check <chain> <coin> <wallet>` | A live autopsy: the verdict in words, what you put in and got back, the pull with its explorer link, and the creator's record |
| `/creator <chain> <wallet>` | Every pull on record by that wallet |
| `/watch <chain> <coin> [your wallet]` | Warnings in this chat when the creator or its wallets sell or pull the pool, for 30 minutes |
| `/census` | How often new coins get emptied, from the committed census |
| `/case [id]` | A recorded real loss, replayed with no network |

Every command goes through the same tool handler as the MCP server, so the bot accepts exactly what the agent tools accept and cannot say anything a tool did not return. A public bot can burn an API plan, so it allows three live lookups per chat every 10 minutes and 40 an hour across all chats, and runs two live watches at once.

## Warnings where you are

A live watch started from the site or the terminal posts its warnings (pool pulled, creator selling, linked wallets selling, launch bundle leaving, a creator with a record) to a Telegram chat when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set, and as JSON to any `https://` webhook in `WATCH_WEBHOOK_URL`. Discord reads the `content` field and Slack reads `text`. A failed delivery never stops the watch, and replays never message anyone.

## For AI agents

```bash
claude mcp add autopsy -- npx tsx "$PWD/src/mcp.ts"
```

`src/mcp.ts` is a Model Context Protocol server over stdio, built on Node's standard library alone, with four tools: `who_took_my_money` (a full autopsy, keyed or keyless), `creator_track_record`, `rug_census`, and `recorded_case` (offline replays). The model picks the coin and wallet; the tools decide what is true, and every figure in an answer comes from a tool result. No tool accepts a URL, a key or an argument it did not declare. The raw exchange is in [docs/proof/mcp-transcript.jsonl](docs/proof/mcp-transcript.jsonl).

## Screenshots

**The landing page.** What Autopsy does, with the census headline and real pulls scrolling past. Every figure is built from the committed census.

![Autopsy landing page](docs/screenshots/landing.webp)

**An autopsy.** The ELON case: the verdict, the sentence, what it cost the buyer, the price line with the creator's pull marked, and the pull transaction.

![Autopsy of a real ELON loss on BNB Chain](docs/screenshots/autopsy-elon.webp)

**The creator's funder.** UOFD on Base: the creator is a fresh wallet, but the wallet that funded it set up the creators of BLESS, SSR and CONCONAI, and each of them emptied its pool the same way. Every pull links to the chain.

![The funder match on a real Base loss](docs/screenshots/autopsy-uofd.webp)

**The live watch.** HUBLEND, recorded from the WebSocket as the coin launched and played back: the creator's $104,341 pool withdrawal arrives as an alert with its transaction.

![Live watch alerting on the creator's pool withdrawal](docs/screenshots/watch-hublend.webp)

**The census.** 65 new coins: 68% emptied, a median 12 minutes after launch, 44 of 44 pulls confirmed on-chain, none put back, and the creators who did it twice. Below it, every coin, filterable, with its pull transaction.

![Census of 65 new coins](docs/screenshots/census.webp)

## Verify every claim in one command

```
$ npm run verify
```

It needs no CoinMarketCap key. It replays every recorded case and live session from the recorded answers, then reads every pull back from the public RPC nodes of Solana, BNB Chain and Base and checks three things: the named wallet signed the transaction, it succeeded, and it removed liquidity. Real output from 23 Nov 2026, with the census rows abridged (the full run is in [docs/proof/verify.txt](docs/proof/verify.txt)):

```
1. Recorded autopsy cases (replayed, no key)
   apocrycoin   PULLED            33 recorded calls · You weren't unlucky, the pool was emptied. 13 minutes after your first buy, the coin's creator took $814 of liquidity out of the coin's pool. There was little left to sell into.
                on-chain: confirmed · 3CNxnqfBf8… signed by the creator GgU3Wirc… · RemoveAllLiquidity · +4.47 SOL
   basecat      PULLED            19 recorded calls · You weren't unlucky, the pool was emptied. 36 minutes after your first buy, the coin's creator took $168,848 of liquidity out of the pool you were trading in, $100,220 more than it had put in. There was little left to sell into.
                on-chain: confirmed · 0x8cffbd38… signed by the creator 0x44303a… · Burn (v2 pair)
   dot          NO_HIDDEN_SELLER  53 recorded calls · No linked wallets were selling while you bought. 396 unrelated wallets sold $19,509 in that window.
   elon         PULLED            34 recorded calls · You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.
                on-chain: confirmed · 0x6a3a6132… signed by the creator 0xb0adb9… · Burn (v2 pair)
   fiona        PULLED            40 recorded calls · You weren't unlucky, the pool was emptied. 71 seconds after your first buy, the coin's creator took $86,450 of liquidity out of the pool you were trading in. There was little left to sell into.
                on-chain: confirmed · 5f8edzjMrU… signed by the creator 55i9aNst… · Withdraw · +597.85 SOL
   imagine      EXIT              96 recorded calls · You weren't unlucky, you were someone's exit. While you were buying, 65% of everything sold came from the coin's creator and 19 linked wallets. They made $3,521 on this coin.
   slop         PULLED            57 recorded calls · You weren't unlucky, the pool was emptied. 6 minutes after your first buy, the coin's creator took $42,899 of liquidity out of the pool you were trading in, $28,316 more than it had put in. There was little left to sell into.
                on-chain: confirmed · 4e3Fuyayt8… signed by the creator 367BkPfZ… · RemoveAllLiquidity · +293.45 SOL
   uofd         PULLED            18 recorded calls · You weren't unlucky, the pool was emptied. 33 minutes after your first buy, the coin's creator took $62,685 of liquidity out of the pool you were trading in, $36,876 more than it had put in. There was little left to sell into.
                on-chain: confirmed · 0x3122896a… signed by the creator 0x0398b7… · Burn (v2 pair)

2. Recorded live sessions (played back through the watcher, no key)
   AMC        46923 messages · 3 groups · alerts {"pool_pull":1,"group_selling":4,"bundle_exit":2}
              The coin's creator removed $25,983 of liquidity from the pool.
              on-chain: confirmed · 62QGyNf3Tk… signed by GPfoa2G4… · Withdraw · +180.46 SOL
   개미          5042 messages · 1 groups · alerts {"pool_pull":1,"bundle_exit":2}
              The coin's creator removed $23,775 of liquidity from the pool.
              on-chain: confirmed · mkwjmLDhJg… signed by 84w75WeW… · RemoveAllLiquidity · +165.87 SOL
   HUBLEND     1436 messages · 3 groups · alerts {"pool_pull":1,"group_selling":1}
              The coin's creator removed $104,341 of liquidity from the pool.
              on-chain: confirmed · 3KG9DhB1wq… signed by AgcZUxKk… · Withdraw · +724.19 SOL

3. Census pulls, read back from each chain's public RPC
   solana STF           confirmed ·    $1,101 · RemoveAllLiquidity · wallet received 7.44 SOL
   solana 牛逼            confirmed ·   $31,052 · Withdraw · wallet received 214.00 SOL
   …
   bsc    SMAR          confirmed ·  $108,725 · Burn (v2 pair)
   bsc    BEA           confirmed ·   $70,163 · Burn (v2 pair)
   44/44 pulls confirmed on-chain: signed by the named wallet, succeeded, removed liquidity

4. Base pulls (scripts/base-factory.ts), read back from Base's public RPC
   base   UOFD          confirmed ·   $62,685 · Burn (v2 pair) · creator funded by 0x9bf4ef…
   base   CONCONAI      confirmed ·   $61,986 · Burn (v2 pair) · creator funded by 0x9bf4ef…
   …
   base   VDINO         confirmed ·   $87,518 · method 0xdd46508f · creator funded by 0xf4ff6e…
   12/12 pulls confirmed on-chain

5. Put back afterwards (scripts/readd-check.ts, 2026-11-21)
   44 of 44 pulling wallets put nothing back into any pool of the coin

65/65 pulls confirmed on-chain overall (recorded cases, live sessions, the census and the Base check)

all checks passed
```

## What Autopsy is NOT

- **Not a scanner that scores a coin before you buy.** It answers a question about a loss that already happened, and watches a coin you already hold. The one thing it says before a trade is whether this creator, or its funder, has emptied a pool before.
- **Not a guess dressed up as a verdict.** Every group comes with the reason each wallet is in it, and every pull with its transaction. "No hidden seller" is a normal result: Dot is a recorded real case where that is the answer.
- **Not "these wallets traded together, so they are one person".** Behaviour alone never joins wallets: on a new coin the first block is full of unrelated sniper bots. See [Who counts as one person](#who-counts-as-one-person).
- **Not financial advice, and not a way to get money back.**

## The problem I set out to solve

A buyer who lost money on a launch has three questions: who was on the other side, were they one person, and what did they make. The data to answer all three exists, but it is spread across a coin's swap history, its liquidity history and its holders' funding records. Worse, part of it disappears: CoinMarketCap stops returning a wallet's funding source once the wallet sells out, so the evidence fades exactly when someone goes looking for it.

## What I built

| Piece | What it does | Where |
|---|---|---|
| **Autopsy** | Coin + wallet → verdict, the sentence, the groups and their evidence, pulls, the timeline, every transaction linked | `src/autopsy.ts` |
| **Linker** | Decides which wallets count as one person, and keeps the reason for each link | `src/cluster.ts` |
| **The creator's record** | Earlier pulls by the creator's wallet or by wallets its funder set up | `src/pullers.ts`, `data/pullers.json` |
| **Live watch** | Follows the coin and each linked wallet on the WebSocket; alerts on group selling, creator selling, pool pulls and the launch bundle leaving; catches up from REST when the stream is quiet; stops at a credit cap | `src/watcher.ts`, `src/stream.ts` |
| **Census** | Reads each sampled new coin's first hours and measures how it ended | `scripts/census.ts`, `scripts/base-factory.ts` |
| **Chain check** | Reads each claimed pull back from public RPC and confirms signer, success and removal | `src/verify.ts`, `scripts/verify.ts` |
| **Record / replay** | Every CoinMarketCap answer and stream message can be recorded and replayed with no key, in order | `src/cmc.ts`, `src/stream.ts` |
| **Telegram bot** | The autopsy, the record, the census and live watches in a chat | `src/bot.ts` |
| **Tools for AI agents** | The same, as four MCP tools | `src/mcp.ts` |
| **Landing page** | What Autopsy does, with the census numbers and real pulls, built from the committed census | `landing/` |
| **Dashboard** | Overview, Autopsy, Real cases, Live watch and Census, on the same API, served at `/dashboard/` | `dashboard/` |

## Architecture

```
                 ┌──────────── CoinMarketCap REST ────────────┐      ┌── CoinMarketCap WebSocket ──┐
                 │ token · swaps · holders · liquidity · CEX  │      │ transaction · liquidity_event│
                 │ keyed /v1, or keyless /public-api          │      │ holders_metrics · wallet upd │
                 └───────────────────┬────────────────────────┘      └──────────────┬───────────────┘
                                     │  src/cmc.ts                                  │ src/stream.ts
                                     │  retries · credits · record/replay           │
                                     ▼                                              ▼
 coin + wallet ──▶ autopsy.ts ──▶ swaps.ts ─▶ actors.ts            discover.ts ──▶ watcher.ts ──▶ alerts
                        │          (who traded, entry, profit)          │               │
                        ├──▶ sources.ts (holders, funding, pulls)       │               └─ REST catch-up when quiet
                        ├──▶ cluster.ts (one person? with reasons) ◀────┘
                        └──▶ pullers.ts (the creator's record, by wallet or funder)
                                     │
                                     ▼
              verdict + sentence + evidence ──▶ cli.ts · server.ts (landing + dashboard) · bot.ts · mcp.ts
                                     │
                         verify.ts ──┴──▶ Solana / BNB Chain / Base public RPC: signer, success, removal
```

Each module, the five front doors and the limits each one enforces, and what is kept on disk are in [ARCHITECTURE.md](ARCHITECTURE.md).

## The autopsy, step by step

1. **Your trades.** Every swap by your wallet on the coin in the last seven days, using the `maker` filter. No trades, or only sells, ends here with a plain answer.
2. **Your position.** What you paid, what you got back, and what you still hold. Holdings are valued at the last price **but never above half of what the coin's pools hold now** (`tlu` on the liquidity list): selling into a pool cannot pay more than its quote side, so tokens in an emptied pool count as worth about nothing.
3. **The window.** Every swap on the coin from two minutes before your first buy to two minutes after your last: who sold, and how much.
4. **The launch.** The coin's creator and first trade (`crt`, `fpt`), and the first minute of trading when it falls inside the readable week.
5. **Who they are.** Top holders with funding source, funding time and tags; the same for the biggest sellers and every wallet that removed liquidity; and anything the watcher saved earlier about wallets that have since sold out.
6. **Groups.** The linker joins wallets that are one person and keeps the reason for each link.
7. **The pool.** Every liquidity removal after your first buy, what the same wallets had put in before it, and what they put back into any pool of the coin afterwards.
8. **The creator's record.** Earlier pulls by the creator's wallet, or by other creators its funder set up.
9. **Verdict.** `PULLED` when the creator or a linked group removed at least $200 after you bought and did not put 70% or more of it back. Otherwise `EXIT` when one group made at least 30% of the selling while you bought (15% when the creator is in it) and made a profit. Otherwise `NO_HIDDEN_SELLER`. When the pool was emptied and the `EXIT` rule also holds, the verdict stays `PULLED`, because the pull took the money, and the sentence adds who was selling to you before it. Then the timeline and the price line, extended to the pull when it came later.

## Who counts as one person

| Link | Strength | Rule |
|---|---|---|
| Same funder, one sitting | strong | Both wallets were first funded by the same wallet **within 6 hours of each other**. Someone setting up wallets for a launch funds them in one sitting; a service funds strangers for months |
| Funded by a member | strong | One wallet's funder is another wallet in the set, or the creator |
| Launch bundle | strong | CoinMarketCap tags both as launch-bundle buyers, **but only when 20 or fewer holders carry the tag** |
| Creator | strong | The wallet is the coin's creator (`crt`) |
| First block | weak | Both bought in the first block the coin traded |
| Sells in the same blocks | weak | At least 3 shared sell blocks, and at least half of the quieter wallet's sells |
| Exchange wallets | never | A funder on CoinMarketCap's proof-of-reserves list links nobody |

**Only strong links make a group.** Weak links are shown as extra evidence between wallets that strong links have already joined. Each rule came from a real mistake in this project's own data; see the traps below.

## Where the guarantees are enforced

| Guarantee | Module | The test that covers it |
|---|---|---|
| A swap is read in the right direction from either leg, REST or stream | `src/swaps.ts` | `reads a real buy: token on the first leg, position opened`; `a sell of PIEVERSE for USDT is a sell for PIEVERSE` |
| Profit counts only tokens with a known cost | `src/actors.ts` | `marks a wallet partial when it sells tokens it was not seen buying, and counts only the known part` |
| A service is not a person | `src/cluster.ts` | `does not link wallets a service funded weeks apart (real case: one Solana funder, 14 wallets, Aug to Oct)` |
| An over-broad tag links nobody | `src/cluster.ts` | `ignores CoinMarketCap's bundle tag when it marks too many holders to be one bundle (real case: 102 holders)` |
| Behaviour alone never makes a group | `src/cluster.ts` | `never groups wallets on behaviour alone (first-block snipers are strangers)` |
| Exchanges link nobody | `src/cluster.ts` | `never links wallets through an exchange wallet` |
| The grouping rules hold on every generated funding graph | `src/cluster.ts` | `never puts a wallet in two groups, never makes a group of one, and ties every member by a strong link` |
| A negative answer is given when it is true | `src/autopsy.ts` | `Dot: lost to the market, not to a hidden seller, and says so` |
| An exit is named only above the share threshold | `src/autopsy.ts` | `does not call it an exit when the group's share of the selling is small` |
| A real exit is told as one, with every member's reason | `src/autopsy.ts` | `IMAGINE on Solana: a real EXIT, the creator and its launch bundle selling into the buyer` |
| A pull does not hide the group that sold into you first | `src/autopsy.ts` | `names both when the pool was emptied and a linked group had also sold into your buys` |
| Liquidity that came back is not a pull | `src/autopsy.ts` | `does not call it emptied when the same wallet puts most of it back into another pool of the coin` |
| Tokens in an emptied pool are not counted at the last price | `src/autopsy.ts` | `FIONA: tokens left in the emptied pool are counted at what it can pay, so the loss is the money put in` |
| The verdict rule holds on every generated pool history | `src/autopsy.ts` | `says PULLED exactly when the creator took out at least the minimum after your first buy and did not put most of it back` |
| A new wallet per coin is still one operator; an exchange funder ties nobody | `src/pullers.ts` | `ties a creator to pulls by other wallets its own funder set up, but never through an exchange wallet` |
| The funder match holds on a real loss | `src/autopsy.ts` | `UOFD on Base: three other creators set up by the same funder had emptied pools the same way` |
| A funder missing from CoinMarketCap is read from the chain, never guessed | `src/funding.ts` | `finds the block a wallet was first funded in and names the sender (EVM)`; `returns nothing for a wallet that was never funded, rather than guessing` |
| Every published census figure is the one rule applied to the committed rows | `src/census-rule.ts` | `are the rule applied to the committed rows: 44 of 65 on Solana and BNB Chain, 11 of 29 on Base` |
| A creator's record is shown before anything trades | `src/watcher.ts` | `warns before anything trades when the coin's creator has emptied pools before` |
| Live pulls raise an alert | `src/watcher.ts` | `HUBLEND: the creator's $104,341 pool withdrawal raises a pool_pull alert as it streams in` |
| A watch cannot drain the plan | `src/watcher.ts` | `stops itself at its credit cap` |
| Replay is faithful, in order | `src/cmc.ts` | `replays a repeated request's answers in the order they were recorded, then holds the last` |
| The key never lands on disk | `src/cmc.ts` | `refuses to keep an answer that contains the API key` |
| No key leaves the machine on the keyless path | `src/cmc.ts` | `sends no key and calls the /public-api surface` |
| Keyless never asks for what the tier refuses | `src/swaps.ts` | `never sends startTime or endTime, and keeps only the swaps inside the window` |
| An agent cannot be handed a URL or a key | `src/mcp.ts` | `no tool can be handed a URL, a key or anything but addresses, a chain, a number or a case id` |
| The bot refuses what the agent tools refuse | `src/bot.ts` | `refuses what the agent tools refuse: a URL for an address, a wrong chain, missing arguments` |
| A public bot cannot drain the plan | `src/bot.ts` | `limits live lookups per chat, so a public bot cannot drain the plan` |
| The bot token is never logged | `src/bot.ts` | `polls getUpdates, answers each message, and never logs the token` |
| The site never serves a file outside itself | `src/server.ts` | `never serves a file outside the built site, however the path is written` |
| A pull is confirmed only if the named wallet signed it | `src/verify.ts` | `Solana: does not confirm when the wallet only appears in the transaction without signing it` |

## CoinMarketCap endpoints and channels used

| Endpoint / channel | Used for |
|---|---|
| `GET /v1/dex/token` | Creator (`crt`), first trade (`fpt`), price, liquidity |
| `GET /v1/dex/tokens/transactions` | Every swap, by window and by maker, with the `lastId` cursor |
| `POST /v1/dex/holders/list` | Top holders with `fundingSource`, `fundingTime` and tags |
| `POST /v1/dex/holders/detail` | The same for one wallet: sellers, pool movers, and a creator's funder |
| `GET /v1/dex/liquidity-change/list` | Who added and removed liquidity, and how much; `tlu`, what the coin's pools hold now; the put-back check |
| `POST /v1/dex/new/list` | The census sample and the launch catcher (`filter` with `minAge`, `maxAge`, `volume`) |
| `POST /v1/dex/tokens/trending/list` | Finding coins trading right now |
| `GET /v1/exchange/assets` | Exchange wallets, so they never link strangers |
| `onchain@transaction` | Live swaps |
| `onchain@liquidity_event` | Live pool adds and removals |
| `onchain@holders_metrics` | Launch-bundle and creator share of supply (`tag_balance`) |
| `onchain@holder_wallet_update` | Per-wallet balance and realised profit (`pnl_stats`) for every linked wallet |
| `https://pro-api.coinmarketcap.com/public-api/…` | The same DEX endpoints with no key: token, swaps (by cursor), liquidity, candles |

Eighteen findings about the live API, keyed and keyless, and what Autopsy does about each, are in [docs/API-FEEDBACK.md](docs/API-FEEDBACK.md).

## Engineering decisions & the traps that taught me something

- **The documented fields were not all there.** The holder-detail schema lists average buy price and realised profit; live answers have neither, and the dev, sniper and insider tags were empty on every coin I checked. So profit is rebuilt from each wallet's own swaps, and the stream's `pnl_stats` fills it in live.
- **The first version put 101 wallets in one group.** CoinMarketCap tagged 102 holders of one coin as launch-bundle buyers, and the tag chained them all together. The bundle tag now links only when it marks 20 or fewer wallets.
- **One funder, 14 wallets, three months.** A Solana wallet had funded 14 holders of one coin and showed up on another coin too. Its fundings were spread from August to October: a service, not a person. "Same funder" now requires the two fundings to be within six hours. The rule still caught a real farm: 94 wallets of AMC funded by one wallet within two seconds, which sold $120,706 in five minutes.
- **The first block is full of strangers.** Grouping first-block buyers made three "linked" groups of 27, 23 and 9 wallets on one launch. Behaviour links now only add evidence inside groups that funding already formed.
- **Lower-casing addresses broke Solana.** The watcher subscribed to lower-cased wallet addresses. EVM does not care; Solana does, and the subscriptions would never have matched. A test caught it.
- **The "biggest pull" is often a launchpad graduation, so every pull is checked rather than assumed.** Every pull Autopsy reports has been read back from the chain: the creator wallet signed it, and the instruction is `RemoveAllLiquidity`, `Withdraw` or a pair `Burn`. 65 of 65.
- **The stream goes quiet.** Coin-level channels can push nothing for long stretches while per-wallet updates keep flowing, and the server drops a connection with no pings after about 50 seconds, without the welcome message the docs describe. The watcher pings from the first second and catches up from the REST swap and liquidity lists whenever the swap channel has been quiet.
- **A live watch asks the same question many times.** Replay used to return the first recorded answer to every repeat. Each repeat now has its own recording and replays in order.
- **A removal on its own row can be a rebalance.** Liquidity removed and put back into another pool within hours looks like a rug if you only read the removal. So every census pull was followed up: none of the 44 wallets put anything back, and the verdict now requires that, with a 70% rule and tests generated over 300 pool histories.
- **The keyless tier is not the keyed API minus the key.** It refuses dated swap queries outright. Walking the cursor from the nearer end of the week gets the same rows; the first keyless ELON run matched the keyed recording figure for figure.
- **The evidence fades on a timer.** The census flagged QUIN, where 3 linked wallets did 70% of the early selling. Three days later, discovery found no group at all: the wallets had sold out and their funding records were gone. That is why the watcher saves holder records while wallets still hold, and why a real `EXIT` can only be caught on a coin that is minutes old.
- **One operator, a new wallet per coin.** On Base, eleven pools were emptied the same way by eleven different creators, so matching on the creator's wallet found nothing. CoinMarketCap gave a funder for four of them; the chain gave the other seven, and all eleven came down to two wallets. The creator's record now matches on the funder too, and an exchange funder never counts.
- **A group shrinks while you watch it.** IMAGINE's group read as the creator and 52 linked wallets on the first autopsy, 46 on the second, and 19 half an hour later, as members sold out and their funding records went with them. The verdict held each time, because the members that were left still made most of the selling.
- **Volume sort was ignored.** The new-coins list accepted `sortBy` on volume and silently ignored it. The census selects with the `filter` object instead, and samples four age bands so it is not only the newest launches.

## What I got wrong, dated and kept

- **23 Nov 2026: the census rule hid a whole pattern.** It counted a coin only with $1,000 of early selling, so it reported 0 of 17 Base coins emptied while 11 had been: the buyers on those coins never got to sell. The rule now counts a coin when buyers put $1,000 in or someone took $1,000 out, it lives in one module (`src/census-rule.ts`) that every surface uses, and `scripts/census-recount.ts` re-applied it to both files. Solana and BNB Chain stayed at 44 of 65; Base became 11 of 29.
- **23 Nov 2026: "bought at 1.0× cheaper than you".** The exit sentence compared entry prices even when the group paid what the buyer paid. The clause now appears only when the group bought at least 1.5 times cheaper.
- **21 Nov 2026: a loss was reported as a gain.** FIONA's buyer put in $1,448 and got nothing back, but the report valued the tokens left over at the last traded price ($1,828) and called it a $379 gain. The pool held $0.0004. Held tokens are now valued at what the pools could pay, capped at half of `tlu`; pinned by `FIONA: tokens left in the emptied pool are counted at what it can pay, so the loss is the money put in`.
- **21 Nov 2026: a test wrote into the real data folder.** The synthetic pull market "learned" its fake creator into `.autopsy/pullers.jsonl`, and the next test file's watcher then saw a known puller. Every test file now gets its own empty data folder (`test/setup.ts`); pinned by `remembers a pull a live autopsy found, once, in the data folder tests are given`.
- **21 Nov 2026: the secret scanner flagged 183 coin addresses.** Census rows store an address in a field named `token`, which the generic API-key rule reads as a credential. The allowance in `.gitleaks.toml` admits only a Solana or EVM address in that field; a made-up key under `api_key` and a non-address under `token` were both checked to still fail.
- **21 Nov 2026: "six minutes" was seven.** The README and a test name said SLOP's creator emptied Artificial six minutes earlier; it was 6 min 40 s. The test now asserts the rounded minutes.

## What's real — the status table

| Item | Status | Proof |
|---|---|---|
| Autopsy on Solana | Real cases, live and replay | `fixtures/apocrycoin`, `fixtures/fiona`, `fixtures/dot`, `fixtures/slop`; `test/replay.test.ts` |
| Autopsy on BNB Chain | Real case | `fixtures/elon`; `test/replay.test.ts` |
| Autopsy on Base | Real cases | `fixtures/basecat`, `fixtures/uofd`; `test/replay.test.ts` |
| Autopsy with no key | Live run, matched the keyed recording | `docs/proof/keyless-elon.txt`; `test/keyless.test.ts` |
| `EXIT` verdict (a group sold into you) | Real case: IMAGINE, 23 Nov 2026. The buyer lost only $13, having sold most of the position; the evidence is the group | `fixtures/imagine`; `test/replay.test.ts`; `docs/proof/exit-hunt-2.txt` |
| A pull and an exit on the same coin | Both named; tested on a synthetic market | `test/verdicts.test.ts`; `docs/proof/exit-hunt.txt` |
| The creator's record, by wallet | From the census; shown in autopsies, watches, the bot and the tools | `data/pullers.json`; `test/surfaces.test.ts`, `test/watcher.test.ts` |
| The creator's record, by funder | Real cases on Base, from CoinMarketCap's record (UOFD) and from the chain (Basecat) | `fixtures/uofd`, `fixtures/basecat`, `data/funders.json`; `test/replay.test.ts`, `test/funding.test.ts` |
| Live watch, all four alert kinds | Real sessions | `fixtures/watch-*`; `test/session.test.ts`, `test/watcher.test.ts` |
| Live autopsy through the HTTP API | Run on the hosted copy, 23 Nov 2026: `PULLED`, 34 calls, 18 credits | `GET /api/autopsy` |
| Live watch through the HTTP API | 45 s on a busy Solana coin: 1,297 messages, 10 subscriptions, 32 credits | `POST /api/watch` |
| Telegram bot | Live; answered real messages on 23 Nov 2026; every command also tested against a fake Telegram | `src/bot.ts`; `test/bot.test.ts` |
| Watch warnings to a fixed chat or a webhook | Tested against a fake endpoint | `src/notify.ts`; `test/surfaces.test.ts` |
| MCP tools | Working over stdio | `docs/proof/mcp-transcript.jsonl`; `test/surfaces.test.ts` |
| Census | 44 of 65 emptied on 20 Nov 2026; 11 of 29 Base coins on 23 Nov 2026; both recounted under the corrected rule | `docs/census/latest.json`, `docs/census/base-2026-11-23.json` |
| On-chain confirmation | 65 of 65 pulls | `docs/proof/verify.txt` |
| Put back afterwards | 0 of 44 | `docs/census/readd-check.json` |
| Hosted deployment | Live on a VPS behind Caddy (HTTPS), the bundled server and the bot under pm2 | https://autopsy.187.127.137.136.sslip.io |

## Attack → test

| The abuse | What answers it |
|---|---|
| A creator funds wallets through an exchange to look unrelated | Exchange-funded wallets are never linked. The creator's own pull is still caught, because the pull is signed by the creator |
| A bot service funds thousands of strangers, making them look like one person | The six-hour funding window; `does not link wallets a service funded weeks apart (real case: one Solana funder, 14 wallets, Aug to Oct)` |
| The insiders sell out so their funding record vanishes | The watcher saves holder records while they still hold (`.autopsy/holders/`), and the autopsy says when evidence is missing instead of guessing |
| A creator launches again under a new name | The record follows the wallet, not the name: SLOP's creator is flagged from Artificial |
| An operator uses a fresh wallet for every coin | The record follows the funder too: UOFD's creator is new, its funder set up three earlier creators who emptied pools |
| The operator's creators sell out so CoinMarketCap forgets who funded them | The funder is read from the chain instead: Basecat's creator holds nothing, and the chain still names `0xb34c…7090` |
| A creator pulls, then puts it back to look clean | The put-back check sees the re-add in any pool of the coin; 70% or more back is a move, not a pull |
| A public deployment gets spammed to burn the API plan | Six autopsies a minute per address, a ten-minute result cache, three live watches at most, and a credit cap per watch (`WATCH_CREDIT_CAP`, default 300) |
| The bot gets spammed for the same reason | Three live lookups per chat every 10 minutes, 40 an hour in total, two watches at once, 30 minutes each |
| A recorded answer is tampered with or invented | The chain check reads every claimed pull from public RPC, independent of CoinMarketCap and of the recordings |
| A prompt tells the agent to fetch a URL or send the key somewhere | No tool takes a URL or a credential; undeclared arguments are refused; addresses are format-checked first |
| A path like `/../.env` is requested from the public site | Requests resolve inside the built site or get the 404 page; six encodings of it are tested |
| The anonymous tier throttles a keyless run | Backs off for 15, 30 and 60 s, skips holder records after a refusal, and says what was left out. A throttled read is never reported as a finding |
| The key reverts to a lower plan before anyone looks | The server retries a refused call on the keyless tier and notes it in the report |

## HTTP API

| Route | Returns |
|---|---|
| `GET /api/health` | Mode (`live`, `keyless` or `replay`), recorded cases and sessions, credits spent |
| `GET /api/autopsy?chain=&token=&wallet=` | A full report. Without a key, a keyless run, one at a time |
| `GET /api/cases`, `GET /api/cases/:id` | The recorded real cases |
| `GET /api/census` | The latest census, the put-back check, and the creators who did it twice |
| `POST /api/watch` `{chain, token, wallet?}` or `{replay: true, session?}` | Starts a live watch or a recorded playback and returns its id |
| `GET /api/watch/:id/stream` | Server-sent events: `snapshot`, `alert`, `ended` |
| `GET /api/watch/sessions` | Recorded live sessions and what happened in each |

## Limitations

- **Seven days.** CoinMarketCap's swap history covers about a week, so older losses get "no trades found".
- **Funding records vanish on exit.** A wallet that sold out has no funding record, so it can only be tied to a group through the creator or a record the watcher saved while it held. The report says how many sellers this affected. For the creator alone, the funder is read from the chain instead; doing that for every seller would cost about 18 seconds of public RPC each, so it is not done.
- **`EXIT` is rare on real coins.** The first hunt (`docs/proof/exit-hunt.txt`, 25 coins, 36 autopsies) found none: 33 of those buyers had also lost the pool to the creator. The second found IMAGINE, and its buyer lost only $13. A real `EXIT` with a large loss is still not on record.
- **A chain lookup reads one hop.** The funder is the wallet that sent the creator its first funds. The two Base funders were checked one hop further and came from different wallets (`0x9e22…0889` on 9 Oct, `0x3959…0454` on 5 Nov), so they are reported as two operators, not one.
- **Top 100 holders.** Holder data comes from the top 100 plus the biggest sellers and pool movers, looked up one by one; small wallets outside those are not checked.
- **Window cap.** The busiest coins can have more than 6,000 swaps around a buy; the report says when it stopped reading.
- **Thresholds are choices.** $200 for a pull, 30% for an exit, six hours for one sitting, 20 for a usable bundle tag. They are constants at the top of `src/autopsy.ts` and `src/cluster.ts`.
- **Keyless runs are slower and see less.** Calls are spaced two seconds apart, holder records are often refused, and there is no live watch, because the stream needs a key.
- **The creator's record is Autopsy's own.** It holds what the census and earlier autopsies confirmed, not every pull on the chain: CoinMarketCap has no "every pool this wallet touched" query (`maker` needs `address`).
- **The liquidity list returns 100 rows.** A coin with more changes is read from its latest 100, and the report says so.

## Security

- The API key lives only in `.env`, is sent only in the `X-CMC_PRO_API_KEY` header, and `src/cmc.ts` refuses to record any answer that contains it. On the hosted copy it sits in a `0600` env file.
- The browser never sees the key; it talks to the server only.
- No wallet connection, no signing, no funds touched. Addresses are read, never controlled.
- The keyless path sends no key header at all, and a test checks it.
- The MCP tools and the bot take only a chain, addresses, a number and a case id; nothing else is accepted.
- The bot token only ever appears inside the request URL to Telegram, and no URL is logged.
- CI scans every commit for secrets with gitleaks; the one allowance is documented in `.gitleaks.toml`.

## Configuration

| Variable | Purpose |
|---|---|
| `CMC_API_KEY` | CoinMarketCap key, Startup plan or above (DEX holder endpoints and WebSocket). Leave it empty to run keyless |
| `CMC_KEYLESS` | `1` to use the keyless tier even with a key set |
| `TELEGRAM_BOT_TOKEN` | The bot (`npm run bot`), and warnings from site and terminal watches |
| `TELEGRAM_CHAT_ID` | Where site and terminal watches send their warnings |
| `WATCH_WEBHOOK_URL` | An `https://` URL that receives each warning as JSON |
| `HOST` | `127.0.0.1` behind a reverse proxy, so only the proxy can set `x-forwarded-for`, which the rate limit reads |
| `PORT` | Server port, default 8790 |
| `WATCH_CREDIT_CAP` | Credits one public live watch may spend before it stops, default 300 |
| `SOLANA_RPC_URL`, `BSC_RPC_URL`, `BASE_RPC_URL` | Public RPC used only by `npm run verify`; working defaults are built in |

## Tech stack

TypeScript on Node 22+. `ws` for the stream, plain `node:http` for the server, esbuild to bundle the server and the bot for deployment, Vitest for tests. The landing page is Next.js 14 (static export) with Tailwind 3 and framer-motion; the dashboard is React 19 with Vite, Tailwind 4, shadcn/ui and Recharts. There is no database: recordings are gzipped JSON, and the census and the creator's record are JSON files.

## Project layout

```
src/
  cmc.ts          REST client: rate spacing, retries, credits, record/replay, keyless
  stream.ts       WebSocket client, recorded playback
  swaps.ts        swap reader (REST and stream), paging
  actors.ts       per-wallet entry and profit
  sources.ts      token, holders, liquidity, exchange wallets, saved holder records
  cluster.ts      who counts as one person
  pullers.ts      the creator's record, by wallet and by funder
  funding.ts      a wallet's first funder, read from the chain
  census-rule.ts  the census rule, used by every surface
  autopsy.ts      the verdict
  discover.ts     groups for a coin (watcher, census)
  watcher.ts      live alert rules
  verify.ts       chain read-back
  notify.ts       Telegram and webhook warnings
  bot.ts          the Telegram bot
  mcp.ts          tools for AI agents (MCP, stdio)
  server.ts       HTTP API + site
  cli.ts          npm run autopsy
  watch.ts        npm run watch
scripts/
  census.ts       the census
  census-recount.ts  re-apply the census rule to a committed census
  base-factory.ts the Base pulls: who funded each creator, each pull read back from Base
  verify.ts       npm run verify
  readd-check.ts  did any pulling wallet put the liquidity back?
  pullers.ts      build data/pullers.json from the confirmed pulls
  check.ts        npm run check: the documents agree with the repository
  exit-hunt.ts    look for a real EXIT on coins young enough that the insiders still hold
  rerecord.ts     re-record every case after a change
  catch-launch.ts record live sessions on coins as they launch
  find-cases.ts, find-victims.ts, victims-of.ts, exit-candidates.ts, active.ts, busiest.ts, capture.ts   finding real cases and live coins
test/             121 tests, see below
fixtures/         8 recorded cases, 3 recorded live sessions
data/             the creator's record, funders read from the chain, the exchange-wallet snapshot
docs/             the rules (SPEC.md), proof, census, API feedback, screenshots
landing/          the landing page (Next.js, static export)
dashboard/        the dashboard (Vite, React, shadcn/ui)
```

## Full command reference

| Command | What it does |
|---|---|
| `npm install` | Install the engine |
| `npm run build:web` | Install and build the landing page and the dashboard |
| `npm start` | Landing page on http://localhost:8790, dashboard on /dashboard/; live with a key, keyless without |
| `npm run start:replay` | The same, recorded cases only, even with a key |
| `npm run autopsy -- <solana\|bsc\|base> <token> <wallet> [--json] [--replay=dir\|--record=dir]` | One autopsy from the terminal |
| `npm run watch -- <chain> <token> [wallet] [--minutes=N] [--record=dir\|--replay=dir]` | A live watch from the terminal |
| `npm run bot` | The Telegram bot (needs `TELEGRAM_BOT_TOKEN`) |
| `npm run mcp` | The MCP server on stdio |
| `npm run census -- [chains=solana,bsc] [coins per chain=60] [hours=2]` | Run the census; `CENSUS_NAME=base-2026-11-23` writes `docs/census/base-2026-11-23.json` and leaves `latest.json` alone |
| `npx tsx scripts/base-factory.ts` | Who funded each creator behind the Base pulls (CoinMarketCap, or the chain), each pull read back from Base |
| `npx tsx scripts/census-recount.ts [file]` | Re-apply the census rule to a committed census, filling in each coin's early buying |
| `npm run verify [-- --no-chain]` | Replay everything; read every pull back from the chain |
| `npx tsx scripts/readd-check.ts` | The put-back check over every census pull (one call per coin) |
| `npm run pullers` | Rebuild `data/pullers.json` from the confirmed pulls |
| `npx tsx scripts/exit-hunt.ts [chain] [coins] [tries]` | Look for a real `EXIT` among coins 15 to 90 minutes old |
| `npm run rerecord [-- case ...]` | Re-record cases against the live API |
| `npx tsx scripts/catch-launch.ts [chain] [coins] [minutes]` | Record live sessions on new launches |
| `npm run build:server`, `npm run build:bot`, `npm run start:prod` | Bundle the server and the bot to `dist/` and run the server with plain Node, as the hosted copy does |
| `npm test`, `npm run test:coverage`, `npm run typecheck` | Tests, tests with the coverage gate, types |
| `npm run check` | Every number, path and test name the documents state matches the repository |

## How it is deployed

The hosted copy runs on a VPS. Caddy terminates HTTPS for `autopsy.187.127.137.136.sslip.io` and proxies to the server on `127.0.0.1:8797`; `HOST=127.0.0.1` keeps the port off the network, so only Caddy can set the `x-forwarded-for` header the rate limit reads. The server and the bot are bundled to plain JavaScript (`npm run build:server`, `npm run build:bot`) and run under pm2 from start scripts, so a restart does no TypeScript compiling. The landing page is a static export and the dashboard a static build, both served by the same process. The key and the bot token live in a `0600` env file on the box. Details are in [ARCHITECTURE.md](ARCHITECTURE.md#how-it-is-deployed).

## Tests

```
$ npm test
 Test Files  12 passed (12)
      Tests  121 passed (121)
```

| File | Tests | Covers |
|---|---|---|
| `test/surfaces.test.ts` | 23 | The creator's record by wallet and by funder, the census rule and its mirrors, the published census figures re-derived from the rows, the MCP server and its boundary, Telegram and webhook warnings, the committed data, settings |
| `test/engine.test.ts` | 21 | Swap reading on real REST rows and real stream pushes, profit, every linking rule (two from real false positives), recording and replay order, retries, the key guard |
| `test/bot.test.ts` | 12 | The bot against a fake Telegram: every command, the refusals, rate limits, watch slots, long polling, the command log, the token never logged |
| `test/watcher.test.ts` | 11 | Subscriptions, every alert kind, duplicates, thresholds, per-wallet profit, the credit cap, the creator's-record warning |
| `test/replay.test.ts` | 10 | The eight real cases end to end, every verdict among them, plus bad input |
| `test/verdicts.test.ts` | 10 | `EXIT` on a synthetic market; pulls, put-backs, a pull and an exit together, pool-capped holdings |
| `test/keyless.test.ts` | 8 | The keyless tier's real limits: no key header, no dated queries, the cursor walk both ways, throttle backoff, the snapshot, a full keyless autopsy |
| `test/server.test.ts` | 8 | The HTTP server started for real: every route, path traversal, SSE playback, body size |
| `test/funding.test.ts` | 7 | A first funder read from a fake chain: the binary search, a wallet that spent everything, a batch sender, never funded, Solana's paging, retries, the kept lookups |
| `test/verify.test.ts` | 6 | The on-chain check on Solana and EVM answers: signer, failure, errors, rate limits |
| `test/properties.test.ts` | 3 | Generated inputs: 2,000 funding graphs, 1,000 shuffles, 300 pool histories |
| `test/session.test.ts` | 2 | Two real live sessions played back through the watcher |

Coverage of the engine (`src/`, without the terminal entry points, the server and the WebSocket client, which `test/server.test.ts` and the recorded sessions run as real processes): 92% of lines, 89% of statements, 78% of branches, gated in `vitest.config.ts`. CI runs the type checks, the tests with the gate, `npm run verify -- --no-chain`, `npm run check`, a request against the bundled server, both site builds, and a gitleaks scan of every commit.

## License

MIT, see [LICENSE](LICENSE).
