# PoolHandover

PoolHandover reads public mainnet market data and signs off-chain messages through a devnet wallet session, so operators need no SOL and pay no transaction fee. Share two pool addresses, decide whether trading has moved, and give the next operator an independently verifiable receipt. The receiver can check the original two pools, observation time and signer in airplane mode.

[Download the signed APK (v1.2.0)](https://github.com/boowenchen/poolhandover-seeker/releases/download/v1.2.0/PoolHandover.apk) · [SHA-256](https://github.com/boowenchen/poolhandover-seeker/releases/download/v1.2.0/SHA256SUMS) · [Watch the English demo (MP4)](https://github.com/boowenchen/poolhandover-seeker/releases/download/v1.2.0/PoolHandover.mp4) · [Live CoinGecko Proxy Worker](https://poolhandover-api.sidecoo-b20-guard-worker.workers.dev/pools/2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV) · [Demo transcript](DEMO-SCRIPT.md)

## Try it on Android

Install the APK on Android 7.0 or later. The review build supports arm64 and x86-64. A Seeker or an ordinary Android device can complete a handover. An MWA-compatible wallet is needed only to issue a receipt or check your own optional Seeker badge. For an emulator, install Solana Mobile’s official Fake Wallet.

```sh
npx --yes solana-mobile@0.6.0 device install fakewallet
adb install PoolHandover.apk
```

1. Share the following text from another app. Choose **PoolHandover** in the system chooser. The first address is the outgoing LIWO curve, the second is its incoming PumpSwap pool. A single mint also opens the comparison. For an unfamiliar mint the app fills the tracker and looks up its venues.

   ```text
   CAsEM11Y57qPesDMz5cNZx5WQnfX6VQFcHLFeBEksWVj
   2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV
   ```

2. In **Compare**, inspect the source, timestamp and incoming address. Then open **Cases** and try the other two observations.

   | Observation | Captured evidence | Available action |
   | --- | --- | --- |
   | LIWO · **CONFIRMED** | The completed Pump.fun curve names the selected PumpSwap pool. The captured hour has 0 buys / 0 sells on the curve and 9 / 7 on PumpSwap. | Sign the handover |
   | UBF · **DIFFERENT_MINT** | Both venues display UBF / SOL. Their full token mints differ. | Hold the handover |
   | BONK · **SPLIT_ACTIVE** | Orca records 95 / 230 and Meteora records 56 / 20 for the same BONK mint. Both venues traded. | Sign a hold receipt and watch both venues |

3. Return to **Compare (LIWO case) → Review handover → Connect wallet & sign**. Approve the devnet message in the external wallet to save a receipt. Decline a second request and check that the journal count stays the same. No funds are required.
4. In **Journal**, choose **Copy compact receipt** or **Share JSON**. Give the exported text or JSON file to a colleague. For a file, use **Journal → Import receipt → Open receipt file** and select it from Downloads. On a fresh install, turn airplane mode on and Wi-Fi off. Open **Journal → Import receipt → Paste & verify**, or share the exported text into the app and tap **Verify receipt**. A valid import shows **VERIFIED HANDOVER FROM** and the full signing public key.
5. Change one character in a pool address in the exported JSON. Import the altered text to see **TAMPERED / SIGNATURE INVALID**. The journal count stays the same. An expired authentic receipt still verifies and displays its expiry.
6. Choose **Cases → Add home-screen widget**. The launcher shows the watched venues, decision and UTC observation time. Tap the widget to reopen that pair.

For a reproducible first share using ADB, run this from a device with the review APK installed.

```sh
adb shell am start -a android.intent.action.SEND -t text/plain -p app.poolhandover.mobile --es android.intent.extra.TEXT ETbrpFUqjykqjwCBbHV5uu1dKzfzABJDj3zv4cJ1iEJf
```

## Review screens

| Android share → LIWO | UBF mint mismatch | Before wallet approval | Receiving operator in airplane mode |
| --- | --- | --- | --- |
| <img src="docs/screenshots/01-comparison.png" width="205" alt="LIWO graduation and two pools"> | <img src="docs/screenshots/02-mint-mismatch.png" width="205" alt="UBF mint mismatch"> | <img src="docs/screenshots/03-receipt-review.png" width="205" alt="Pools and evidence digest bound to the message"> | <img src="docs/screenshots/04-journal.png" width="205" alt="Offline verification and signer"> |

## Evidence and connectivity

**Offline Snapshot** identifies an archived case or the last saved observation. **Refresh pair** fetches a new observation. **Live Backend** appears after a successful fetch. When Android loses its network the app switches to **Offline Snapshot** immediately. The journal always uses local receipts. A failed refresh keeps the saved values and holds new issuance across a restart until a successful refresh or an explicit return to a reference case.

The app reads `EXPO_PUBLIC_API_URL` at build time. Set it to your deployed HTTPS Worker origin, or enter the origin in **Cases → Market data backend**. With a blank origin the archive opens immediately, and requested live reads use the public GeckoTerminal HTTPS API. The market screen attributes CoinGecko and distinguishes the capture time from trade and candle times. [Environment example](.env.example)

The Worker and Node backend share four read routes backed by CoinGecko’s Solana on-chain API (deployed live at `https://poolhandover-api.sidecoo-b20-guard-worker.workers.dev`, verified HTTP 200 on all four routes at `2026-12-11T14:14:04Z` with `"source":"coingecko-demo"` and `"attribution":"Powered by CoinGecko"`). `/tokens/{mint}/pools` lists venues. `/pools/{pool}` provides token identity, launchpad destination and hourly activity. `/pools/{pool}/trades` checks trade direction. `/pools/{pool}/ohlcv/minute` provides the last closed minute. Your CoinGecko Demo or Analyst key belongs on the server (`wrangler secret put COINGECKO_API_KEY`). The unkeyed server reads GeckoTerminal. A configured server failure is surfaced to the operator. [Live LIWO pool read](https://poolhandover-api.sidecoo-b20-guard-worker.workers.dev/pools/2Z9G1QrDk6dhgUdgAP7gPfK8FkdWfYb9rVn1WEE8GBCV) · [Worker](backend/worker.mjs) · [CoinGecko pool documentation](https://docs.coingecko.com/reference/pool-address)

All six pool observations and the expected results of three single-field changes are included. A separate LIWO trade matches the incoming pool and mint at finalized mainnet slot **479450997**. [Replay the market evidence](docs/evidence/pool-cases.md)

## Signatures and Seeker badge

The Android app derives from Solana Mobile’s official Expo Web3.js starter. The external wallet authorizes a devnet session and signs an off-chain Ed25519 message. The message binds the full signer, three addresses, decision, SHA-512 of the snapshot, observation time, nonce, issue time and expiry. The portable format carries that exact snapshot and signature. A receipt is current for 30 minutes from signing. Its authenticity remains checkable thereafter. [Template license](app/TEMPLATE-LICENSE) · [MWA specification](https://solana-mobile.github.io/mobile-wallet-adapter/spec/spec.html)

**Cases → Check Seeker badge** asks the connected mainnet wallet to sign a separate short-lived challenge. Only after local signature verification does the app check finalized Token-2022 holdings, official group membership and metadata pointer. Both controls, their RPC responses and wallet-control evidence are available for independent replay. [SGT controls and scope](docs/evidence/sgt-controls.md)

## Built after December 1, 2026

- Receive a mint or pair of pool addresses through Android sharing.
- Compare three archived mainnet cases and inspect the named migration destination.
- Sign a confirmed handover or a hold decision with MWA. A mint mismatch blocks signing.
- Exchange compact messages or JSON files between operators and verify offline.
- Watch the selected pair in a launcher widget and receive a local notification when its decision changes. Superseded receipts stay in the journal with the original signature.
- Check a Seeker badge with a separate wallet challenge and finalized Token-2022 holdings.

## Independent verification

The receipt verifier uses only Node’s standard library. It checks the Ed25519 signature, snapshot digest, decision, both pools and validity interval. Run from the unpacked review kit. Each altered control returns exit code 1. One changes the last character of the incoming pool address. The other changes one digit of the signing time.

```sh
node scripts/verify-handover.cjs docs/evidence/device/operator-a.json
node scripts/verify-handover.cjs docs/evidence/device/operator-b.json
node scripts/verify-handover.cjs docs/evidence/device/tampered-one-character.json
node scripts/verify-handover.cjs docs/evidence/device/tampered-timestamp.json
```

Use Node 24 and npm for the app and backend. The Gradle release uses JDK 17, the Android SDK, NDK and CMake.

```sh
cd backend
npm ci
npm test
npm run check
cd ../app
npm ci --include=dev
npm run typecheck
npm test
npm run prebuild:android
cd ..
node scripts/sgt-controls.cjs
python scripts/verify-apk.py dist/PoolHandover.apk
```

Expo prebuild installs the Kotlin share receiver, Widget provider and native bridge from this repository’s plugin. The GitHub Actions job builds both ABIs, verifies the signed APK and can attach it to a release. Set the repository variable `EXPO_PUBLIC_API_URL` to select the published Worker. Release 1.2.0 and subsequent updates use the certificate pinned in `app/scripts/release-cert.sha256`. The Windows builder reads `PH_RELEASE_KEYSTORE` and `PH_RELEASE_PASSWORD_FILE` (current-user DPAPI). CI requires the four Android signing secrets listed in the workflow. [Build workflow](.github/workflows/build-apk.yml) · [Windows build script](app/scripts/build-review.ps1) · [Device evidence](docs/evidence/acceptance.json)
