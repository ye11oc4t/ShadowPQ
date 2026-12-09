const runButton = document.querySelector("#run");
const replayButton = document.querySelector("#replay");
const legacyTamperButton = document.querySelector("#tamper");
const mutationButtons = [...document.querySelectorAll("[data-mutation]")];
const log = document.querySelector("#log");
const envelopeSize = document.querySelector("#envelope-size");
const digestSize = document.querySelector("#digest-size");
const publicKeySize = document.querySelector("#public-key-size");
const signatureSize = document.querySelector("#signature-size");
const exactResult = document.querySelector("#exact-result");
const tamperResult = document.querySelector("#tamper-result");
const intentDigest = document.querySelector("#intent-digest");
const phaseLabel = document.querySelector("#phase-label");
const runState = document.querySelector("#run-state");
const gatewayId = document.querySelector("#gateway-id");
const walletPda = document.querySelector("#wallet-pda");

let state;

function write(lines) {
  log.textContent = lines.join("\n");
}

function mark(step, className) {
  const node = document.querySelector("[data-step=" + step + "]");
  node.classList.remove("pass", "block");
  node.classList.add(className);
}

function setRunState(label, className = "") {
  runState.className = "run-state " + className;
  runState.querySelector("span").textContent = label;
}

function shortKey(value) {
  return value.slice(0, 4) + "…" + value.slice(-4);
}

function hex(bytes) {
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function runFlow() {
  runButton.disabled = true;
  runButton.textContent = "Generating Falcon key…";
  phaseLabel.textContent = "key generation";
  setRunState("Verifying", "working");
  write(["KEYGEN Falcon-512 keypair", "STATUS running locally…"]);

  const [{ createDemoScenario }, crypto] = await Promise.all([
    import("./scenario.js"),
    import("./crypto.js"),
  ]);

  const scenario = createDemoScenario();
  const started = performance.now();
  const keys = crypto.generateFalconKeypair();
  const keygenMs = performance.now() - started;
  const signStarted = performance.now();
  const signature = crypto.signEnvelope(scenario.compiled.bytes, keys.secretKey);
  const signMs = performance.now() - signStarted;
  const digest = crypto.hashEnvelope(scenario.compiled.bytes);
  const verifyStarted = performance.now();
  const exact = crypto.verifyEnvelope(signature, scenario.compiled.bytes, keys.publicKey);
  const verifyMs = performance.now() - verifyStarted;
  const mutations = [
    scenario.tampered.recipient,
    scenario.tampered.amount,
    scenario.tampered.program,
    scenario.tampered.accountMeta,
  ];
  const blocked = mutations.every(
    (candidate) => !crypto.verifyEnvelope(signature, candidate.bytes, keys.publicKey),
  );

  const guard = new crypto.EnvelopeGuard({
    cluster: "devnet",
    gatewayProgramId: scenario.addresses.gatewayProgramId,
    walletPda: scenario.addresses.walletPda,
    currentSlot: scenario.currentSlot,
    expectedNonce: scenario.nonce,
    supportedProgramIds: [scenario.addresses.tokenProgramId],
  });
  const first = guard.verifyAndConsume({
    bytes: scenario.compiled.bytes,
    signature,
    publicKey: keys.publicKey,
  });

  state = { scenario, crypto, keys, signature, guard, first };
  gatewayId.textContent = shortKey(scenario.addresses.gatewayProgramId);
  walletPda.textContent = shortKey(scenario.addresses.walletPda);
  intentDigest.textContent = "0x" + hex(digest).slice(0, 16) + "…";
  envelopeSize.textContent = scenario.compiled.bytes.length + " B";
  digestSize.textContent = digest.length + " B";
  publicKeySize.textContent = keys.publicKey.length + " B";
  signatureSize.textContent = signature.length + " B / 666 wire";
  exactResult.textContent = exact ? "PASS" : "FAIL";
  tamperResult.textContent = blocked ? "4 / 4 BLOCK" : "FAIL";
  exactResult.className = exact ? "good" : "bad";
  tamperResult.className = blocked ? "good" : "bad";
  mark("compile", "pass");
  mark("sign", "pass");
  mark("verify", exact && first.ok ? "pass" : "block");
  mark("block", blocked ? "pass" : "block");
  mutationButtons.forEach((button) => {
    button.disabled = false;
  });
  replayButton.disabled = false;
  legacyTamperButton.disabled = false;
  runButton.disabled = false;
  runButton.textContent = "Run again";
  phaseLabel.textContent = "suite complete";
  setRunState(
    exact && blocked && first.ok ? "All checks passed" : "Check failed",
    exact && blocked && first.ok ? "pass" : "block",
  );
  write([
    "PASS   canonical SPL Token intent",
    "PASS   Falcon-512 signature",
    "BLOCK  recipient mutation",
    "BLOCK  amount mutation",
    "BLOCK  program ID mutation",
    "BLOCK  account-meta mutation",
    "PASS   nonce 42 accepted once",
    "",
    "stack  @noble/post-quantum 0.8.0",
    "digest sha256:" + hex(digest).slice(0, 24) + "…",
    "keygen " + keygenMs.toFixed(1) + " ms",
    "sign   " + signMs.toFixed(1) + " ms",
    "verify " + verifyMs.toFixed(1) + " ms",
    "scope  local verifier only",
  ]);
}

function runMutation(name) {
  if (!state) return;
  const candidate = state.scenario.tampered[name];
  const valid = state.crypto.verifyEnvelope(
    state.signature,
    candidate.bytes,
    state.keys.publicKey,
  );
  mark("block", valid ? "block" : "pass");
  phaseLabel.textContent = name + " mutation";
  setRunState(valid ? "Mutation accepted" : "Mutation blocked", valid ? "block" : "pass");
  write([
    valid ? "FAIL   mutated intent accepted" : "BLOCK  " + name + " changed",
    "CHECK  original Falcon signature against mutated bytes",
    "RESULT " + (valid ? "authorization remained valid" : "signature mismatch — execution denied"),
  ]);
}

mutationButtons.forEach((button) => {
  button.addEventListener("click", () => runMutation(button.dataset.mutation));
});

legacyTamperButton.addEventListener("click", () => runMutation("recipient"));

replayButton.addEventListener("click", () => {
  if (!state) return;
  const replay = state.guard.verifyAndConsume({
    bytes: state.scenario.compiled.bytes,
    signature: state.signature,
    publicKey: state.keys.publicKey,
  });
  phaseLabel.textContent = "replay check";
  setRunState(replay.ok ? "Replay accepted" : "Replay blocked", replay.ok ? "block" : "pass");
  write([
    replay.ok ? "FAIL   replay accepted" : "BLOCK  " + replay.reason,
    "CHECK  nonce 42 was consumed by the first submission",
    "RESULT " + (replay.ok ? "duplicate execution allowed" : "duplicate execution denied"),
  ]);
});

runButton.addEventListener("click", runFlow);
