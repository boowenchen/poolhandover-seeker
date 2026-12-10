# Seeker Genesis Token controls

PoolHandover's optional badge asks the connected wallet to sign a fresh, five-minute mainnet challenge. The app verifies its Ed25519 signature against the full authorized address before querying that address's finalized Token-2022 holdings. An RPC outage leaves the badge unverified. The share, sign and offline import workflows work independently of the badge.

The app checks a nonzero NFT balance, the mint's Token-2022 program owner, its token group membership, and the metadata pointer. Both extensions must reference the official group `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`. A legitimately held SGT can be frozen. [Solana Mobile verification guide](https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token)

| Frozen control | Finalized holdings at 2026-12-09 16:44:33 UTC | Wallet control proof |
| --- | --- | --- |
| Official example mint `5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj` | At slot 479468408, wallet `D2ehKLUQApN8ZxcANjwuTJC7bk7BMJn2voofXy17tCrs` held one token in account `BLJGXXKnNdZEaXTGqZaaNoZ1UkkbD1dXht8DjVz2eeZV`. Both identity extensions matched. | The same address signed the archived transaction at slot 376604213 on 2025-10-29. Replay extracts its required signer index and verifies the signature over the serialized message. [Mainnet transaction](https://explorer.solana.com/tx/2aTAqH8esmdJU5gh9oe8SxTf3oeeoDY5JraFmfogVSaJqXyho6LT64MwvZJjua7Ursc7RWUFPwf4re5BJ1PHx7di) |
| Fresh test wallet `HmPWWGvdjJtoM7t8KUeFMqdP4YEkPADGaYBaUN7oATj7` | At slot 479468410, the owner query returned zero Token-2022 accounts. | The ephemeral key signed the actual app challenge on the capture date. Replay verifies the detached signature at the recorded verification time. Only public verification material is archived. |

The positive control establishes historical wallet control and a later finalized holding. A holder-operated Seeker signing a fresh application challenge remains a separate device test.

From the project root, after installing the app's development dependencies, replay both results offline.

```sh
node scripts/sgt-controls.cjs
```

[Archived RPC requests, responses and signatures](sgt-controls.json) include the mainnet genesis hash, finalized context slots, the raw base64 transaction and the signed negative challenge. To intentionally recapture the controls, run `node scripts/sgt-controls.cjs --capture`. The capture writes the evidence file only after both results verify.
