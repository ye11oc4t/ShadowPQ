import { compileIntent } from "./compiler.js";
import {
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  cloneInstruction,
  createSplTokenTransferInstruction,
  deterministicPublicKey,
  encodeBase58,
} from "./solana.js";

export function createDemoScenario() {
  const walletPda = deterministicPublicKey(11);
  const sourceTokenAccount = deterministicPublicKey(43);
  const destinationTokenAccount = deterministicPublicKey(79);
  const alternateDestination = deterministicPublicKey(101);
  const gatewayProgramId = deterministicPublicKey(131);
  const relayerFeePayer = deterministicPublicKey(167);
  const nonce = 42n;
  const expiresAtSlot = 500_000_000n;

  const instruction = createSplTokenTransferInstruction({
    source: sourceTokenAccount,
    destination: destinationTokenAccount,
    owner: walletPda,
    amount: 1_250_000n,
  });

  const base = {
    cluster: "devnet",
    gatewayProgramId,
    walletPda,
    nonce,
    expiresAtSlot,
  };

  function compile(candidate, overrides = {}) {
    return compileIntent({
      ...base,
      ...overrides,
      instructions: [candidate],
      supportedProgramIds:
        overrides.supportedProgramIds ?? [TOKEN_PROGRAM_ID],
    });
  }

  const compiled = compile(instruction);

  const recipientInstruction = cloneInstruction(instruction);
  recipientInstruction.keys[1].pubkey = alternateDestination;

  const amountInstruction = cloneInstruction(instruction);
  amountInstruction.data[1] ^= 0x01;

  const programInstruction = cloneInstruction(instruction);
  programInstruction.programId = SYSTEM_PROGRAM_ID;

  const metaInstruction = cloneInstruction(instruction);
  metaInstruction.keys[1].isWritable = false;

  const extraSignerInstruction = cloneInstruction(instruction);
  extraSignerInstruction.keys[1].isSigner = true;

  return {
    addresses: {
      walletPda: encodeBase58(walletPda),
      sourceTokenAccount: encodeBase58(sourceTokenAccount),
      destinationTokenAccount: encodeBase58(destinationTokenAccount),
      alternateDestination: encodeBase58(alternateDestination),
      gatewayProgramId: encodeBase58(gatewayProgramId),
      relayerFeePayer: encodeBase58(relayerFeePayer),
      tokenProgramId: encodeBase58(TOKEN_PROGRAM_ID),
    },
    amount: 1_250_000n,
    nonce,
    expiresAtSlot,
    currentSlot: 499_999_900n,
    instruction,
    compiled,
    tampered: {
      recipient: compile(recipientInstruction),
      amount: compile(amountInstruction),
      program: compile(programInstruction, {
        supportedProgramIds: [TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID],
      }),
      accountMeta: compile(metaInstruction),
      cluster: compile(instruction, { cluster: "mainnet-beta" }),
    },
    extraSignerInstruction,
    compile,
  };
}
