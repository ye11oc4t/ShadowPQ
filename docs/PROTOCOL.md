# ShadowPQ authorization protocol v1

Status: local reference protocol. The byte layout and rejection rules below are implemented and tested. On-chain reconstruction is not yet deployed.

## Signing pipeline

```text
Solana-shaped instruction
  -> policy validation
  -> canonical v1 envelope bytes
  -> SHA-256(envelope)
  -> Falcon-512 detached signature
  -> optional 666-byte zero-padded transport field
```

The Falcon signature is over the 32-byte digest, not over a UI summary. The summary is display-only; authorization is determined exclusively by the binary envelope.

## Binary layout

All integers are unsigned and little-endian.

```text
magic               8 bytes   ASCII "SHADOWPQ"
version             u8        1
cluster_len         u16
cluster             UTF-8
gateway_program_id  32 bytes
wallet_pda          32 bytes
nonce               u64
expires_at_slot     u64
instruction_count   u16       exactly 1 in v1 MVP

instruction:
  program_id         32 bytes
  account_count      u16       1..64
  accounts[]:
    pubkey            32 bytes
    flags             u8       bit 0 signer, bit 1 writable
  data_length        u32       0..4096
  data               bytes
```

The whole envelope is capped at 4,096 bytes. Reserved flag bits, trailing bytes, invalid UTF-8, unknown clusters, duplicate account metas, and oversized fields are rejected.

## Compiler profile

The current profile deliberately fails closed:

- one top-level instruction;
- one signer, equal to the configured ShadowPQ PDA;
- target program present in an explicit allowlist;
- target program cannot be the Gateway itself;
- no duplicate account metas;
- supported clusters: `devnet`, `testnet`, `mainnet-beta`, `localnet`;
- `nonce` and `expires_at_slot` must fit `u64`.

This does not claim universal compatibility with arbitrary CPI graphs. A new program profile must define its signer semantics and tests before it is enabled.

## Gateway validation order

The local `EnvelopeGuard` models the intended cheap-to-expensive order:

1. Reject empty or oversized envelopes.
2. Decode and validate the canonical structure.
3. Check cluster, Gateway ID, PDA and expiry.
4. Enforce target allowlist, non-recursion and signer semantics.
5. Verify Falcon-512 over `SHA-256(envelope)`.
6. Reject a consumed or unexpected nonce.
7. Consume the nonce only after every prior check succeeds.

The production program must make signature verification and nonce advancement atomic with CPI execution. A failed CPI must roll back nonce consumption with the transaction.

## Falcon representation

`@noble/post-quantum` emits a variable-length canonical compressed Falcon-512 signature. Current runs are typically around 650 bytes. The `solana-falcon512`/Vector representation reserves 666 bytes and zero-pads the compressed signature. `toFalconWireSignature()` implements only that forward preparation; the local Noble verifier continues to verify the canonical compressed form.

## Vector compatibility boundary

Vector signs its own digest reconstructed from the transaction instruction layout and current Vector nonce. That digest is **not byte-for-byte identical** to `SHA-256(ShadowPQ envelope)` today.

There are two valid Devnet implementation paths:

1. a minimal ShadowPQ Gateway that reconstructs this v1 envelope and calls `solana-falcon512`; or
2. a Vector adapter that converts the reviewed intent into Vector `pre/post` instructions and asks the user to sign Vector's exact digest.

The repository currently implements neither on-chain path and therefore does not claim Vector transaction compatibility. It implements the policy/compiler boundary and the Falcon wire preparation needed to build and test that adapter.

## Stable failure reasons

The local guard returns stable machine-readable reasons including:

- `MALFORMED_ENVELOPE`
- `CLUSTER_BINDING_MISMATCH`
- `GATEWAY_PROGRAM_MISMATCH`
- `WALLET_PDA_MISMATCH`
- `EXPIRED`
- `RECURSIVE_GATEWAY_TARGET`
- `TARGET_PROGRAM_NOT_ALLOWED`
- `UNSUPPORTED_SIGNER_SEMANTICS`
- `INVALID_FALCON_SIGNATURE`
- `NONCE_MISMATCH`
- `REPLAY`

On-chain numeric error codes should be mapped to these names in the client SDK and published with the Devnet evidence.
