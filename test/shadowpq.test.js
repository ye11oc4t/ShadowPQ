import test from "node:test";
import assert from "node:assert/strict";
import { createDemoScenario } from "../src/scenario.js";
import {
  EnvelopeGuard,
  FALCON512_PUBLIC_KEY_BYTES,
  FALCON512_SECRET_KEY_BYTES,
  FALCON512_WIRE_SIGNATURE_BYTES,
  generateFalconKeypair,
  hashEnvelope,
  signEnvelope,
  toFalconWireSignature,
  verifyEnvelope,
} from "../src/crypto.js";
import { decodeEnvelope } from "../src/compiler.js";
import { SYSTEM_PROGRAM_ID, cloneInstruction, deterministicPublicKey } from "../src/solana.js";

test("Falcon authorization binds the exact Solana-shaped intent and policy", () => {
  const scenario = createDemoScenario();
  const seed = Uint8Array.from({ length: 48 }, (_, index) => index + 1);
  const keys = generateFalconKeypair(seed);
  const signature = signEnvelope(scenario.compiled.bytes, keys.secretKey, {
    extraEntropy: false,
  });

  assert.equal(keys.publicKey.length, FALCON512_PUBLIC_KEY_BYTES);
  assert.equal(keys.secretKey.length, FALCON512_SECRET_KEY_BYTES);
  assert.equal(hashEnvelope(scenario.compiled.bytes).length, 32);
  assert.ok(signature.length <= FALCON512_WIRE_SIGNATURE_BYTES);
  assert.equal(toFalconWireSignature(signature).length, FALCON512_WIRE_SIGNATURE_BYTES);

  assert.equal(
    verifyEnvelope(signature, scenario.compiled.bytes, keys.publicKey),
    true,
  );
  assert.equal(
    verifyEnvelope(signature, scenario.tampered.recipient.bytes, keys.publicKey),
    false,
  );
  assert.equal(
    verifyEnvelope(signature, scenario.tampered.amount.bytes, keys.publicKey),
    false,
  );
  assert.equal(
    verifyEnvelope(signature, scenario.tampered.program.bytes, keys.publicKey),
    false,
  );
  assert.equal(
    verifyEnvelope(signature, scenario.tampered.accountMeta.bytes, keys.publicKey),
    false,
  );

  const guard = new EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  assert.equal(
    guard.verifyAndConsume({
      bytes: scenario.compiled.bytes,
      signature,
      publicKey: keys.publicKey,
    }).reason,
    "ACCEPTED",
  );
  assert.equal(
    guard.verifyAndConsume({
      bytes: scenario.compiled.bytes,
      signature,
      publicKey: keys.publicKey,
    }).reason,
    "REPLAY",
  );

  const wrongClusterGuard = new EnvelopeGuard({
    cluster: "mainnet-beta",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  assert.equal(
    wrongClusterGuard.verifyAndConsume({
      bytes: scenario.compiled.bytes,
      signature,
      publicKey: keys.publicKey,
    }).reason,
    "CLUSTER_BINDING_MISMATCH",
  );

  const wrongGatewayGuard = new EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.tokenProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  assert.equal(
    wrongGatewayGuard.verifyAndConsume({
      bytes: scenario.compiled.bytes,
      signature,
      publicKey: keys.publicKey,
    }).reason,
    "GATEWAY_PROGRAM_MISMATCH",
  );

  const expiredGuard = new EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.expiresAtSlot + 1n,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  assert.equal(
    expiredGuard.verifyAndConsume({
      bytes: scenario.compiled.bytes,
      signature,
      publicKey: keys.publicKey,
    }).reason,
    "EXPIRED",
  );

  assert.throws(
    () => scenario.compile(scenario.extraSignerInstruction),
    /Signer semantics are unsupported/,
  );
});

test("canonical envelope round-trips and every sampled byte is signature-bound", () => {
  const scenario = createDemoScenario();
  const keys = generateFalconKeypair(Uint8Array.from({ length: 48 }, (_, index) => 255 - index));
  const signature = signEnvelope(scenario.compiled.bytes, keys.secretKey, { extraEntropy: false });
  const decoded = decodeEnvelope(scenario.compiled.bytes);

  assert.equal(decoded.cluster, "devnet");
  assert.equal(decoded.gatewayProgramId, scenario.addresses.gatewayProgramId);
  assert.equal(decoded.walletPda, scenario.addresses.walletPda);
  assert.equal(decoded.instructions[0].programId, scenario.addresses.tokenProgramId);
  assert.equal(decoded.instructions[0].accounts.length, 3);

  for (let index = 0; index < scenario.compiled.bytes.length; index += 11) {
    const changed = Uint8Array.from(scenario.compiled.bytes);
    changed[index] ^= 0x01;
    assert.equal(verifyEnvelope(signature, changed, keys.publicKey), false, `byte ${index}`);
  }

  assert.throws(
    () => decodeEnvelope(Uint8Array.from([...scenario.compiled.bytes, 0])),
    /Trailing bytes/,
  );
});

test("compiler and Gateway policy fail closed on unsupported semantics", () => {
  const scenario = createDemoScenario();

  const duplicateAccount = cloneInstruction(scenario.instruction);
  duplicateAccount.keys[1].pubkey = duplicateAccount.keys[0].pubkey;
  assert.throws(() => scenario.compile(duplicateAccount), /Duplicate account metas/);

  const recursive = cloneInstruction(scenario.instruction);
  recursive.programId = deterministicPublicKey(131);
  assert.throws(
    () => scenario.compile(recursive, { supportedProgramIds: [recursive.programId] }),
    /Recursive Gateway targets/,
  );

  assert.throws(
    () => scenario.compile(scenario.instruction, { nonce: -1n }),
    /nonce is outside/,
  );

  const keys = generateFalconKeypair(Uint8Array.from({ length: 48 }, (_, index) => index + 9));
  const signature = signEnvelope(scenario.compiled.bytes, keys.secretKey, { extraEntropy: false });
  const wrongWalletGuard = new EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: deterministicPublicKey(201),
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  assert.equal(
    wrongWalletGuard.verifyAndConsume({ bytes: scenario.compiled.bytes, signature, publicKey: keys.publicKey }).reason,
    "WALLET_PDA_MISMATCH",
  );

  const disallowedProgramGuard = new EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [SYSTEM_PROGRAM_ID],
  });
  assert.equal(
    disallowedProgramGuard.verifyAndConsume({ bytes: scenario.compiled.bytes, signature, publicKey: keys.publicKey }).reason,
    "TARGET_PROGRAM_NOT_ALLOWED",
  );

  assert.throws(
    () => new EnvelopeGuard({
      cluster: "devnet",
      gatewayProgramId: scenario.addresses.gatewayProgramId,
      walletPda: scenario.addresses.walletPda,
      currentSlot: scenario.currentSlot,
      expectedNonce: scenario.nonce,
      supportedProgramIds: [],
    }),
    /non-empty target-program allowlist/,
  );
});
