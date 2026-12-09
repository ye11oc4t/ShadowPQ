<p align="center">
  <img src="./src/assets/shadowpq-logo.svg" width="88" alt="ShadowPQ logo" />
</p>

<h1 align="center">ShadowPQ</h1>

<p align="center">
  Falcon-512 authorization and an exact-intent compatibility layer for Solana.
</p>

<p align="center">
  <a href="https://github.com/ye11oc4t/ShadowPQ/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ye11oc4t/ShadowPQ/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-%3E%3D22-14F195" />
  <img alt="PQC Falcon-512" src="https://img.shields.io/badge/PQC-Falcon--512-9945FF" />
</p>

ShadowPQ converts a Solana-shaped instruction into deterministic bytes, hashes those bytes with SHA-256, and authorizes the digest with a real Falcon-512 signature. A policy guard then checks the network, Gateway program, PDA authority, nonce, expiry, target allowlist, ordered account metas, and instruction data before execution is considered.

한국어 요약: 기존 Solana dApp 요청을 사람이 검토할 수 있는 canonical intent로 고정하고 실제 Falcon-512로 승인한 뒤, Vector 호환 Gateway가 PDA 권한으로 기존 프로그램을 호출하도록 연결하는 기술 프로토타입입니다.

> This repository currently proves the off-chain authorization boundary. It does **not** claim a deployed Gateway, a Devnet transaction, production key storage, or a completed security audit.

## What runs today

| Capability | Status | Evidence |
|---|---:|---|
| Falcon-512 key generation, signing, verification | Working | Browser demo, CLI, tests |
| SHA-256 pre-hash of canonical intent | Working | `src/crypto.js` |
| Deterministic Solana instruction envelope | Working | `src/compiler.js` |
| Recipient, amount, program, account-meta tamper rejection | Working | `test/shadowpq.test.js` |
| Nonce, expiry, cluster, Gateway, PDA and allowlist policy | Working | `EnvelopeGuard` tests |
| Wallet Standard v1 capability probe | Working | `src/wallet-standard.js` |
| 666-byte Falcon SVM wire preparation | Working locally | Wire-size test; no RPC |
| Vector Falcon program submission and PDA CPI | Devnet target | Not yet executed in this repo |

## Architecture

```mermaid
flowchart LR
    D[Existing Solana dApp] --> W[Wallet Standard capability gate]
    W --> C[ShadowPQ intent compiler]
    C --> H[SHA-256 canonical digest]
    H --> F[Falcon-512 signer]
    F --> R[Relayer / fee payer]
    R --> G[ShadowPQ Falcon Gateway]
    G -->|verify + advance nonce| P[PDA-signed CPI]
    P --> S[Existing Solana program]

    R -. cannot rewrite .-> H
```

The relayer supplies transport, a fee payer, and a recent blockhash. It is not the asset authority. Any change to a signed program ID, ordered account, signer/writable bit, instruction payload, nonce, expiry, cluster, Gateway ID, or PDA changes the digest and invalidates the Falcon signature.

## Post-quantum stack

| Layer | Selected implementation | Why |
|---|---|---|
| Browser and Node signer | [`@noble/post-quantum@0.8.0`](https://github.com/paulmillr/noble-post-quantum) | Executable Falcon-512 keygen/sign/verify in JS |
| Canonical pre-hash | [`@noble/hashes@2.5.0`](https://github.com/paulmillr/noble-hashes) | 32-byte SHA-256 digest matches the intended on-chain boundary |
| Wallet capability contract | `@wallet-standard/features@1.1.0` + `@solana/wallet-standard-features@1.5.0` | Explicit chain, feature, and transaction-version detection |
| On-chain verifier target | [`solana-falcon512`](https://github.com/Syndica/solana-falcon512); optional [`Vector`](https://github.com/blueshift-gg/vector) adapter | Direct Gateway verification or exact Vector-digest integration |
| Optional one-time vault profile | WOTS+ / XMSS | Separate stealth-rotation profile; deliberately not mixed into the Falcon MVP |

### Why Falcon-512 for the MVP

- It is a reusable lattice signature, so normal transaction authorization does not require one-time-key rotation state.
- The public key is 897 bytes and Vector reserves a 666-byte wire signature field. Noble produces the canonical compressed signature; `toFalconWireSignature()` zero-pads it for transport.
- Solana verifier paths already exist. ShadowPQ can focus on the missing integration layer: Wallet Standard feature gating, human-readable intent review, canonical compilation, policy, and adversarial proof.

WOTS+ remains useful for a dedicated one-time stealth vault. It is not presented as interchangeable with Falcon: its key-rotation and state-management requirements are a different product profile.

## Quick start

Requirements: Node.js 22 or newer.

```bash
npm ci
npm test
npm run demo
npm run dev
```

Open:

- Landing page: `http://127.0.0.1:5173/`
- Interactive verifier: `http://127.0.0.1:5173/demo.html`

The CLI reports the cryptographic implementation, measured key/signature sizes, timing, and every policy assertion. The web demo creates a new in-memory Falcon key and lets the reviewer mutate the recipient, amount, program, writable bit, or replay the nonce.

## Canonical authorization

The v1 envelope commits to:

```text
SHADOWPQ magic + version
cluster
Gateway program ID
smart-account PDA
nonce + expiry slot
target program ID
ordered account public keys
signer / writable flags
instruction data
```

The compiler currently accepts one allowlisted top-level instruction with exactly one signer equal to the ShadowPQ PDA. Unknown signer graphs, recursive Gateway targets, duplicate account metas, oversized payloads, unsupported clusters, and programs outside the policy are rejected before signing.

See [Protocol](./docs/PROTOCOL.md), [PQC stack](./docs/PQC_STACK.md), [Integration boundary](./docs/INTEGRATION.md), and [Threat model](./docs/THREAT_MODEL.md).

## Solana alignment

- **Wallet Standard:** explicit opt-in and capability detection; no claim that a plugin can silently intercept another wallet.
- **PDA:** persistent asset authority without an EOA private key for the account itself.
- **CPI / `invoke_signed`:** existing programs remain the execution targets.
- **Account model:** PQ identity, nonce, policy and verifier state can be held on-chain.
- **Transaction v1 / ALT:** larger authorization payloads and reduced repeated account-key overhead.
- **Slot semantics:** deterministic authorization expiry.
- **Vector:** existing multi-scheme smart-account primitive used as the intended execution base rather than reinvented.

## ShadowPQ vs existing work

ShadowPQ does not claim to invent Falcon, PDA execution, or post-quantum smart accounts.

- Solana's recovery-key roadmap addresses protocol-level asset recovery.
- `solana-falcon512` provides the low-level on-chain verifier.
- Vector provides digest authorization, nonce progression, PDA authority, and passthrough CPI.
- ShadowPQ focuses on the end-to-end compatibility boundary: feature detection, reviewable intent, deterministic compilation, policy profiles, transport separation, and tamper evidence for existing dApps.

## Repository map

```text
index.html                    technical landing page
demo.html                     interactive Falcon verifier
src/compiler.js               canonical binary envelope
src/crypto.js                 SHA-256 + Falcon-512 + policy guard
src/wallet-standard.js        Wallet Standard capability probe
src/solana.js                 minimal Solana key and SPL transfer encoder
src/scenario.js               deterministic adversarial fixture
test/                         protocol and compatibility tests
docs/                         protocol, PQC, integration, threat model
```

## Security status

This is a hackathon-grade reference implementation. `@noble/post-quantum` is not treated here as an independently audited production key module, the browser demo keeps ephemeral keys in memory, and no real funds should be used. See [SECURITY.md](./SECURITY.md).

## Roadmap

1. Convert a real Wallet Standard transaction request into the canonical compiler input.
2. Deploy a minimal `solana-falcon512` Gateway or implement an exact Vector-digest adapter on Devnet.
3. Publish the program ID, Explorer transaction, serialized byte count, compute units, and failure logs.
4. Add an isolated signer worker and an explicit encrypted key-storage design.
5. Run an external review of the compiler, replay state, relayer protocol, and transaction reconstruction.

## References

- [Wallet Standard Solana extensions](https://github.com/wallet-standard/wallet-standard/blob/master/extensions/solana.md)
- [Vector](https://github.com/blueshift-gg/vector)
- [solana-falcon512](https://github.com/Syndica/solana-falcon512)
- [Solana post-quantum roadmap](https://solana.com/news/solana-is-going-post-quantum)
- [Solana PDA documentation](https://solana.com/docs/core/pda)
- [Solana CPI documentation](https://solana.com/docs/core/cpi)
