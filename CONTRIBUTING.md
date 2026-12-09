# Contributing

Changes to the authorization boundary must include tests.

```bash
npm ci
npm run check
```

For compiler changes, document the byte-level compatibility impact in `docs/PROTOCOL.md`. A layout change requires a new protocol version; do not silently reinterpret v1 bytes.

For a new Solana program profile, include:

- target program and upgrade-authority assumptions;
- signer and writable-account semantics;
- positive fixture;
- recipient/payload/program/account-meta mutations;
- replay, expiry and wrong-cluster cases;
- serialized transaction bytes and compute units when on-chain evidence exists.

Never add real wallet keys or mainnet credentials to fixtures.
