import { falcon512 } from "@noble/post-quantum/falcon.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { MAX_ENVELOPE_BYTES, decodeEnvelope } from "./compiler.js";
import { encodeBase58, publicKeyBytes } from "./solana.js";

export const PQC_IMPLEMENTATION = "@noble/post-quantum 0.8.0 / Falcon-512";
export const FALCON512_PUBLIC_KEY_BYTES = 897;
export const FALCON512_SECRET_KEY_BYTES = 1_281;
export const FALCON512_WIRE_SIGNATURE_BYTES = 666;

export function hashEnvelope(bytes) {
  return sha256(Uint8Array.from(bytes));
}

export function generateFalconKeypair(seed) {
  return seed ? falcon512.keygen(seed) : falcon512.keygen();
}

export function signEnvelope(bytes, secretKey, options) {
  return falcon512.sign(hashEnvelope(bytes), secretKey, options);
}

export function verifyEnvelope(signature, bytes, publicKey) {
  return falcon512.verify(signature, hashEnvelope(bytes), publicKey);
}

// solana-falcon512 and Vector reserve a fixed 666-byte signature field.
// Noble emits the canonical compressed form, so the transport layer pads it.
export function toFalconWireSignature(signature) {
  const compressed = Uint8Array.from(signature);
  if (compressed.length > FALCON512_WIRE_SIGNATURE_BYTES) {
    throw new Error("Falcon-512 signature exceeds the 666-byte wire field");
  }
  const wire = new Uint8Array(FALCON512_WIRE_SIGNATURE_BYTES);
  wire.set(compressed);
  return wire;
}

export class EnvelopeGuard {
  constructor({
    cluster,
    gatewayProgramId,
    walletPda,
    currentSlot,
    expectedNonce,
    supportedProgramIds,
  }) {
    if (!Array.isArray(supportedProgramIds) || supportedProgramIds.length === 0) {
      throw new Error("EnvelopeGuard requires a non-empty target-program allowlist");
    }
    this.cluster = cluster;
    this.gatewayProgramId = encodeBase58(publicKeyBytes(gatewayProgramId));
    this.walletPda = encodeBase58(publicKeyBytes(walletPda));
    this.supportedProgramIds = new Set(
      supportedProgramIds.map((id) => encodeBase58(publicKeyBytes(id))),
    );
    this.currentSlot = BigInt(currentSlot);
    this.expectedNonce = BigInt(expectedNonce);
    this.consumed = new Set();
  }

  verifyAndConsume({ bytes, signature, publicKey }) {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_ENVELOPE_BYTES) {
      return { ok: false, reason: "ENVELOPE_SIZE_OUT_OF_RANGE" };
    }

    let envelope;
    try {
      envelope = decodeEnvelope(bytes);
    } catch {
      return { ok: false, reason: "MALFORMED_ENVELOPE" };
    }

    if (envelope.cluster !== this.cluster) {
      return { ok: false, reason: "CLUSTER_BINDING_MISMATCH" };
    }
    if (envelope.gatewayProgramId !== this.gatewayProgramId) {
      return { ok: false, reason: "GATEWAY_PROGRAM_MISMATCH" };
    }
    if (envelope.walletPda !== this.walletPda) {
      return { ok: false, reason: "WALLET_PDA_MISMATCH" };
    }
    if (envelope.expiresAtSlot < this.currentSlot) {
      return { ok: false, reason: "EXPIRED" };
    }

    for (const instruction of envelope.instructions) {
      if (instruction.programId === this.gatewayProgramId) {
        return { ok: false, reason: "RECURSIVE_GATEWAY_TARGET" };
      }
      if (!this.supportedProgramIds.has(instruction.programId)) {
        return { ok: false, reason: "TARGET_PROGRAM_NOT_ALLOWED" };
      }
      const signers = instruction.accounts.filter((account) => account.isSigner);
      if (signers.length !== 1 || signers[0].pubkey !== this.walletPda) {
        return { ok: false, reason: "UNSUPPORTED_SIGNER_SEMANTICS" };
      }
    }

    let validSignature = false;
    try {
      validSignature = verifyEnvelope(signature, bytes, publicKey);
    } catch {
      validSignature = false;
    }
    if (!validSignature) {
      return { ok: false, reason: "INVALID_FALCON_SIGNATURE" };
    }

    const replayKey = [
      envelope.cluster,
      envelope.gatewayProgramId,
      envelope.walletPda,
      envelope.nonce.toString(),
    ].join(":");
    if (this.consumed.has(replayKey)) {
      return { ok: false, reason: "REPLAY" };
    }
    if (envelope.nonce !== this.expectedNonce) {
      return { ok: false, reason: "NONCE_MISMATCH" };
    }

    this.consumed.add(replayKey);
    this.expectedNonce += 1n;
    return { ok: true, reason: "ACCEPTED", envelope };
  }
}
