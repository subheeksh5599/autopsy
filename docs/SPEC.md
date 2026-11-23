# Autopsy: the rules

Every verdict Autopsy gives follows from the rules on this page. Each threshold is a named constant in the source, and each invariant is held by a named test. `npm run check` fails if a test quoted here no longer exists.

## Inputs

A chain (`solana`, `bsc`, `base`), a coin's address, and the wallet that bought it. Addresses are checked against the chain's format before any call is made.

## What is read

| Step | Source | Notes |
|---|---|---|
| The coin | `GET /v1/dex/token` | Creator (`crt`), first trade (`fpt`), price |
| Your trades | `GET /v1/dex/tokens/transactions?maker=` | The last seven days (`HISTORY_MS`) |
| Everything traded while you bought | `GET /v1/dex/tokens/transactions` | From 2 min before your first buy to 2 min after your last (`PAD_MS`) |
| The launch | the same, first minute after `fpt` | Only when the launch is inside the readable week |
| Who funded whom | `POST /v1/dex/holders/list`, `POST /v1/dex/holders/detail` | Top 100 holders, the 20 biggest sellers, every wallet that removed liquidity, plus records a live watch saved earlier |
| The pool | `GET /v1/dex/liquidity-change/list` | Every add and remove on every pool of the coin, and `tlu`, what all its pools hold now |
| Exchanges | `GET /v1/exchange/assets` | Proof-of-reserves wallets of 10 large exchanges; without a key, the committed snapshot in `data/exchange-wallets.json` |
| The creator's past | `data/pullers.json`, `.autopsy/pullers.jsonl` | No call: pulls Autopsy has already confirmed |

## Who counts as one person

| Link | Strength | Rule | Constant |
|---|---|---|---|
| Same funder, one sitting | strong | Both wallets first funded by the same wallet, within 6 hours of each other | `BURST_MS` |
| Funded by a member | strong | A wallet's funder is another wallet in the set, or the creator | |
| Launch bundle | strong | CoinMarketCap tags both as launch-bundle buyers, and at most 20 holders carry the tag | `MAX_BUNDLE` |
| Creator | strong | The creator holds the launch bundle with them | |
| First block | weak | Both bought in the coin's first block | |
| Sells in the same blocks | weak | At least 3 shared sell blocks and at least half of the quieter wallet's sells | |
| Exchange funder | never | A funder on an exchange's proof-of-reserves list links nobody | |

Only strong links form a group. Weak links are kept as extra evidence between wallets that strong links already joined.

## The verdict

Evaluated in this order; the first that holds is the verdict.

| Verdict | When | Constant |
|---|---|---|
| `NOT_FOUND` | The wallet has no trades on the coin in the last seven days | |
| `NO_BUYS` | It only sold | |
| `PULLED` | The creator or a linked group removed at least $200 of liquidity after your first buy, **and** the same wallets did not put 70% or more of it back into any pool of the coin afterwards | `PULL_MIN_USD`, `MOVED_SHARE` |
| `EXIT` | One linked group made at least 30% of the selling while you bought (15% when the creator is in it), and made a profit over the week | `EXIT_SHARE`, `CREATOR_SHARE` |
| `NO_HIDDEN_SELLER` | Otherwise. A normal answer, not a failure | |

When the pulling wallets did put most of it back, the report says so in a note and the verdict falls through to `EXIT` or `NO_HIDDEN_SELLER`: liquidity that moved was not taken.

When `PULLED` holds and the `EXIT` rule holds too, the verdict is `PULLED`, because the pull is what took the money, and the report carries `exitToo` (the group, its share of the selling while you bought, what it sold and made) and adds it to the sentence.

In the `EXIT` sentence, "they bought N× cheaper than you" appears only when the group's average entry was at least 1.5 times below yours.

## Your loss

- **Put in:** the USD value of your buys. **Got back:** the USD value of your sells.
- **Still held:** your remaining tokens at the last traded price, **capped at half of what the coin's pools hold now** (`tlu / 2`). Selling into a pool can never pay more than its quote side, so tokens in an emptied pool are worth about nothing, whatever the last price says.
- **Loss** = put in − got back − still held.

## The census rule

A coin counts when its first hours had at least $1,000 of buying **or** of selling: real money moved. It is **emptied** when the creator or wallets linked to it removed at least $200 of liquidity **and** at least as much as they had put in. The rule is `src/census-rule.ts`; the census, the recount, the record, the agent tools, the landing page and the dashboard all use it, and a test re-derives the published figures from the committed rows. Until 23 Nov 2026 a coin counted only on selling, which hid coins whose buyers never got to sell; `scripts/census-recount.ts` re-applied the corrected rule to both census files. Every emptied coin's pull is then read back from the chain (`scripts/verify.ts`), and each pulling wallet is checked for liquidity put back afterwards (`scripts/readd-check.ts`).

## The creator's record

A pull enters `data/pullers.json` only when the chain confirmed it (signed by the pulling wallet, succeeded, removed liquidity) and the wallets took out at least as much as they put in. Live autopsies add their own confirmed finds to `.autopsy/pullers.jsonl`; replays never write.

A coin's creator is matched two ways (`relatedPulls` in `src/pullers.ts`):

| Match | Rule |
|---|---|
| By wallet | A pull on record was made by the creator's own wallet |
| By funder | A pull on record was made by a different wallet whose funder is the creator's funder. Never when that funder is on the exchange-wallet list, and never the creator itself |

The creator's funder comes from CoinMarketCap's holder record. When there is none (the creator holds nothing of the coin), it comes from the chain (`src/funding.ts`): on Base and BNB Chain, the first block where the wallet had a balance or had sent a transaction, found by binary search over historical `eth_getBalance` and `eth_getTransactionCount`, and the transfer into it in that block (or a batch-sender call carrying its address); on Solana, the oldest signature of the wallet and the SOL transfer in it. Lookups from scripts are committed in `data/funders.json`; a live autopsy keeps its own in `.autopsy/funders.json`, and looks one up only when the record holds funder-linked pulls on that chain. Replays never call out. Checked against CoinMarketCap on the four Base creators it had a record for: the same funder at the same second, all four.

Each match says which it is (`via`), and the site, the bot and the tools word them differently: "this creator has done it before" against "whoever funded this creator has done it before".

## Invariants

| # | Invariant | Held by |
|---|---|---|
| I1 | Every figure in a report is a sum or a ratio of CoinMarketCap rows or chain data; nothing is estimated by a model | `src/autopsy.ts`, and the MCP server returns only tool output: `replays a recorded case with no network, creator history included` |
| I2 | A wallet is in at most one group, a group has at least two wallets, and every member has a strong link | `never puts a wallet in two groups, never makes a group of one, and ties every member by a strong link` (2,000 generated funding graphs) |
| I3 | An exchange never ties two wallets together | `never links wallets through an exchange wallet`; the same property over 2,000 graphs |
| I4 | Grouping does not depend on the order wallets arrive in | `gives the same groups for the same facts, whatever order the wallets arrive in` (1,000 graphs) |
| I5 | `PULLED` exactly when the rule above holds; put in before and put back after never overlap | `says PULLED exactly when the creator took out at least the minimum after your first buy and did not put most of it back` (300 generated pool histories) |
| I6 | What you still hold is never valued above the last price or above half the pools | the same property; `values tokens left in an emptied pool at what the pool could pay, not at the last price` |
| I7 | A replay asks the same questions in the same order and gets the recorded answers | `replays a repeated request's answers in the order they were recorded, then holds the last` |
| I8 | The key never lands in a recording, a log or a keyless request | `refuses to keep an answer that contains the API key`; `sends no key and calls the /public-api surface` |
| I9 | A pull is confirmed only when the named wallet signed it, it succeeded, and it removed liquidity | `Solana: does not confirm when the wallet only appears in the transaction without signing it`; `BNB Chain: a transaction sent by someone else is not the named wallet's pull` |
| I10 | No agent tool accepts a URL, a credential, or any argument it did not declare | `no tool can be handed a URL, a key or anything but addresses, a chain, a number or a case id`; `refuses an extra argument however it is named` |
| I11 | The server never serves a file outside the built site | `never serves a file outside the built site, however the path is written` |
| I12 | Tests never write into the real data folder | `remembers a pull a live autopsy found, once, in the data folder tests are given` |
| I13 | A funder match never goes through an exchange wallet, and a creator's own pull is never counted twice | `ties a creator to pulls by other wallets its own funder set up, but never through an exchange wallet` |
| I14 | The bot accepts exactly what the agent tools accept, and never logs its token | `refuses what the agent tools refuse: a URL for an address, a wrong chain, missing arguments`; `polls getUpdates, answers each message, and never logs the token` |
| I15 | Every published census figure is the rule applied to the committed rows | `are the rule applied to the committed rows: 44 of 65 on Solana and BNB Chain, 11 of 29 on Base` |
| I16 | A funder is read from the chain or reported missing, never guessed | `returns nothing for a wallet that was never funded, rather than guessing` |

## Keyless mode

With no `CMC_API_KEY` (or `CMC_KEYLESS=1`), Autopsy calls `https://pro-api.coinmarketcap.com/public-api` with no key header. Measured on 21 Nov 2026:

| Call | Keyless |
|---|---|
| Token, swaps, liquidity changes, candles | Answer |
| Swaps with `startTime` / `endTime` | Refused (1013, "historical data access"): the window is walked with the `lastId` cursor from the nearer end of the week |
| Holder list and detail | Answer, but throttled within a few calls (1022): after the first refusal they are skipped and the report says so |
| New-coin list, exchange assets | Need a key (1005): the census needs a key; exchange wallets come from the committed snapshot |
| WebSocket | Needs a key: live watches play recordings |

Calls are spaced 2 s apart (`KEYLESS_SPACING_MS`) and a throttle waits 15 s, 30 s, then 60 s.
