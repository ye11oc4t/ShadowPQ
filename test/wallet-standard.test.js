import test from "node:test";
import assert from "node:assert/strict";
import { StandardConnect } from "@wallet-standard/features";
import {
  SolanaSignAndSendTransaction,
  SolanaSignTransaction,
} from "@solana/wallet-standard-features";
import {
  assertWalletCompatibility,
  inspectWalletCompatibility,
} from "../src/wallet-standard.js";

function walletWith(featureName = SolanaSignAndSendTransaction) {
  const signing = featureName === SolanaSignAndSendTransaction
    ? { signAndSendTransaction: async () => [] }
    : { signTransaction: async () => [] };
  return {
    version: "1.0.0",
    name: "Fixture Wallet",
    chains: ["solana:devnet"],
    accounts: [],
    features: {
      [StandardConnect]: { version: "1.0.0", connect: async () => ({ accounts: [] }) },
      [featureName]: {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0, 1],
        ...signing,
      },
    },
  };
}

test("Wallet Standard probe accepts explicit Solana v1 signing routes", () => {
  const sendRoute = inspectWalletCompatibility(walletWith());
  assert.equal(sendRoute.compatible, true);
  assert.equal(sendRoute.route, SolanaSignAndSendTransaction);

  const signRoute = assertWalletCompatibility(walletWith(SolanaSignTransaction));
  assert.equal(signRoute.compatible, true);
  assert.equal(signRoute.route, SolanaSignTransaction);
});

test("Wallet Standard probe reports missing capabilities instead of assuming interception", () => {
  const result = inspectWalletCompatibility({
    version: "1.0.0",
    name: "Legacy Fixture",
    chains: ["solana:mainnet"],
    accounts: [],
    features: {},
  });
  assert.equal(result.compatible, false);
  assert.deepEqual(result.checks, {
    walletStandardV1: true,
    chain: false,
    connect: false,
    signing: false,
    transactionVersion: false,
  });
  assert.throws(() => assertWalletCompatibility({}), /compatibility check failed/);
});
