# CoinMarketCap API: what building Autopsy found

Everything below was found by real calls with a Startup-plan key between 18 and 20 November 2026. Each item says what the documentation or schema says, what the live API did, and what Autopsy does about it.

## What made this project possible

| Capability | Endpoint | Why it mattered |
|---|---|---|
| Funding source per holder | `POST /v1/dex/holders/list` (`fundingSource`, `fundingTime`) | The core evidence. Present on 100 of 100 holders on every Solana coin checked. Funding *time* is what separates a wallet farm (94 wallets funded within 2 seconds) from a service that funds strangers for months. |
| Swaps with the wallet behind each | `GET /v1/dex/tokens/transactions` (`ma`, `tx`, `t0pt`/`t1pt`, `maker` filter, `lastId` cursor) | Rebuilds any wallet's entry price and profit, and everyone's selling in a window, for the last week. |
| Who added and removed liquidity | `GET /v1/dex/liquidity-change/list` (`m`, `tu`, `txn`) | Found the most common way buyers lost money in the census: the creator taking the pool. Every pull in the census was then confirmed on-chain. |
| Creator and first trade | `GET /v1/dex/token` (`crt`, `fpt`) | Names the creator without guessing. |
| Launch-bundle tag | `tags` on holders, `tag_balance` on the stream | Strong evidence when it marks a handful of wallets. |
| The on-chain WebSocket | `onchain@transaction`, `onchain@liquidity_event`, `onchain@holders_metrics`, `onchain@holder_wallet_update` | The live watch. Per-wallet `pnl_stats` gives realised profit for each watched wallet as it trades. |
| Exchange wallets | `GET /v1/exchange/assets` | Keeps exchange hot wallets from linking strangers. |

## Where the live API differed from the documentation

| # | Documented | Live | What Autopsy does |
|---|---|---|---|
| 1 | `POST /v1/dex/holders/detail` schema lists `avgBuyPriceUsd`, `realizedPnl` | Not present in live answers | Computes entry price and profit from the wallet's own swaps; reads realised profit from the stream's `pnl_stats` when watching live. |
| 2 | Holder tags include `tag_dev`, `tag_sniper`, `tag_insider` | Empty on every coin checked, including coins minutes old; `tag_balance` on the stream reports them with `hc: 0` | Uses the creator from `/v1/dex/token` and builds groups from funding evidence instead. |
| 3 | `tag_initial_bundler` marks launch-bundle buyers | On some coins it marks most holders (102 of 100+ on one month-old coin) | Treats the tag as a link only when it marks 20 or fewer wallets. |
| 4 | `POST /v1/dex/new/list` takes `sortBy` | `sortBy` on volume or trade count is accepted and ignored (newest first); `liquidity` and `marketCap` work | Selects with the `filter` object instead (`volume: [{min, type}]`, `minAge`, `maxAge`). |
| 5 | `RangeFilterDto.min` | Must be a string with a `type` (`{"min": "5000", "type": "24h"}`); a number or a bare string gives "Parameter error" | Sends strings. |
| 6 | `GET /v1/k-line/candles` takes `from`/`to` | On Startup any `from`/`to` range answers 403 code 1014 ("exceeds your plan's historical data access limit"), even six hours back; a bare `limit` works | Draws prices from the swaps themselves. |
| 7 | Holder data for a wallet | A wallet that has sold out drops from `holders/detail` entirely, funding source included | The watcher records holders while they still hold (`.autopsy/holders/`), so the evidence outlives the exit. |
| 8 | WebSocket keep-alive: "use `ping_interval_ms` from the welcome message" | No welcome message is sent; a connection without pings is closed after about 50 s (close 1005) | Pings every 10 s from the moment the socket opens. |
| 9 | WebSocket pushes on Solana coin channels | Quiet coins push nothing for long stretches; the per-wallet channel keeps flowing | The watcher reads the REST swap and liquidity lists whenever the swap channel has been quiet for 15 to 20 s, so a quiet stream never hides a sale. |
| 10 | Swap direction | REST rows carry a per-leg position flag (`t0pt: open/close`); stream pushes do not, and direction must be read from `tp` with `tii`/`qi` | One reader handles both (`src/swaps.ts`), tested on real rows from each. |
| 11 | Server errors | Bursts of HTTP 503 and 500 "system is busy" during heavy reads | Retried with backoff and never recorded (`src/cmc.ts`). |

## Small requests

- Return `fundingSource` for past holders too, or keep it for a week after a wallet exits. It is the field that answers "who was that".
- Document the `filter` shapes for the leaderboard endpoints with an example.
- Send the welcome message the docs describe, or document the idle timeout.
