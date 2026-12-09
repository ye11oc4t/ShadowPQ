# Post-quantum implementation stack

ShadowPQ treats the cryptographic scheme, its concrete library, its wire encoding, and its verification location as separate decisions.

## Selected MVP: Falcon-512

| Property | MVP value |
|---|---|
| Scheme | Falcon-512 |
| Mathematical family | lattice-based signature |
| Browser/Node implementation | `@noble/post-quantum@0.8.0` |
| Public key | 897 bytes |
| Secret key in the current library | 1,281 bytes |
| Compressed signature | variable, at most the 666-byte wire field |
| Signed message | 32-byte `SHA-256(canonical envelope)` |
| On-chain target | `solana-falcon512` or a reviewed Vector adapter |

Falcon is selected because it combines reusable keys with a signature size that has an existing Solana verification implementation. This is an engineering choice for the MVP, not a claim that every wallet should use one PQ scheme forever.

## Concrete packages

### `@noble/post-quantum@0.8.0`

Used now in both Node and the browser for:

- `falcon512.keygen()`
- `falcon512.sign()`
- `falcon512.verify()`

The demo generates an ephemeral key in memory and never sends it to an RPC endpoint. The package is not treated as an HSM, audited wallet key store, or production custody boundary.

### `@noble/hashes@2.5.0`

Used now for SHA-256 pre-hashing. A fixed 32-byte digest reduces ambiguity at the verifier boundary and matches the general pre-hash design used by existing Solana smart-account primitives. Domain separation remains in the canonical envelope fields (`SHADOWPQ`, version, cluster, Gateway and PDA).

### `solana-falcon512`

Planned SVM verifier dependency. It is not included as executable Rust code in this repository because there is not yet a Gateway program or Rust toolchain in the project. The first on-chain milestone must pin a reviewed commit, expose the exact program ID, and publish compute-unit and transaction-size evidence.

### Vector

Vector is an existing Solana smart-account primitive with Falcon-512, nonce progression and PDA CPI execution. ShadowPQ does not claim those primitives as inventions. A Vector integration must sign Vector's actual transaction digest; simply padding a ShadowPQ signature to 666 bytes is not enough.

## Why WOTS+ is separate

WOTS+ is attractive for one-time stealth vaults because it relies on hash security. Its operational model is different:

- a key must not be reused;
- state and rotation must survive crashes and concurrent requests;
- change outputs and vault lifecycle become protocol state;
- a backup restore can accidentally resurrect an already-used key.

For that reason, ShadowPQ does not combine WOTS+ rotation and Falcon authorization in one vague “PQC” flow. The current MVP uses Falcon. A WOTS+/XMSS vault would be a separate compiler and policy profile with independent tests.

## Key-management boundary

The current browser demo is intentionally ephemeral. A usable extension needs, at minimum:

1. a signer isolated from page JavaScript (extension worker or equivalent);
2. encrypted-at-rest key material with an explicit unlock ceremony;
3. origin binding and transaction review resistant to UI spoofing;
4. backup, recovery and deletion semantics;
5. side-channel and supply-chain review;
6. deterministic protection against concurrent nonce/key use.

No real assets should be controlled until those properties and the on-chain verifier are independently reviewed.
