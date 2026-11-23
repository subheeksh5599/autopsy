# Architecture

Autopsy is one TypeScript engine with five front doors: a terminal command, an HTTP server that also serves the landing page and the dashboard, a Telegram bot, an MCP server for AI agents, and a live watcher. Every door calls the same functions, so a verdict cannot differ between them.

```
                    CoinMarketCap REST (keyed /v1, or keyless /public-api)      CoinMarketCap WebSocket
                                         │                                                │
                              src/cmc.ts │ rate spacing · retries · credits               │ src/stream.ts
                                         │ record / replay · key guard                    │ record / playback
                                         ▼                                                ▼
  src/swaps.ts ── src/actors.ts ── src/sources.ts ── src/cluster.ts ── src/pullers.ts    src/discover.ts
  who traded      entry, profit    holders, funding,   who is one        the creator's       groups for a coin
                                   pool changes,       person            record                    │
                                   exchange wallets                                                ▼
                                         │                                                  src/watcher.ts
                                         ▼                                                  live alert rules
                                  src/autopsy.ts  ──  the verdict, the sentence, the evidence       │
                                         │                                                         │
          ┌──────────────┬───────────────┼───────────────┬──────────────┐                ┌─────────┴─────────┐
     src/cli.ts     src/server.ts    src/mcp.ts       src/bot.ts     src/verify.ts      src/notify.ts      src/server.ts SSE
     terminal       HTTP API +       tools for        Telegram       public RPC:        Telegram,          the dashboard's
                    landing/ +       AI agents        commands       signer, success,   webhooks           live page
                    dashboard/       (stdio)                         removal
```

## The engine

| Module | Responsibility | Talks to |
|---|---|---|
| `src/cmc.ts` | The only REST client. Sends the key in a header and nowhere else; spaces calls for the plan's rate limit even when callers run in parallel; retries 429, 5xx and "system busy"; counts credits; records every answer, and every repeat of a request in order, for replay; refuses to record an answer containing the key. With no key it calls the keyless `/public-api` and sends no key header | CoinMarketCap |
| `src/swaps.ts` | Reads a swap from the token's side, from a REST row or a stream push; pages history with the `lastId` cursor. On the keyless tier, which refuses dated queries, it walks the cursor from the nearer end of the week and filters by time itself | `cmc.ts` |
| `src/actors.ts` | Per-wallet buys, sells, average entry and realised profit; flags a wallet `partial` when it sold tokens it was not seen buying | pure |
| `src/sources.ts` | Token facts (creator, first trade), top holders with funding source and time, single-holder lookups, liquidity changes with the coins' total pool liquidity (`tlu`), exchange wallets (live, or the committed snapshot without a key), and holder records the watcher saved while wallets still held | `cmc.ts` |
| `src/cluster.ts` | Decides which wallets are one person from strong links only (same funder within six hours, funded by a member, a small launch bundle, the creator), keeping the reason for every link; exchange funders link nobody | pure |
| `src/pullers.ts` | The creator's record: confirmed pulls from the census and earlier autopsies, matched by the creator's wallet or by the wallet that funded it | `data/pullers.json`, `.autopsy/pullers.jsonl` |
| `src/funding.ts` | A wallet's first funder read from the chain, for creators CoinMarketCap holds no funding record for: binary search over historical balances on EVM, the oldest signature on Solana | public RPC, `data/funders.json`, `.autopsy/funders.json` |
| `src/census-rule.ts` | The census rule (which coins count, which are emptied) and the headline figures, in one place for every surface | pure |
| `src/autopsy.ts` | One loss, end to end: your trades, your position (capped by what the pools can pay), the selling while you bought, groups, pulls and put-backs, the creator's record, the verdict and its sentence, including a group that sold into you before a pull (`exitToo`) | all of the above |
| `src/discover.ts` | The groups for a coin, for the watcher | `sources.ts`, `cluster.ts` |
| `src/watcher.ts` | Live rules over the stream: group selling, creator selling, pool pulls, the launch bundle leaving, a creator with a record, your own trades; catches up from REST when the stream is quiet; stops at a credit cap | `stream.ts`, `discover.ts` |
| `src/verify.ts` | Reads a claimed pull back from Solana, BNB Chain or Base public RPC: the named wallet signed it, it succeeded, it removed liquidity | public RPC |

## The front doors

| Door | File | Boundary |
|---|---|---|
| Terminal | `src/cli.ts`, `src/watch.ts` | Arguments only; `--replay=dir` and `--record=dir` |
| HTTP API, landing page, dashboard | `src/server.ts` | Six autopsies a minute per address, ten-minute result cache, keyless autopsies one at a time, three live watches at once with a credit cap each, request bodies capped, paths resolved inside the built site only. `HOST=127.0.0.1` behind a proxy so only the proxy sets `x-forwarded-for` |
| AI agents | `src/mcp.ts` | JSON-RPC over stdio; four tools with strict schemas; undeclared arguments refused; addresses checked per chain before any call; no tool takes a URL or a credential |
| Telegram | `src/bot.ts` | Every command goes through the MCP tool handler, so it accepts exactly what the agent tools accept. Three live lookups per chat per 10 minutes, 40 an hour across all chats, two live watches at once for 30 minutes each, the token only ever inside request URLs that are never logged |
| Warnings | `src/notify.ts` | Telegram and `https://` webhooks only; a failed delivery never stops a watch; replays never send |

## Data on disk

| Path | What | Committed |
|---|---|---|
| `fixtures/<case>/` | One recorded real loss: `case.json` (chain, coin, wallet, the moment) and every CoinMarketCap answer, gzipped, named by a hash of the request | yes |
| `fixtures/watch-<coin>/` | One recorded live session: the REST answers plus every WebSocket message in order | yes |
| `docs/census/latest.json` | The census: every coin with its pull transaction and the on-chain check | yes |
| `docs/census/base-*.json` | The Base census and the funder check behind its pulls | yes |
| `docs/census/readd-check.json` | Did any pulling wallet put the liquidity back | yes |
| `data/pullers.json` | The creator's record, built by `scripts/pullers.ts` from confirmed pulls only | yes |
| `data/funders.json` | First funders read from the chain by the scripts, so every replay sees the same funder | yes |
| `data/exchange-wallets.json` | Exchange wallets, so a keyless run still never links through an exchange | yes |
| `.autopsy/` | What a running copy learns: pulls found live, holder records saved during watches, watch logs | no |

## Record and replay

Every CoinMarketCap answer passes through `src/cmc.ts`. In record mode it is written to the case folder under a hash of the method, path and parameters; a repeated request gets a numbered file so a replay returns the answers in the order they first came. In replay mode no network is touched: the same code runs on the same answers and must reach the same verdict, which is what `test/replay.test.ts` and `npm run verify -- --no-chain` check. The stream works the same way through `src/stream.ts`.

A recording proves the engine is deterministic, not that the data was real. The chain check closes that: `npm run verify` reads every pull a recording claims back from the chain's own public node, independent of CoinMarketCap and of the recording.

## How it is deployed

The hosted copy runs on a VPS behind Caddy, which terminates HTTPS and proxies to `127.0.0.1:8797`. The server is bundled to plain JavaScript (`npm run build:server`) so the start-up does no TypeScript compiling, and runs under pm2 from a start script. The landing page is a static Next.js export and the dashboard a Vite build; the server serves both. The bot runs beside it as its own pm2 process (`npm run build:bot`, then `node dist/bot.mjs`). The key lives in a `0600` env file on the box and nowhere else.
