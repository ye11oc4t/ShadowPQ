import { performance } from "node:perf_hooks";
import { createDemoScenario } from "./scenario.js";
import {
  EnvelopeGuard,
  PQC_IMPLEMENTATION,
  generateFalconKeypair,
  hashEnvelope,
  signEnvelope,
  toFalconWireSignature,
  verifyEnvelope,
} from "./crypto.js";

function timed(action) {
  const started = performance.now();
  const value = action();
  return { value, milliseconds: performance.now() - started };
}

const scenario = createDemoScenario();
const keysResult = timed(() => generateFalconKeypair());
const signatureResult = timed(() =>
  signEnvelope(scenario.compiled.bytes, keysResult.value.secretKey),
);
const digest = hashEnvelope(scenario.compiled.bytes);
const wireSignature = toFalconWireSignature(signatureResult.value);
const verificationResult = timed(() =>
  verifyEnvelope(
    signatureResult.value,
    scenario.compiled.bytes,
    keysResult.value.publicKey,
  ),
);

const integrityChecks = {
  exactIntent: verificationResult.value,
  recipientMutation: verifyEnvelope(
    signatureResult.value,
    scenario.tampered.recipient.bytes,
    keysResult.value.publicKey,
  ),
  amountMutation: verifyEnvelope(
    signatureResult.value,
    scenario.tampered.amount.bytes,
    keysResult.value.publicKey,
  ),
  programMutation: verifyEnvelope(
    signatureResult.value,
    scenario.tampered.program.bytes,
    keysResult.value.publicKey,
  ),
  accountMetaMutation: verifyEnvelope(
    signatureResult.value,
    scenario.tampered.accountMeta.bytes,
    keysResult.value.publicKey,
  ),
};

const guard = new EnvelopeGuard({
  cluster: "devnet",
  gatewayProgramId: scenario.addresses.gatewayProgramId,
  walletPda: scenario.addresses.walletPda,
  currentSlot: scenario.currentSlot,
  expectedNonce: scenario.nonce,
  supportedProgramIds: [scenario.addresses.tokenProgramId],
});
const firstSubmission = guard.verifyAndConsume({
  bytes: scenario.compiled.bytes,
  signature: signatureResult.value,
  publicKey: keysResult.value.publicKey,
});
const replaySubmission = guard.verifyAndConsume({
  bytes: scenario.compiled.bytes,
  signature: signatureResult.value,
  publicKey: keysResult.value.publicKey,
});

const wrongClusterGuard = new EnvelopeGuard({
  cluster: "mainnet-beta",
  gatewayProgramId: scenario.addresses.gatewayProgramId,
  walletPda: scenario.addresses.walletPda,
  currentSlot: scenario.currentSlot,
  expectedNonce: scenario.nonce,
  supportedProgramIds: [scenario.addresses.tokenProgramId],
});
const wrongCluster = wrongClusterGuard.verifyAndConsume({
  bytes: scenario.compiled.bytes,
  signature: signatureResult.value,
  publicKey: keysResult.value.publicKey,
});

const wrongGatewayGuard = new EnvelopeGuard({
  cluster: "devnet",
  gatewayProgramId: scenario.addresses.tokenProgramId,
  walletPda: scenario.addresses.walletPda,
  currentSlot: scenario.currentSlot,
  expectedNonce: scenario.nonce,
  supportedProgramIds: [scenario.addresses.tokenProgramId],
});
const wrongGateway = wrongGatewayGuard.verifyAndConsume({
  bytes: scenario.compiled.bytes,
  signature: signatureResult.value,
  publicKey: keysResult.value.publicKey,
});

const expiredGuard = new EnvelopeGuard({
  cluster: "devnet",
  gatewayProgramId: scenario.addresses.gatewayProgramId,
  walletPda: scenario.addresses.walletPda,
  currentSlot: scenario.expiresAtSlot + 1n,
  expectedNonce: scenario.nonce,
  supportedProgramIds: [scenario.addresses.tokenProgramId],
});
const expired = expiredGuard.verifyAndConsume({
  bytes: scenario.compiled.bytes,
  signature: signatureResult.value,
  publicKey: keysResult.value.publicKey,
});

let unsupportedSigner = "NOT_BLOCKED";
try {
  scenario.compile(scenario.extraSignerInstruction);
} catch (error) {
  unsupportedSigner = error.name + ": " + error.message;
}

const report = {
  scope: "local verifier prototype; no RPC call and no on-chain Gateway execution",
  algorithm: "Falcon-512 over SHA-256(canonical envelope)",
  implementation: PQC_IMPLEMENTATION,
  metrics: {
    keygenMs: Number(keysResult.milliseconds.toFixed(2)),
    signMs: Number(signatureResult.milliseconds.toFixed(2)),
    verifyMs: Number(verificationResult.milliseconds.toFixed(2)),
    publicKeyBytes: keysResult.value.publicKey.length,
    secretKeyBytes: keysResult.value.secretKey.length,
    signatureBytes: signatureResult.value.length,
    wireSignatureBytes: wireSignature.length,
    digestBytes: digest.length,
    envelopeBytes: scenario.compiled.bytes.length,
  },
  assertions: {
    exactIntent: integrityChecks.exactIntent ? "PASS" : "FAIL",
    recipientMutation: integrityChecks.recipientMutation ? "FAIL" : "BLOCK",
    amountMutation: integrityChecks.amountMutation ? "FAIL" : "BLOCK",
    programMutation: integrityChecks.programMutation ? "FAIL" : "BLOCK",
    accountMetaMutation: integrityChecks.accountMetaMutation ? "FAIL" : "BLOCK",
    firstSubmission: firstSubmission.ok ? "PASS" : firstSubmission.reason,
    replay: replaySubmission.ok ? "FAIL" : replaySubmission.reason,
    wrongCluster: wrongCluster.ok ? "FAIL" : wrongCluster.reason,
    wrongGateway: wrongGateway.ok ? "FAIL" : wrongGateway.reason,
    expired: expired.ok ? "FAIL" : expired.reason,
    unsupportedSigner,
  },
};

console.log("ShadowPQ Shield local verifier");
console.log("Scope:", report.scope);
console.table(report.metrics);
console.table(report.assertions);
console.log(JSON.stringify(report, null, 2));
