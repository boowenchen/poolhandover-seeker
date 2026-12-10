import type { PoolCase } from './cases';

// Archived observations. The original pool responses are in evidence/.
export const snapshots: PoolCase[] = [
  {
    "id": "liwo-graduation",
    "title": "Living World",
    "summary": "Pump.fun records the completed LIWO curve and names the replacement PumpSwap pool.",
    "symbol": "LIWO",
    "mint": "ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf",
    "capturedAt": "2026-12-09T15:39:22.248Z",
    "sourceUrl": "https://pump.fun/coin/ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf",
    "source": "GeckoTerminal",
    "provenance": "pump-graduation",
    "old": {
      "address": "CAsEM11Y57qPesDMz5cNZx5WQnfX6VQFcHLFeBEksWVj",
      "mint": "ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf",
      "symbol": "LIWO",
      "name": "LIWO / SOL",
      "dex": "pump-fun",
      "dataTimestamp": "2026-12-09T15:39:22.608Z",
      "reserveUsd": 0.0,
      "buys": 0,
      "sells": 0,
      "volumeUsd": 0.0,
      "latestTradeAt": null,
      "latestTradeSide": null,
      "lastClosedMinuteAt": null,
      "graduation": {
        "completed": true,
        "destination": "2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV",
        "completedAt": "2026-12-04T16:00:24.000Z"
      }
    },
    "next": {
      "address": "2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV",
      "mint": "ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf",
      "symbol": "LIWO",
      "name": "LIWO / SOL",
      "dex": "pumpswap",
      "dataTimestamp": "2026-12-09T15:39:22.248Z",
      "reserveUsd": 13887.9618,
      "buys": 9,
      "sells": 7,
      "volumeUsd": 156.8986344779,
      "latestTradeAt": "2026-12-09T15:29:04.000Z",
      "latestTradeSide": "buy",
      "lastClosedMinuteAt": "2026-12-09T15:29:00.000Z"
    },
    "rpcProof": {
      "slot": 479450997,
      "signature": "57TPyoC6KHvme8U8QrNsWPNHj7Uts2w7WydEJ2xys9ifuhX1aFibbfzNmEQV1vyGxAb5CYgpJ5otFnSTdBrj25aU",
      "mint": "ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf",
      "pool": "2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV",
      "checkedAt": "2026-12-09T16:40:36.046Z"
    }
  },
  {
    "id": "ubf-lookalike",
    "title": "UBF look-alike",
    "summary": "Two PumpSwap markets display UBF / SOL. Their base mints identify different tokens.",
    "symbol": "UBF",
    "mint": "DCBmg7rht4Nq97Hk9MLwQojaNxBqMN5VP5unYjFapump",
    "capturedAt": "2026-12-09T15:39:22.573Z",
    "sourceUrl": "https://www.geckoterminal.com/solana/pools/6AwiVfbCrPLjSwGeFm4ACRbbHAf1nbXNVTssbk6yChFk",
    "source": "GeckoTerminal",
    "provenance": "observed",
    "old": {
      "address": "J7A6wcRiXyA2CDmL9M4xV4NCyARwUuPtWnVGNaToJyZh",
      "mint": "DCBmg7rht4Nq97Hk9MLwQojaNxBqMN5VP5unYjFapump",
      "symbol": "UBF",
      "name": "UBF / SOL",
      "dex": "pumpswap",
      "dataTimestamp": "2026-12-09T15:39:22.573Z",
      "reserveUsd": 703909.2893,
      "buys": 6608,
      "sells": 20,
      "volumeUsd": 4165.3019344361,
      "latestTradeAt": null,
      "latestTradeSide": null,
      "lastClosedMinuteAt": null
    },
    "next": {
      "address": "6AwiVfbCrPLjSwGeFm4ACRbbHAf1nbXNVTssbk6yChFk",
      "mint": "GqnGXHfVyQWvCSEmqzAEMyHe8XdPmYJzNMxCYcqFpump",
      "symbol": "UBF",
      "name": "UBF / SOL",
      "dex": "pumpswap",
      "dataTimestamp": "2026-12-09T15:39:22.626Z",
      "reserveUsd": 1609171.2327,
      "buys": 1068,
      "sells": 535,
      "volumeUsd": 42702.1605148495,
      "latestTradeAt": null,
      "latestTradeSide": null,
      "lastClosedMinuteAt": null
    }
  },
  {
    "id": "bonk-split",
    "title": "BONK split venues",
    "summary": "Orca and Meteora both traded BONK during this hour. The records name no graduation destination.",
    "symbol": "BONK",
    "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    "capturedAt": "2026-12-09T16:41:25.474Z",
    "sourceUrl": "https://www.geckoterminal.com/solana/pools/5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9",
    "source": "GeckoTerminal",
    "provenance": "observed",
    "old": {
      "address": "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9",
      "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      "symbol": "BONK",
      "name": "Bonk / SOL",
      "dex": "orca",
      "dataTimestamp": "2026-12-09T16:41:25.474Z",
      "reserveUsd": 190487.5963,
      "buys": 95,
      "sells": 230,
      "volumeUsd": 5116.4742221497,
      "latestTradeAt": "2026-12-09T16:41:15.000Z",
      "latestTradeSide": "sell",
      "lastClosedMinuteAt": null,
      "graduation": null
    },
    "next": {
      "address": "31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777",
      "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      "symbol": "BONK",
      "name": "Bonk / USDC",
      "dex": "meteora",
      "dataTimestamp": "2026-12-09T16:41:25.474Z",
      "reserveUsd": 187616.2373,
      "buys": 56,
      "sells": 20,
      "volumeUsd": 9432.1743124311,
      "latestTradeAt": "2026-12-09T16:29:03.000Z",
      "latestTradeSide": "buy",
      "lastClosedMinuteAt": null,
      "graduation": null
    }
  }
];
