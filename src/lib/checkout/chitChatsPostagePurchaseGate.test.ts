import { test } from "node:test";
import assert from "node:assert/strict";
import { isChitChatsPostagePurchaseEnabled } from "./chitChatsPostagePurchaseGate.ts";

test("isChitChatsPostagePurchaseEnabled is false (disabled) when CHIT_CHATS_POSTAGE_PURCHASE_ENABLED is unset -- the required default", () => {
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  assert.equal(isChitChatsPostagePurchaseEnabled(), false);
});

test("isChitChatsPostagePurchaseEnabled is true only for case/whitespace variants of \"true\", AND only in a genuine Production deployment", () => {
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevSquareEnv = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "production";
  for (const value of ["true", "TRUE", "True", " true ", "tRuE"]) {
    process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = value;
    assert.equal(isChitChatsPostagePurchaseEnabled(), true, `expected "${value}" to enable real purchasing in Production`);
  }
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = prevVercelEnv;
  if (prevSquareEnv === undefined) delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  else process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = prevSquareEnv;
});

test("isChitChatsPostagePurchaseEnabled is false for a genuinely different value -- never a loose truthy check that could accidentally enable real purchasing", () => {
  for (const value of ["1", "yes", "false", "", "TRUEX", "enabled"]) {
    process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = value;
    assert.equal(isChitChatsPostagePurchaseEnabled(), false, `expected "${value}" to NOT enable real purchasing`);
  }
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
});

test("isChitChatsPostagePurchaseEnabled is false when the flag is true but this is NOT a genuine Production deployment -- a flag alone must never be enough", () => {
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevSquareEnv = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = "true";

  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "sandbox";
  assert.equal(isChitChatsPostagePurchaseEnabled(), false, "Preview + Sandbox must never purchase real postage, even with the flag on");

  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "sandbox";
  assert.equal(isChitChatsPostagePurchaseEnabled(), false, "a Production deployment misconfigured with a Sandbox Square environment must still refuse");

  delete process.env.VERCEL_ENV;
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "production";
  assert.equal(isChitChatsPostagePurchaseEnabled(), false, "an undefined VERCEL_ENV (local dev) must never be treated as Production");

  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = prevVercelEnv;
  if (prevSquareEnv === undefined) delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  else process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = prevSquareEnv;
});
