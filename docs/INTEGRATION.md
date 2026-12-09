# Solana integration boundary

## Wallet Standard

Wallet Standard is a discovery and feature-negotiation surface between a dApp and a wallet. It does not give ShadowPQ permission to silently intercept Phantom, Backpack, Solflare, or another wallet's signing request.

The implemented `inspectWalletCompatibility()` probe verifies:

- Wallet Standard version `1.0.0`;
- the requested Solana chain;
- `standard:connect`;
- `solana:signAndSendTransaction` or `solana:signTransaction`;
- support for the requested transaction version, including v1.

The integration is explicit opt-in: a dApp or an installed ShadowPQ wallet/extension must present the ShadowPQ account as a selectable authorization path.

## Intended request flow

```text
1. dApp constructs a Solana transaction request.
2. ShadowPQ checks Wallet Standard capabilities.
3. The adapter resolves the message account keys and instructions.
4. The compiler applies a program-specific signer/policy profile.
5. The user reviews the exact recipient, amount, program, accounts and expiry.
6. The isolated Falcon signer authorizes the canonical digest.
7. A relayer supplies fee payment and transport.
8. The on-chain verifier validates the same authorization and advances replay state.
9. The PDA invokes the target program.
```

Steps 1–6 are represented locally. Steps 7–9 require the Devnet milestone.

## Relayer boundary

The relayer may:

- choose whether and when to submit;
- select a fee payer;
- provide a recent blockhash where the selected on-chain scheme permits it;
- fail operationally or censor a request.

The relayer must not be able to change:

- target program;
- ordered account metas;
- signer/writable flags;
- instruction data;
- authorization nonce or expiry;
- Gateway or PDA identity.

Availability is not solved by signature integrity. A production design needs multiple relayers or a self-relay escape path.

## Program profiles

“Works with all DeFi” is not a safe default claim. A profile must specify:

- allowed program IDs and upgrade-authority policy;
- expected signer graph;
- writable accounts and token authority semantics;
- CPI/reentrancy constraints;
- Address Lookup Table handling;
- compute-budget instructions;
- transaction-v1 decoding and re-encoding invariants.

The repository currently implements one deterministic SPL Token Transfer-shaped fixture. Jupiter, Raydium, Kamino, Token-2022 and other protocols require their own fixtures and Devnet evidence.

## Vector integration choice

Vector can provide the on-chain Falcon account and passthrough CPI primitive. ShadowPQ would then own the adapter, review UI, compiler profiles, relayer policy and conformance suite. The adapter must compile the approved request into the exact Vector instruction buffer before signing; the local v1 envelope alone is not a valid Vector authorization.
