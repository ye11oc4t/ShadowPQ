import {
  encodeBase58,
  publicKeyBytes,
  samePublicKey,
} from "./solana.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const MAGIC = encoder.encode("SHADOWPQ");
const VERSION = 1;
const CLUSTERS = new Set(["devnet", "testnet", "mainnet-beta", "localnet"]);
const U16_MAX = 0xffffn;
const U32_MAX = 0xffffffffn;
const U64_MAX = 0xffffffffffffffffn;

export const MAX_INSTRUCTIONS = 1;
export const MAX_ACCOUNTS_PER_INSTRUCTION = 64;
export const MAX_INSTRUCTION_DATA_BYTES = 4_096;
export const MAX_ENVELOPE_BYTES = 4_096;

export class UnsupportedIntentError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsupportedIntentError";
  }
}

function unsigned(value, max, label) {
  let integer;
  try {
    integer = BigInt(value);
  } catch {
    throw new UnsupportedIntentError(`${label} must be an unsigned integer`);
  }
  if (integer < 0n || integer > max) {
    throw new UnsupportedIntentError(`${label} is outside its unsigned integer range`);
  }
  return integer;
}

function concatBytes(...parts) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function u8(value, label = "u8 value") {
  return Uint8Array.of(Number(unsigned(value, 0xffn, label)));
}

function u16(value, label = "u16 value") {
  const output = new Uint8Array(2);
  new DataView(output.buffer).setUint16(0, Number(unsigned(value, U16_MAX, label)), true);
  return output;
}

function u32(value, label = "u32 value") {
  const output = new Uint8Array(4);
  new DataView(output.buffer).setUint32(0, Number(unsigned(value, U32_MAX, label)), true);
  return output;
}

function u64(value, label = "u64 value") {
  const output = new Uint8Array(8);
  new DataView(output.buffer).setBigUint64(0, unsigned(value, U64_MAX, label), true);
  return output;
}

function text(value) {
  if (typeof value !== "string") {
    throw new UnsupportedIntentError("Text field must be a string");
  }
  const bytes = encoder.encode(value);
  return concatBytes(u16(bytes.length, "text length"), bytes);
}

function encodeInstruction(instruction) {
  if (!instruction || typeof instruction !== "object") {
    throw new UnsupportedIntentError("Instruction must be an object");
  }
  if (!Array.isArray(instruction.keys) || instruction.keys.length === 0) {
    throw new UnsupportedIntentError("Instruction must include at least one account");
  }
  if (instruction.keys.length > MAX_ACCOUNTS_PER_INSTRUCTION) {
    throw new UnsupportedIntentError("Instruction account count exceeds the compiler profile");
  }

  const seen = new Set();
  const accounts = instruction.keys.map((account) => {
    if (typeof account.isSigner !== "boolean" || typeof account.isWritable !== "boolean") {
      throw new UnsupportedIntentError("Account signer and writable flags must be boolean");
    }
    const pubkey = publicKeyBytes(account.pubkey);
    const canonical = encodeBase58(pubkey);
    if (seen.has(canonical)) {
      throw new UnsupportedIntentError("Duplicate account metas are unsupported by the MVP compiler");
    }
    seen.add(canonical);
    const flags = (account.isSigner ? 1 : 0) | (account.isWritable ? 2 : 0);
    return concatBytes(pubkey, u8(flags, "account flags"));
  });

  let data;
  try {
    data = Uint8Array.from(instruction.data ?? []);
  } catch {
    throw new UnsupportedIntentError("Instruction data must be byte-like");
  }
  if (data.length > MAX_INSTRUCTION_DATA_BYTES) {
    throw new UnsupportedIntentError("Instruction data exceeds the compiler profile");
  }

  return concatBytes(
    publicKeyBytes(instruction.programId),
    u16(accounts.length, "account count"),
    ...accounts,
    u32(data.length, "instruction data length"),
    data,
  );
}

export function compileIntent({
  cluster,
  gatewayProgramId,
  walletPda,
  nonce,
  expiresAtSlot,
  instructions,
  supportedProgramIds,
}) {
  if (!CLUSTERS.has(cluster)) {
    throw new UnsupportedIntentError("Unsupported cluster");
  }
  if (!Array.isArray(instructions) || instructions.length !== MAX_INSTRUCTIONS) {
    throw new UnsupportedIntentError("MVP accepts exactly one top-level instruction");
  }
  if (!Array.isArray(supportedProgramIds) || supportedProgramIds.length === 0) {
    throw new UnsupportedIntentError("Compiler profile must allow at least one target program");
  }

  unsigned(nonce, U64_MAX, "nonce");
  unsigned(expiresAtSlot, U64_MAX, "expiresAtSlot");

  const canonicalGateway = encodeBase58(publicKeyBytes(gatewayProgramId));
  const authority = publicKeyBytes(walletPda);
  const allowlist = new Set(
    supportedProgramIds.map((id) => encodeBase58(publicKeyBytes(id))),
  );
  const encodedInstructions = instructions.map(encodeInstruction);

  for (const instruction of instructions) {
    const program = encodeBase58(publicKeyBytes(instruction.programId));
    if (program === canonicalGateway) {
      throw new UnsupportedIntentError("Recursive Gateway targets are not allowed");
    }
    if (!allowlist.has(program)) {
      throw new UnsupportedIntentError("Program is not supported by this compiler profile");
    }

    const signers = instruction.keys.filter((account) => account.isSigner);
    if (signers.length !== 1 || !samePublicKey(signers[0].pubkey, authority)) {
      throw new UnsupportedIntentError(
        "Signer semantics are unsupported: exactly one signer must equal the ShadowPQ wallet PDA",
      );
    }
  }

  const bytes = concatBytes(
    MAGIC,
    u8(VERSION, "protocol version"),
    text(cluster),
    publicKeyBytes(gatewayProgramId),
    authority,
    u64(nonce, "nonce"),
    u64(expiresAtSlot, "expiresAtSlot"),
    u16(instructions.length, "instruction count"),
    ...encodedInstructions,
  );

  if (bytes.length > MAX_ENVELOPE_BYTES) {
    throw new UnsupportedIntentError("Canonical envelope exceeds the 4,096-byte MVP limit");
  }

  return {
    bytes,
    summary: {
      version: VERSION,
      cluster,
      gatewayProgramId: canonicalGateway,
      walletPda: encodeBase58(authority),
      nonce: BigInt(nonce),
      expiresAtSlot: BigInt(expiresAtSlot),
      instructionCount: instructions.length,
      programIds: instructions.map((instruction) =>
        encodeBase58(publicKeyBytes(instruction.programId)),
      ),
    },
  };
}

class Reader {
  constructor(bytes) {
    if (!(bytes instanceof Uint8Array)) throw new Error("Envelope must be Uint8Array");
    if (bytes.length === 0 || bytes.length > MAX_ENVELOPE_BYTES) {
      throw new Error("Envelope size is outside the supported range");
    }
    this.bytes = bytes;
    this.offset = 0;
  }

  take(length) {
    if (!Number.isSafeInteger(length) || length < 0) throw new Error("Invalid field length");
    if (this.offset + length > this.bytes.length) throw new Error("Truncated envelope");
    const value = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }

  u8() {
    return this.take(1)[0];
  }

  u16() {
    const bytes = this.take(2);
    return new DataView(bytes.buffer, bytes.byteOffset, 2).getUint16(0, true);
  }

  u32() {
    const bytes = this.take(4);
    return new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
  }

  u64() {
    const bytes = this.take(8);
    return new DataView(bytes.buffer, bytes.byteOffset, 8).getBigUint64(0, true);
  }

  text() {
    return decoder.decode(this.take(this.u16()));
  }

  publicKey() {
    return encodeBase58(this.take(32));
  }
}

export function decodeEnvelope(bytes) {
  const reader = new Reader(bytes);
  const magic = reader.take(MAGIC.length);
  if (!magic.every((value, index) => value === MAGIC[index])) {
    throw new Error("Invalid ShadowPQ envelope magic");
  }
  const version = reader.u8();
  if (version !== VERSION) throw new Error("Unsupported ShadowPQ envelope version");

  const envelope = {
    version,
    cluster: reader.text(),
    gatewayProgramId: reader.publicKey(),
    walletPda: reader.publicKey(),
    nonce: reader.u64(),
    expiresAtSlot: reader.u64(),
    instructions: [],
  };
  if (!CLUSTERS.has(envelope.cluster)) throw new Error("Unsupported cluster in envelope");

  const instructionCount = reader.u16();
  if (instructionCount !== MAX_INSTRUCTIONS) throw new Error("Unsupported instruction count");
  for (let index = 0; index < instructionCount; index += 1) {
    const instruction = {
      programId: reader.publicKey(),
      accounts: [],
    };
    const accountCount = reader.u16();
    if (accountCount === 0 || accountCount > MAX_ACCOUNTS_PER_INSTRUCTION) {
      throw new Error("Unsupported account count");
    }
    const seen = new Set();
    for (let accountIndex = 0; accountIndex < accountCount; accountIndex += 1) {
      const pubkey = reader.publicKey();
      if (seen.has(pubkey)) throw new Error("Duplicate account meta");
      seen.add(pubkey);
      const flags = reader.u8();
      if ((flags & ~0b11) !== 0) throw new Error("Reserved account flag is set");
      instruction.accounts.push({
        pubkey,
        isSigner: Boolean(flags & 1),
        isWritable: Boolean(flags & 2),
      });
    }
    const dataLength = reader.u32();
    if (dataLength > MAX_INSTRUCTION_DATA_BYTES) throw new Error("Instruction data is too large");
    instruction.data = reader.take(dataLength);
    envelope.instructions.push(instruction);
  }
  if (reader.offset !== bytes.length) throw new Error("Trailing bytes in envelope");
  return envelope;
}
