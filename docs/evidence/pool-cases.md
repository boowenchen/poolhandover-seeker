# Replay the three handovers

The Android case library uses these frozen mainnet observations. Buy and sell counts cover each pool's trailing hour. The raw files retain the provider URL, retrieval time and full pool addresses. Market data is powered by CoinGecko through GeckoTerminal.

| Case and decision | Outgoing pool · buys / sells | Incoming pool · buys / sells | Observation (UTC) |
| --- | --- | --- | --- |
| LIWO · **CONFIRMED** | [Pump.fun · 0 / 0](../../app/src/data/evidence/liwo-old.json) | [PumpSwap · 9 / 7](../../app/src/data/evidence/liwo-new.json) | 2026-12-09 15:39:22 |
| UBF · **DIFFERENT_MINT** | [PumpSwap · 6,608 / 20](../../app/src/data/evidence/ubf-a.json) | [PumpSwap · 1,068 / 535](../../app/src/data/evidence/ubf-b.json) | 2026-12-09 15:39:22 |
| BONK · **SPLIT_ACTIVE** | [Orca · 95 / 230](../../app/src/data/evidence/bonk-orca.json) | [Meteora · 56 / 20](../../app/src/data/evidence/bonk-meteora.json) | 2026-12-09 16:41:25 |

**LIWO.** The completed Pump.fun curve explicitly names incoming pool `2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV`. Both pool records name mint `ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf`. The launchpad completion time is 2026-12-04 16:00:24 UTC. [Launchpad record](../../app/src/data/evidence/pump-graduation.json)

**UBF.** The outgoing market holds `DCBmg7rht4Nq97Hk9MLwQojaNxBqMN5VP5unYjFapump`. The incoming market holds `GqnGXHfVyQWvCSEmqzAEMyHe8XdPmYJzNMxCYcqFpump`. Both display “UBF / SOL”. The app blocks issuance.

**BONK.** Both markets hold `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`. The two pool records came from one token-pools response. Orca recorded a sale at 16:41:15 UTC and Meteora recorded a purchase at 16:29:03 UTC. The operator keeps watching both venues. [Two dated trades and their signatures](../../app/src/data/evidence/bonk-activity.json)

## Independent chain check

A separate LIWO trade at 15:42:27 UTC matched finalized mainnet slot **479450997**. The replay compares its market signature, slot, UTC block time, mint and target pool against the original `getTransaction` response. It checks that the transaction succeeded, the incoming pool appears in its account keys and the LIWO mint appears in its post-token balances. The response was retrieved on 2026-12-09 at 16:40:36 UTC. [Market row, RPC request and response](../../app/src/data/evidence/liwo-mainnet-transaction.json) · [Solana Explorer](https://explorer.solana.com/tx/57TPyoC6KHvme8U8QrNsWPNHj7Uts2w7WydEJ2xys9ifuhX1aFibbfzNmEQV1vyGxAb5CYgpJ5otFnSTdBrj25aU)

## Reproduce the decisions offline

With the app dependencies installed, run this command from the release source root.

```sh
node app/node_modules/tsx/dist/cli.mjs --test app/tests/cases.test.ts
```

The test loads the same decision function and snapshots used by Android, checks all six pool observations and replays these single-field changes.

| Change | Expected result |
| --- | --- |
| Replace LIWO's declared graduation destination with the UBF incoming pool | AMBIGUOUS |
| Give the second UBF pool the first pool's mint | SPLIT_ACTIVE |
| Replace the second BONK pool's mint with UBF's mint | DIFFERENT_MINT |

A further check gives the quiet LIWO outgoing pool one buy. The status changes to SPLIT_ACTIVE. The operator can sign a hold receipt to keep both venues under watch.
