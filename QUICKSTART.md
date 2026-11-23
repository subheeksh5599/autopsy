# Check Autopsy in five minutes

No CoinMarketCap account, no API key, no `.env`. Node 22.13 or newer.

```bash
git clone https://github.com/subheeksh5599/autopsy.git && cd autopsy
npm ci
```

## 1. Replay every recorded claim (30 seconds, offline)

```bash
npx tsx scripts/verify.ts --no-chain
```

Replays the eight recorded real losses (Solana, BNB Chain and Base, every verdict among them) and the three live sessions from CoinMarketCap's recorded answers: same requests, same order, same verdicts. Drop `--no-chain` to also read every pull back from the public nodes of Solana, BNB Chain and Base and confirm the named wallet signed it, it succeeded, and it removed liquidity. The output of a full run is committed in [`docs/proof/verify.txt`](docs/proof/verify.txt).

## 2. Run a live autopsy with no key (1 to 2 minutes)

```bash
npx tsx src/cli.ts bsc 0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab 0x605c1f229115c7312c286bf9eadaa39ec4b19c84
```

With no `CMC_API_KEY` set, Autopsy calls CoinMarketCap's keyless `/public-api` and prints every call as it makes it. Expected, from the run committed in [`docs/proof/keyless-elon.txt`](docs/proof/keyless-elon.txt):

```
keyless: CoinMarketCap's anonymous /public-api, no key sent (calls are spaced 2 s apart)
  200 GET /v1/dex/token · 16713 ms · 1 credit
  200 GET /v1/dex/tokens/transactions · 2035 ms · 1 credit
  200 GET /v1/dex/tokens/transactions · 1831 ms · 1 credit
  …
ELON · PULLED
You weren't unlucky, the pool was emptied. 7 minutes after your first buy, the coin's creator took $85,332 of liquidity out of the pool you were trading in, $57,460 more than it had put in. There was little left to sell into.
```

The first call in that run took 16.7 s because the anonymous tier, which is shared per IP, made it wait once. If it is busy, Autopsy waits 15 s, 30 s, then 60 s and says so; holder records may be refused, in which case the report says what that left out. Pool pulls are read in full either way. A key in `.env` makes it faster and adds the live watch.

Any coin and wallet from the last seven days works: `npx tsx src/cli.ts <solana|bsc|base> <coin> <wallet>`.

## 3. Open the site (1 minute)

```bash
npm run build:web
npm start
```

http://localhost:8790 is the landing page; http://localhost:8790/dashboard/ is the app. With no key the server runs live autopsies on the keyless tier and plays the recorded watches. Things to open:

- **Real cases → SLOP.** The creator emptied the pool six minutes after the buyer got in, and the red card at the top shows it had emptied another coin's pool seven minutes before that.
- **Real cases → UOFD.** A Base loss where the creator is a fresh wallet; the red card names three other coins emptied by creators the same wallet funded.
- **Real cases → IMAGINE.** A real `EXIT`: no pull, but the creator and 19 linked wallets, most of them its launch bundle, made 65% of the selling while this buyer bought.
- **Real cases → Dot.** The honest negative: 396 unrelated sellers, no hidden seller. Scroll to the wallet map.
- **Live watch → HUBLEND.** A stream recorded as the coin launched, played back: the creator's $104,341 pull arrives as an alert.
- **Census.** 65 new coins, 44 emptied, each pull confirmed on-chain, none put back.

## 4. Ask an AI agent (1 minute)

```bash
claude mcp add autopsy -- npx tsx "$PWD/src/mcp.ts"
```

Then ask *"has wallet B4FdybSLQhrNhHGwDkza4uwxWgXS7x1AzN47AumAzaTW emptied any coin pools on Solana?"*. Four tools, Node's standard library only, no key needed: `who_took_my_money`, `creator_track_record`, `rug_census`, `recorded_case`. The raw protocol exchange is in [`docs/proof/mcp-transcript.jsonl`](docs/proof/mcp-transcript.jsonl).

## 5. Ask the Telegram bot (1 minute)

Message [@autopsy567_bot](https://t.me/autopsy567_bot): `/case slop`, `/case uofd`, `/census`, or `/check <chain> <coin> <wallet>` on a loss of your own. To run your own copy, put a bot token from @BotFather in `.env` as `TELEGRAM_BOT_TOKEN` and run `npm run bot`.

## 6. Run the tests (10 seconds)

```bash
npm test
```

Every rule they hold is listed in [`docs/SPEC.md`](docs/SPEC.md).
