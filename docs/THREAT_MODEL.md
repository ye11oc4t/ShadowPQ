# Threat model

## Protected assets

- the Falcon signing key;
- the user's reviewed transaction intent;
- the PDA-controlled Solana assets;
- nonce and expiry state;
- the mapping between a UI summary and canonical bytes.

## In-scope adversaries

- a relayer that changes a recipient, amount, program, account flag or payload;
- replay of a previously valid authorization;
- cross-cluster or cross-Gateway replay;
- a dApp requesting a program or signer graph outside the active policy;
- malformed, oversized or ambiguous envelope encodings;
- an attacker holding an unrelated Ed25519 wallet key.

## Current mitigations

| Threat | Mitigation in this repository |
|---|---|
| Payload mutation | Falcon signature over SHA-256 of canonical bytes |
| Cross-domain replay | cluster, Gateway ID and PDA in the signed envelope |
| Same-domain replay | monotonic nonce and consumed set in the local guard |
| Delayed submission | expiry slot |
| Program substitution | explicit allowlist |
| Signer escalation | exactly one signer equal to the PDA |
| Encoding ambiguity | fixed widths, little-endian integers, length prefixes, strict decoder |
| Recursive Gateway target | compiler and guard rejection |

## Not yet mitigated

- compromise of page JavaScript or the browser process;
- secure persistent Falcon key storage and recovery;
- malicious extension updates or dependency compromise;
- relayer censorship and network availability;
- on-chain compute exhaustion or verifier bugs;
- differences between local and SVM Falcon verification;
- arbitrary DeFi signer/CPI graphs;
- program upgrades after a target is allowlisted;
- privacy leakage from deposit, account, balance or execution graphs;
- quantum attacks against non-signature primitives used elsewhere in the stack.

## Security claims that are intentionally excluded

- “mainnet ready”;
- “audited”;
- “100% compatible with every DeFi program”;
- “zero EOA exposure”;
- “the relayer is trustless in every dimension”;
- “PDA means the whole system is quantum-safe.”

The local proof establishes exact-intent authorization under the tested compiler profile. It does not establish custody, privacy, availability, or on-chain execution safety.
