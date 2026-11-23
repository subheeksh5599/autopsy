# Proof

Every claim Autopsy makes, and the file or command that backs it. Nothing here needs a CoinMarketCap key to check.

| Claim | Evidence | Reproduce |
|---|---|---|
| Every recorded loss and live session gives the same answer it gave when recorded | [`verify.txt`](verify.txt), sections 1 and 2 | `npx tsx scripts/verify.ts --no-chain` |
| Every pull Autopsy names was signed by the named wallet, succeeded, and removed liquidity, read from the chain's own public node | [`verify.txt`](verify.txt), the overall line at the end | `npm run verify` |
| None of the census's pulling wallets put the liquidity back afterwards | [`../census/readd-check.json`](../census/readd-check.json), one row per pull with the rows read | `npx tsx scripts/readd-check.ts` (a key; one call per coin) |
| 65 new coins on Solana and BNB Chain read trade by trade, 44 emptied | [`../census/latest.json`](../census/latest.json), every coin with its pull transaction | `npm run census` (a key) |
| Creators who emptied more than one coin | [`../../data/pullers.json`](../../data/pullers.json), built from the census | `npm run pullers` |
| The pull verdict runs with no key at all | [`keyless-elon.txt`](keyless-elon.txt): 27 calls to the keyless `/public-api`, every call traced, same verdict and figures as the keyed recording | `env -u CMC_API_KEY npx tsx src/cli.ts bsc 0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab 0x605c1f229115c7312c286bf9eadaa39ec4b19c84` |
| The agent tools answer the protocol, refuse a URL as an address, and refuse an undeclared argument | [`mcp-transcript.jsonl`](mcp-transcript.jsonl): every message in (`→`) and out (`←`) | `npx tsx src/mcp.ts < requests.jsonl` |
| The rules hold on inputs nobody wrote by hand | `test/properties.test.ts`: 2,000 generated funding graphs, 1,000 shuffles, 300 generated pool histories | `npm test` |
| Why a real `EXIT` is rare | [`exit-hunt.txt`](exit-hunt.txt): 25 coins 15 to 90 minutes old, 36 autopsies on buyers who bought while a linked group sold: 33 `PULLED`, 3 `NO_HIDDEN_SELLER`, 0 `EXIT` | `npx tsx scripts/exit-hunt.ts solana 25 3` (a key; about 1,900 credits) |
| A real `EXIT` | [`exit-hunt-2.txt`](exit-hunt-2.txt): the hunt that found IMAGINE; the case is `fixtures/imagine` | `npx tsx scripts/verify.ts --no-chain` replays it |
| All 11 emptied Base pools trace to two funders | [`../../data/funders.json`](../../data/funders.json): seven first funders read from the chain with the funding transaction; [`../census/base-factory.json`](../census/base-factory.json) gives each creator's funder and where it came from | `npx tsx scripts/base-factory.ts` |
| The published census figures follow from the rows | `test/surfaces.test.ts` re-derives 44 of 65 and 11 of 29 from the committed files with `src/census-rule.ts` | `npx tsx scripts/census-recount.ts latest.json` |
| Base pulls are one operation's, and are on the chain | [`../census/base-factory.json`](../census/base-factory.json): each creator's funder and each pull's on-chain check | `npx tsx scripts/base-factory.ts` (a key; about 5 credits) |
| No secret in any commit | the `secrets` job in `.github/workflows/ci.yml` scans the whole history with gitleaks | `gitleaks git .` |

## Recordings

`fixtures/<case>/*.json.gz` are CoinMarketCap's answers as they came back, one file per request (and per repeat of a request), named by a hash of the request. `fixtures/watch-*/stream.jsonl.gz` are the WebSocket messages of a live session, in order. `src/cmc.ts` refuses to write any answer that contains the API key, and the secret scan checks every commit.
