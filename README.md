<div align="center">

# AUTOPSY

### Paste the meme coin you lost on and your wallet. Autopsy names who took your money, shows the evidence, and links every transaction.

![Tests](https://img.shields.io/badge/tests-40%20passing-2ecc71)
![Offline](https://img.shields.io/badge/replay-no%20key%20needed-2563eb)
![On-chain](https://img.shields.io/badge/pulls%20confirmed%20on--chain-50%2F50-ff4d00)
![Data](https://img.shields.io/badge/data-CoinMarketCap%20DEX%20API%20%2B%20WebSocket-17181b)
![Stack](https://img.shields.io/badge/TypeScript%20·%20Node%20·%20React-14151a)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

**[ The census ↓ ](#the-finding)** · **[ Verify in one command ↓ ](#verify-every-claim-in-one-command)** · **[ API feedback ↗ ](docs/API-FEEDBACK.md)** · **[ Status table ↓ ](#whats-real--the-status-table)**

</div>

Most people who lose money on a new meme coin never find out what happened. They assume bad luck, or "the market". Autopsy reads every trade on the coin from CoinMarketCap's on-chain data and answers the question with names and transactions: the creator emptied the pool 71 seconds after you bought, or 94 wallets funded by one wallet in the same two seconds sold into your buys, or nobody hidden was on the other side and you lost to an ordinary market, which is worth knowing too.

Then it does the part that matters while you still hold: a **live watch** that finds the wallets tied to the creator, follows each of them on CoinMarketCap's on-chain WebSocket, and alerts you the moment they sell or pull liquidity.

```
YOUR LOSS  ≠  BAD LUCK  ≠  PROOF
   the trades say who sold     the funding says who they are     the chain says it happened
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Autopsy (paste coin + wallet) | Working, live and replay | 4 real recorded cases in `fixtures/`, replayed by `test/replay.test.ts` |
| Live watch over the WebSocket | Working | 3 sessions recorded at launch; a creator pull was alerted in each, replayed by `test/session.test.ts` |
| Census of new coins | Run 20 Nov 2026, 65 coins | `docs/census/latest.json`, every coin with its evidence |
| On-chain confirmation of every pull | 50 of 50 confirmed | `npm run verify`, output below |
| Landing page and dashboard (Overview · Autopsy · Real cases · Live watch · Census) | Working locally | `docs/screenshots/` |
| Chains | Solana, BNB Chain, Base | Solana and BNB Chain exercised with real cases; Base wired, not yet exercised on a real case |
| Hosted deployment | Not deployed yet | |

## The 20-second pitch

You bought a coin. It went to zero. Was it you, or was it them?

Autopsy takes the coin and your wallet and returns one sentence a person can read, backed by a timeline and transaction links:

> *You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.*

That sentence is a real case (ELON on BNB Chain, wallet `0x605c…9c84`), and the pull it names is confirmed on-chain: signed by the creator, a liquidity `Burn` on the pair. Across 65 new coins it found the same thing on 68% of them.

## Table of contents

- [The finding](#the-finding)
- [See it in one command](#-see-it-in-one-command)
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
- [What's real — the status table](#whats-real--the-status-table)
- [Attack → test](#attack--test)
- [HTTP API](#http-api)
- [Limitations](#limitations)
- [Security](#security)
- [Configuration](#configuration)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Full command reference](#full-command-reference)
- [Tests](#tests)
- [License](#license)

## The finding

On 20 November 2026 Autopsy read 65 coins that CoinMarketCap listed as new (aged 2 to 48 hours, at least $5,000 of 24h volume, sampled evenly from four age bands; 43 on Solana, 22 on BNB Chain), trade by trade, over their first two hours.

| | |
|---|---|
| **44 of 65 (68%)** | had liquidity pulled by the wallet that created the coin, or wallets tied to it, taking out at least as much as they put in |
| **12 minutes** | median time from launch to that pull. The fastest was 18 seconds |
| **$1,251,556** | taken out of those pools beyond what the same wallets had put in: buyers' money |
| **$20,534** | median taken per pulled coin |
| **3 of 65 (5%)** | where one group of linked wallets did at least 30% of the early selling |
| **50 of 50** | pulls (44 census, 3 cases, 3 live sessions) read back from the chain's own public RPC: signed by the named wallet, succeeded, removed liquidity |

The surprise was which mechanism dominates. Going in, the expected villain was a cluster of insider wallets dumping on buyers. The data says the common case is simpler and faster: the creator seeds the pool, waits a few minutes for buyers, and takes the pool back. Insider dumping exists (one live session caught 94 wallets funded by a single wallet within two seconds selling $120,706 in five minutes) but it is the minority. Autopsy reports whichever one the trades show, including neither.

The full table, with the pull transaction for every coin, is in `docs/census/latest.json` and on the site's Census page. 1,539 CoinMarketCap calls, 976 credits.

## ▶ See it in one command

Replay a recorded real case with no key:

```
$ npx tsx src/cli.ts --replay=fixtures/elon bsc 0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab 0x605c1f229115c7312c286bf9eadaa39ec4b19c84
ELON · PULLED
You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.

you: bought $1,636, sold $103, holding $0, lost $1,533
window: $10,774 sold by 15 wallets
pool: 0xb0adb9166c5c47f7dc2d138631737443e954863b removed $85332 at 08:23:03 (creator)

note: 15 of the biggest sellers had already sold out, and CoinMarketCap keeps no funding record for wallets that hold nothing, so they could only be tied to a group through the creator or a recorded watch.

34 calls, 18 credits
```

Drop `--replay=…` and set `CMC_API_KEY` to run it on any coin and wallet from the last seven days.

## Screenshots

**The landing page.** What Autopsy does, with the census headline and real pulls scrolling past; every figure is built from the committed census.

![Autopsy landing page](docs/screenshots/landing.webp)

**An autopsy.** The ELON case: verdict, the sentence, what it cost the buyer, the price line with the creator's pull marked, and the pull transaction.

![Autopsy of a real ELON loss on BNB Chain](docs/screenshots/autopsy-elon.webp)

**The live watch.** HUBLEND, recorded from the WebSocket as the coin launched and played back: the creator's $104,341 pool withdrawal arrives as an alert with its transaction.

![Live watch alerting on the creator's pool withdrawal](docs/screenshots/watch-hublend.webp)

**The census.** 65 new coins, filterable by emptied or not, every pull linked and marked as confirmed on-chain.

![Census of 65 new coins](docs/screenshots/census.webp)

## Verify every claim in one command

```
$ npm run verify
```

It needs no CoinMarketCap key. It replays every recorded case and live session from the recorded answers, then reads every pull back from Solana's and BNB Chain's public RPC nodes and checks three things: the named wallet signed the transaction, it succeeded, and it removed liquidity. Real output from 20 Nov 2026 (census rows abridged):

```
1. Recorded autopsy cases (replayed, no key)
   apocrycoin   PULLED            33 recorded calls · You weren't unlucky, the pool was emptied. 13 minutes after your first buy, the coin's creator took $814 of liquidity out of the coin's pool. There was little left to sell into.
                on-chain: confirmed · 3CNxnqfBf8… signed by the creator GgU3Wirc… · RemoveAllLiquidity · +4.47 SOL
   dot          NO_HIDDEN_SELLER  53 recorded calls · No linked wallets were selling while you bought. 396 unrelated wallets sold $19,509 in that window.
   elon         PULLED            34 recorded calls · You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.
                on-chain: confirmed · 0x6a3a6132… signed by the creator 0xb0adb9… · Burn (v2 pair)
   fiona        PULLED            40 recorded calls · You weren't unlucky, the pool was emptied. 71 seconds after your first buy, the coin's creator took $86,450 of liquidity out of the pool you were trading in. There was little left to sell into.
                on-chain: confirmed · 5f8edzjMrU… signed by the creator 55i9aNst… · Withdraw · +597.85 SOL

2. Recorded live sessions (played back through the watcher, no key)
   AMC        46923 messages · 3 groups · alerts {"creator_selling":1,"pool_pull":1,"group_selling":4,"bundle_exit":2}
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

all checks passed
```

## What Autopsy is NOT

- **Not a scanner that scores a coin before you buy.** It answers a question about a loss that already happened, and watches a coin you already hold.
- **Not a guess dressed as a verdict.** Every group comes with the reason each wallet is in it, every pull with its transaction, and a negative answer ("no hidden seller") is a normal result. Dot is a recorded real case where that is the answer.
- **Not "these wallets traded together, so they are one person".** Behaviour alone never joins wallets: on a new coin the first block is full of unrelated sniper bots. See [Who counts as one person](#who-counts-as-one-person).
- **Not financial advice, and not a way to get money back.**

## The problem I set out to solve

A buyer who lost money on a launch has three questions: who was on the other side, were they one person, and what did they make. The data to answer all three exists, but it is spread across a coin's swap history, its liquidity history and its holders' funding records, and part of it disappears: CoinMarketCap stops returning a wallet's funding source once the wallet sells out, so the evidence fades exactly when someone goes looking for it.

## What I built

| Piece | What it does | Where |
|---|---|---|
| **Autopsy** | Coin + wallet → verdict, the sentence, the groups and their evidence, pulls, timeline, every transaction linked | `src/autopsy.ts` |
| **Linker** | Decides which wallets count as one person, keeping the reason for each link | `src/cluster.ts` |
| **Live watch** | Subscribes to the coin and to each linked wallet on the WebSocket; alerts on group selling, creator selling, pool pulls and the launch bundle leaving; catches up from REST when the stream is quiet; stops at a credit cap | `src/watcher.ts`, `src/stream.ts` |
| **Census** | Reads every sampled new coin's first hours and measures how it ended | `scripts/census.ts` |
| **Chain check** | Reads each claimed pull back from public RPC and confirms signer, success and removal | `src/verify.ts`, `scripts/verify.ts` |
| **Record / replay** | Every CoinMarketCap answer and stream message can be recorded and replayed with no key, in order | `src/cmc.ts`, `src/stream.ts` |
| **Landing page** | What Autopsy does, with the census numbers and real pulls, built from `docs/census/latest.json` at build time | `landing/` |
| **Dashboard** | Overview, Autopsy, Real cases, Live watch and Census, on the same API, served at `/dashboard/` | `dashboard/` |

## Architecture

```
                 ┌──────────── CoinMarketCap REST ────────────┐      ┌── CoinMarketCap WebSocket ──┐
                 │ token · swaps · holders · liquidity · CEX  │      │ transaction · liquidity_event│
                 └───────────────────┬────────────────────────┘      │ holders_metrics · wallet upd │
                                     │  src/cmc.ts                   └──────────────┬───────────────┘
                                     │  retries · credits · record/replay           │ src/stream.ts
                                     ▼                                              ▼
 coin + wallet ──▶ autopsy.ts ──▶ swaps.ts ─▶ actors.ts            discover.ts ──▶ watcher.ts ──▶ alerts
                        │          (who traded, entry, profit)          │               │
                        ├──▶ sources.ts (holders, funding, pulls)       │               └─ REST catch-up when quiet
                        └──▶ cluster.ts (one person? with reasons) ◀────┘
                                     │
                                     ▼
                         verdict + sentence + evidence ──▶ server.ts ──▶ landing/ (/) + dashboard/ (/dashboard/)
                                     │
                         verify.ts ──┴──▶ Solana / BNB Chain public RPC: signer, success, removal
```

| Module | Responsibility |
|---|---|
| `src/cmc.ts` | The only REST client. Key in a header only; spaces calls for the plan's rate limit even when callers run in parallel; retries 429, 502/503/504 and "system busy"; records each answer, and each repeat of a request in order, for replay; refuses to keep an answer that contains the key |
| `src/swaps.ts` | Reads a swap from the token's side, from either the REST list or a stream push, and pages through history with CoinMarketCap's cursor |
| `src/actors.ts` | Per-wallet buys, sells, average entry and realised profit (average cost), with a `partial` flag when a wallet sold tokens it was not seen buying |
| `src/sources.ts` | Token info (creator, first trade), top holders with funding, holder detail, liquidity changes, exchange wallets, and the watcher's saved holder records |
| `src/cluster.ts` | Links and groups, see below |
| `src/autopsy.ts` | The verdict |
| `src/discover.ts` | Groups for a coin, shared by the watcher |
| `src/watcher.ts` | The live alert rules |
| `src/verify.ts` | Chain read-back |
| `src/server.ts` | HTTP API, SSE for live watches, static site, per-address rate limit, result cache |

## The autopsy, step by step

1. **Your trades.** Every swap by your wallet on the coin in the last seven days (`maker` filter). No buys, or no trades at all, ends here with a plain answer.
2. **Your position.** What you paid, what you got back, what you still hold at today's price, and the difference.
3. **The window.** Every swap on the coin from two minutes before your first buy to two minutes after your last: who sold, and how much.
4. **The launch.** The coin's creator and first trade (`crt`, `fpt`), and the first minute of trading when it is inside the readable week.
5. **Who they are.** Top holders with funding source, funding time and tags; the same for the biggest sellers and every wallet that removed liquidity; plus anything the watcher saved earlier for wallets that have since sold out.
6. **Groups.** The linker joins wallets that are one person, keeping the reason for each link.
7. **The pool.** Every liquidity removal after your first buy, and what the same wallets had put in.
8. **Verdict.** `PULLED` when the creator or a linked group removed at least $200 after you bought; else `EXIT` when one group made at least 30% of the selling while you bought (15% when the creator is in it) and made a profit; else `NO_HIDDEN_SELLER`. Then the sentence, the timeline and the price line, extended to the pull when it came later.

## Who counts as one person

| Link | Strength | Rule |
|---|---|---|
| Same funder, one sitting | strong | Both wallets were first funded by the same wallet **within 6 hours of each other**. A person setting up wallets for a launch funds them in one sitting; a service funds strangers for months |
| Funded by a member | strong | One wallet's funder is another wallet in the set, or the creator |
| Launch bundle | strong | CoinMarketCap tags both as launch-bundle buyers, **only when 20 or fewer holders carry the tag** |
| Creator | strong | The wallet is the coin's creator (`crt`) |
| First block | weak | Both bought in the first block the coin traded |
| Sells in the same blocks | weak | Shared sell blocks, at least 3 and at least half of the quieter wallet's sells |
| Exchange wallets | never | A funder on CoinMarketCap's proof-of-reserves list links nobody |

**Only strong links make a group.** Weak links are shown as extra evidence between wallets that strong links already joined. Each rule came from a real mistake in this project's own data (see the traps below).

## Where the guarantees are enforced

| Guarantee | Module | The test that covers it |
|---|---|---|
| A swap is read in the right direction from either leg, REST or stream | `src/swaps.ts` | `reads a real buy: token on the first leg, position opened`; `a sell of PIEVERSE for USDT is a sell for PIEVERSE` |
| Profit counts only tokens with a known cost | `src/actors.ts` | `marks a wallet partial when it sells tokens it was not seen buying, and counts only the known part` |
| A service is not a person | `src/cluster.ts` | `does not link wallets a service funded weeks apart (real case: one Solana funder, 14 wallets, Aug to Oct)` |
| An over-broad tag links nobody | `src/cluster.ts` | `ignores CoinMarketCap's bundle tag when it marks too many holders to be one bundle (real case: 102 holders)` |
| Behaviour alone never makes a group | `src/cluster.ts` | `never groups wallets on behaviour alone (first-block snipers are strangers)` |
| Exchanges link nobody | `src/cluster.ts` | `never links wallets through an exchange wallet` |
| A negative answer is given when true | `src/autopsy.ts` | `Dot: lost to the market, not to a hidden seller, and says so` |
| An exit is named only above the share threshold | `src/autopsy.ts` | `does not call it an exit when the group's share of the selling is small` |
| Live pulls raise an alert | `src/watcher.ts` | `HUBLEND: the creator's $104,341 pool withdrawal raises a pool_pull alert as it streams in` |
| A watch cannot drain the plan | `src/watcher.ts` | `stops itself at its credit cap` |
| Replay is faithful, in order | `src/cmc.ts` | `replays a repeated request's answers in the order they were recorded, then holds the last` |
| The key never lands on disk | `src/cmc.ts` | `refuses to keep an answer that contains the API key` |

## CoinMarketCap endpoints and channels used

| Endpoint / channel | Used for |
|---|---|
| `GET /v1/dex/token` | Creator (`crt`), first trade (`fpt`), price, liquidity |
| `GET /v1/dex/tokens/transactions` | Every swap, by window and by maker, with the `lastId` cursor |
| `POST /v1/dex/holders/list` | Top holders with `fundingSource`, `fundingTime`, tags |
| `POST /v1/dex/holders/detail` | The same for one wallet (sellers, pool movers) |
| `GET /v1/dex/liquidity-change/list` | Who added and removed liquidity, and how much |
| `POST /v1/dex/new/list` | The census sample and the launch catcher (`filter` with `minAge`, `maxAge`, `volume`) |
| `POST /v1/dex/tokens/trending/list` | Finding coins trading right now |
| `GET /v1/exchange/assets` | Exchange wallets, so they never link strangers |
| `onchain@transaction` | Live swaps |
| `onchain@liquidity_event` | Live pool adds and removals |
| `onchain@holders_metrics` | Launch-bundle and creator share of supply (`tag_balance`) |
| `onchain@holder_wallet_update` | Per-wallet balance and realised profit (`pnl_stats`) for every linked wallet |

Eleven places where the live API differed from its documentation, and what Autopsy does about each, are in [docs/API-FEEDBACK.md](docs/API-FEEDBACK.md).

## Engineering decisions & the traps that taught me something

- **The documented fields were not all there.** The holder-detail schema lists average buy price and realised profit; live answers have neither, and the dev, sniper and insider tags are empty on every coin checked. So profit is rebuilt from each wallet's own swaps, and the stream's `pnl_stats` fills it in live.
- **The first version put 101 wallets in one group.** CoinMarketCap tagged 102 holders of one coin as launch-bundle buyers, and the tag chained everyone together. The bundle tag now links only when it marks 20 or fewer wallets.
- **One funder, 14 wallets, three months.** A Solana wallet had funded 14 holders of one coin and also showed up on another coin. Its fundings were spread from August to October: a service, not a person. "Same funder" now requires the two fundings within six hours. The rule then correctly kept a real farm: 94 wallets of AMC funded by one wallet within two seconds, which sold $120,706 in five minutes.
- **The first block is full of strangers.** Grouping first-block buyers made three groups of 27, 23 and 9 "linked" wallets on one launch. Behaviour links now only add evidence inside groups that funding already formed.
- **Lower-casing addresses broke Solana.** The watcher subscribed to lower-cased wallet addresses. EVM does not care; Solana does, and the subscriptions would never have matched. A test caught it.
- **The "biggest pull" is often a launchpad graduation, so it was checked, not assumed.** Every pull Autopsy reports was read back from the chain: the creator wallet signed it, and the instruction is `RemoveAllLiquidity`, `Withdraw`, or a pair `Burn`. 50 of 50.
- **The stream goes quiet.** Coin-level channels can push nothing for long stretches while per-wallet updates keep flowing, and the server drops a connection with no pings after about 50 seconds without the welcome message the docs describe. The watcher pings from the first second and catches up from the REST swap and liquidity lists whenever the swap channel has been quiet.
- **A live watch asks the same question many times.** Replay used to return the first recorded answer to every repeat. Each repeat now has its own recording and replays in order.
- **Volume sort was ignored.** `sortBy` on volume was accepted and silently ignored by the new-coins list; the census selects with the `filter` object instead and samples four age bands so it is not just the newest launches.

## What's real — the status table

| Item | Status | Proof |
|---|---|---|
| Autopsy on Solana | Real cases, live and replay | `fixtures/apocrycoin`, `fixtures/fiona`, `fixtures/dot`; `test/replay.test.ts` |
| Autopsy on BNB Chain | Real case | `fixtures/elon`; `test/replay.test.ts` |
| Autopsy on Base | Wired, not yet run on a real case | `src/env.ts` |
| `EXIT` verdict (group sold into you) | Logic tested on a synthetic market served through a fake API; no recorded real case yet | `test/verdicts.test.ts` |
| Live watch, all four alert kinds | Real sessions | `fixtures/watch-*`; `test/session.test.ts`, `test/watcher.test.ts` |
| Census | 65 coins, 20 Nov 2026 | `docs/census/latest.json` |
| On-chain confirmation | 50 of 50 pulls | `npm run verify` |
| Live autopsy through the HTTP API | Run on a wallet that was never recorded (a NIGHTS buyer): `PULLED`, 8 credits | `GET /api/autopsy` |
| Live watch through the HTTP API | 45 s on a busy Solana coin: 1,297 messages, 10 subscriptions, 32 credits | `POST /api/watch` |
| Hosted deployment | Not deployed | |

## Attack → test

| The abuse | What answers it |
|---|---|
| A creator funds wallets through an exchange to look unrelated | Exchange-funded wallets are never linked; the creator's own pull is still caught, because the pull is signed by the creator |
| A bot service funds thousands of strangers, making them look like one person | Six-hour funding window; `does not link wallets a service funded weeks apart (real case: one Solana funder, 14 wallets, Aug to Oct)` |
| The insiders sell out so their funding record vanishes | The watcher saves holder records while they still hold (`.autopsy/holders/`); the autopsy says when evidence is missing instead of guessing |
| A public deployment gets spammed to burn the API plan | Six autopsies a minute per address, ten-minute result cache, three live watches at most, a credit cap per watch (`WATCH_CREDIT_CAP`, default 300) |
| A recorded answer is tampered with or invented | The chain check reads every claimed pull from public RPC, independent of CoinMarketCap and of the recordings |

## HTTP API

| Route | Returns |
|---|---|
| `GET /api/health` | Mode (live or replay), recorded cases and sessions, credits spent |
| `GET /api/autopsy?chain=&token=&wallet=` | A full report. Without a key, only recorded cases |
| `GET /api/cases`, `GET /api/cases/:id` | The recorded real cases |
| `GET /api/census` | The latest census |
| `POST /api/watch` `{chain, token, wallet?}` or `{replay: true, session?}` | Starts a live watch or a recorded playback; returns its id |
| `GET /api/watch/:id/stream` | Server-sent events: `snapshot`, `alert`, `ended` |
| `GET /api/watch/sessions` | Recorded live sessions and what happened in each |

## Limitations

- **Seven days.** CoinMarketCap's swap history covers about a week; older losses get "no trades found".
- **Funding records vanish on exit.** A wallet that sold out has no funding record, so it can only be tied to a group through the creator or a record the watcher saved while it held. The report says how many sellers this affected.
- **Coverage of the top 100 holders.** Holder data comes from the top 100 plus the biggest sellers and pool movers looked up one by one; small wallets outside those are not checked.
- **Window cap.** The busiest coins can exceed 6,000 swaps around a buy; the report says when it stopped reading.
- **Thresholds are choices.** $200 for a pull, 30% for an exit, six hours for one sitting, 20 for a usable bundle tag. They are constants at the top of `src/autopsy.ts` and `src/cluster.ts`.
- **Base** is wired but has no recorded real case yet.

## Security

- The API key lives only in `.env`, is sent only in the `X-CMC_PRO_API_KEY` header, and `src/cmc.ts` refuses to record any answer that contains it.
- The browser never sees the key; it talks to the server only.
- No wallet connection, no signing, no funds touched. Addresses are read, never controlled.

## Configuration

| Variable | Purpose |
|---|---|
| `CMC_API_KEY` | CoinMarketCap key, Startup plan or above (DEX holder endpoints and WebSocket) |
| `PORT` | Server port, default 8790 |
| `WATCH_CREDIT_CAP` | Credits one public live watch may spend before it stops, default 300 |
| `SOLANA_RPC_URL`, `BSC_RPC_URL`, `BASE_RPC_URL` | Public RPC used only by `npm run verify`; sensible defaults built in |

## Tech stack

TypeScript on Node 22+, `ws` for the stream, plain `node:http` for the server, React 19 with Vite and Tailwind 4 for the site, Vitest for tests. No database: recordings are gzipped JSON, the census is a JSON file.

## Project layout

```
src/
  cmc.ts          REST client: rate spacing, retries, credits, record/replay
  stream.ts       WebSocket client, recorded playback
  swaps.ts        swap reader (REST and stream), paging
  actors.ts       per-wallet entry and profit
  sources.ts      token, holders, liquidity, exchange wallets, saved holder records
  cluster.ts      who counts as one person
  autopsy.ts      the verdict
  discover.ts     groups for a coin (watcher, census)
  watcher.ts      live alert rules
  verify.ts       chain read-back
  server.ts       HTTP API + site
  cli.ts          npm run autopsy
  watch.ts        npm run watch
scripts/
  census.ts       the census
  verify.ts       npm run verify
  rerecord.ts     re-record every case after a change
  catch-launch.ts record live sessions on coins as they launch
  find-cases.ts, find-victims.ts, active.ts, busiest.ts, capture.ts   finding real cases and live coins
test/             40 tests, see below
fixtures/         4 recorded cases, 3 recorded live sessions
docs/             census, API feedback, screenshots
landing/          the landing page (Next.js, static export)
dashboard/        the dashboard (Vite, React, shadcn/ui)
```

## Full command reference

| Command | What it does |
|---|---|
| `npm install` | Install the engine |
| `npm run build:web` | Install and build the landing page and the dashboard |
| `npm start` | Landing on http://localhost:8790, dashboard on /dashboard/ (live with a key, recorded cases without) |
| `npm run start:replay` | Same, recorded cases only, even with a key |
| `npm run autopsy -- <solana\|bsc\|base> <token> <wallet> [--json] [--replay=dir\|--record=dir]` | One autopsy from the terminal |
| `npm run watch -- <chain> <token> [wallet] [--minutes=N] [--record=dir\|--replay=dir]` | Live watch from the terminal |
| `npm run census -- [chains=solana,bsc] [coins per chain=60] [hours=2]` | Run the census |
| `npm run verify [-- --no-chain]` | Replay everything; read pulls back from the chain |
| `npm run rerecord [-- case ...]` | Re-record cases against the live API |
| `npx tsx scripts/catch-launch.ts [chain] [coins] [minutes]` | Record live sessions on new launches |
| `npm test`, `npm run typecheck` | Tests, types |

## Tests

```
$ npm test
 Test Files  5 passed (5)
      Tests  40 passed (40)
```

| File | Tests | Covers |
|---|---|---|
| `test/engine.test.ts` | 21 | Swap reading on real REST rows and real stream pushes, profit, every linking rule (two from real false positives), recording and replay order, retries, the key guard |
| `test/watcher.test.ts` | 9 | Subscriptions, every alert kind, duplicates, thresholds, per-wallet profit, credit cap |
| `test/replay.test.ts` | 5 | The four real cases end to end, plus bad input |
| `test/verdicts.test.ts` | 3 | The `EXIT` verdict and its threshold on a synthetic market |
| `test/session.test.ts` | 2 | Two real live sessions played back through the watcher |

CI runs type checks, the tests, `npm run verify -- --no-chain` and the site build on every push.

## License

MIT, see [LICENSE](LICENSE).
