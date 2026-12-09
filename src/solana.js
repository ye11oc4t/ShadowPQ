const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map(
  [...BASE58_ALPHABET].map((character, index) => [character, BigInt(index)]),
);

export function decodeBase58(value) {
  let number = 0n;
  for (const character of value) {
    const digit = BASE58_INDEX.get(character);
    if (digit === undefined) throw new Error("Invalid base58 character");
    number = number * 58n + digit;
  }

  const decoded = [];
  while (number > 0n) {
    decoded.push(Number(number & 0xffn));
    number >>= 8n;
  }
  decoded.reverse();

  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === "1") {
    leadingZeroes += 1;
  }
  return Uint8Array.from([
    ...new Uint8Array(leadingZeroes),
    ...decoded,
  ]);
}

export function encodeBase58(bytes) {
  let number = 0n;
  for (const byte of bytes) number = (number << 8n) | BigInt(byte);

  let encoded = "";
  while (number > 0n) {
    const remainder = Number(number % 58n);
    encoded = BASE58_ALPHABET[remainder] + encoded;
    number /= 58n;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) {
    leadingZeroes += 1;
  }
  return "1".repeat(leadingZeroes) + (encoded || "");
}

export function publicKeyBytes(value) {
  const bytes =
    typeof value === "string" ? decodeBase58(value) : Uint8Array.from(value);
  if (bytes.length !== 32) throw new Error("Solana public key must be 32 bytes");
  return bytes;
}

export function samePublicKey(a, b) {
  const left = publicKeyBytes(a);
  const right = publicKeyBytes(b);
  return left.every((value, index) => value === right[index]);
}

export function deterministicPublicKey(seedByte) {
  return Uint8Array.from(
    { length: 32 },
    (_, index) => (seedByte + index * 17 + index * index) & 0xff,
  );
}

export const TOKEN_PROGRAM_ID = publicKeyBytes(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
export const SYSTEM_PROGRAM_ID = new Uint8Array(32);

export function createSplTokenTransferInstruction({
  source,
  destination,
  owner,
  amount,
}) {
  const data = new Uint8Array(9);
  data[0] = 3;
  new DataView(data.buffer).setBigUint64(1, BigInt(amount), true);
  return {
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: publicKeyBytes(source), isSigner: false, isWritable: true },
      { pubkey: publicKeyBytes(destination), isSigner: false, isWritable: true },
      { pubkey: publicKeyBytes(owner), isSigner: true, isWritable: false },
    ],
    data,
  };
}

export function cloneInstruction(instruction) {
  return {
    programId: Uint8Array.from(instruction.programId),
    keys: instruction.keys.map((key) => ({
      ...key,
      pubkey: Uint8Array.from(key.pubkey),
    })),
    data: Uint8Array.from(instruction.data),
  };
}
