import { StandardConnect } from "@wallet-standard/features";
import {
  SolanaSignAndSendTransaction,
  SolanaSignTransaction,
} from "@solana/wallet-standard-features";

export const SHADOWPQ_WALLET_STANDARD_PACKAGES = Object.freeze({
  base: "@wallet-standard/base 1.1.1",
  features: "@wallet-standard/features 1.1.0",
  solana: "@solana/wallet-standard-features 1.5.0",
});

const SOLANA_CHAINS = new Set([
  "solana:mainnet",
  "solana:devnet",
  "solana:testnet",
  "solana:localnet",
]);

function feature(wallet, name) {
  const candidate = wallet?.features?.[name];
  return candidate && typeof candidate === "object" ? candidate : null;
}

export function inspectWalletCompatibility(
  wallet,
  { chain = "solana:devnet", transactionVersion = 1 } = {},
) {
  if (!SOLANA_CHAINS.has(chain)) {
    throw new Error(`Unsupported Wallet Standard chain: ${chain}`);
  }

  const connect = feature(wallet, StandardConnect);
  const signAndSend = feature(wallet, SolanaSignAndSendTransaction);
  const sign = feature(wallet, SolanaSignTransaction);
  const signingFeature = signAndSend ?? sign;
  const supportedVersions = Array.isArray(signingFeature?.supportedTransactionVersions)
    ? [...signingFeature.supportedTransactionVersions]
    : [];

  const checks = Object.freeze({
    walletStandardV1: wallet?.version === "1.0.0",
    chain: Array.isArray(wallet?.chains) && wallet.chains.includes(chain),
    connect: typeof connect?.connect === "function",
    signing: Boolean(
      typeof signAndSend?.signAndSendTransaction === "function" ||
      typeof sign?.signTransaction === "function",
    ),
    transactionVersion: supportedVersions.includes(transactionVersion),
  });

  return Object.freeze({
    compatible: Object.values(checks).every(Boolean),
    walletName: typeof wallet?.name === "string" ? wallet.name : "Unknown wallet",
    chain,
    transactionVersion,
    route: signAndSend ? SolanaSignAndSendTransaction : sign ? SolanaSignTransaction : null,
    supportedTransactionVersions: Object.freeze(supportedVersions),
    checks,
  });
}

export function assertWalletCompatibility(wallet, options) {
  const result = inspectWalletCompatibility(wallet, options);
  if (!result.compatible) {
    const failed = Object.entries(result.checks)
      .filter(([, passed]) => !passed)
      .map(([name]) => name)
      .join(", ");
    throw new Error(`Wallet Standard compatibility check failed: ${failed}`);
  }
  return result;
}
