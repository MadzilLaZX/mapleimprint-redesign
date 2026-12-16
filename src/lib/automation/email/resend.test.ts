import { test } from "node:test";
import assert from "node:assert/strict";
import { sendEmail, type ResendSender } from "./resend.ts";

// Every test here injects a fake `sender` (sendEmail's one real seam to the Resend SDK) -- never
// the real client, never a real network call, even with an invalid key. The RESEND_API_KEY/
// RESEND_FROM_EMAIL env-var tests still need real-looking (not real) values so sendEmail's own
// "not configured" short-circuit doesn't fire before ever reaching the injected sender.

const ORIGINAL_KEY = process.env.RESEND_API_KEY;
const ORIGINAL_FROM = process.env.RESEND_FROM_EMAIL;

function setConfigured() {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESEND_FROM_EMAIL = "noreply@example.com";
}
function restoreEnv() {
  if (ORIGINAL_KEY === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = ORIGINAL_KEY;
  if (ORIGINAL_FROM === undefined) delete process.env.RESEND_FROM_EMAIL;
  else process.env.RESEND_FROM_EMAIL = ORIGINAL_FROM;
}

test("sendEmail returns false (not throwing) when RESEND_API_KEY is unset -- never reaches the sender", async () => {
  delete process.env.RESEND_API_KEY;
  process.env.RESEND_FROM_EMAIL = "noreply@example.com";
  let called = false;
  const fakeSender: ResendSender = async () => {
    called = true;
    return { error: null };
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, fakeSender);
    assert.equal(result, false);
    assert.equal(called, false, "an unconfigured sender must never be called at all");
  } finally {
    restoreEnv();
  }
});

test("sendEmail returns false when RESEND_FROM_EMAIL is missing even if RESEND_API_KEY is set -- never reaches the sender", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  delete process.env.RESEND_FROM_EMAIL;
  let called = false;
  const fakeSender: ResendSender = async () => {
    called = true;
    return { error: null };
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, fakeSender);
    assert.equal(result, false);
    assert.equal(called, false);
  } finally {
    restoreEnv();
  }
});

test("sendEmail NEVER throws, even when the sender rejects (network failure/timeout) -- it returns false instead", async () => {
  setConfigured();
  const throwingSender: ResendSender = async () => {
    throw new Error("ECONNRESET");
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, throwingSender, []);
    assert.equal(result, false, "a thrown network error must be caught and reported as false, never propagate");
  } finally {
    restoreEnv();
  }
});

test("sendEmail returns false when the sender resolves with an in-band error (not a throw)", async () => {
  setConfigured();
  const erroringSender: ResendSender = async () => ({ error: { message: "invalid recipient" } });
  try {
    const result = await sendEmail({ to: "bad", subject: "s", html: "<p>h</p>", text: "t" }, erroringSender, []);
    assert.equal(result, false);
  } finally {
    restoreEnv();
  }
});

// Added during this round's email-architecture audit, which found sendEmail had NO retry at all
// on a transient failure -- one failed attempt and a PAID order's confirmation email was gone
// forever, with no cron/sweep ever revisiting it. These use retryDelaysMs=[0, 0] (the test-only
// third parameter) so the retry/give-up branches are exercised without actually waiting.

test("sendEmail retries and succeeds on the second attempt after a transient failure", async () => {
  setConfigured();
  let attempts = 0;
  const flakySender: ResendSender = async () => {
    attempts++;
    if (attempts === 1) throw new Error("ETIMEDOUT");
    return { error: null };
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, flakySender, [0, 0]);
    assert.equal(result, true, "a transient failure followed by a successful retry must report success");
    assert.equal(attempts, 2);
  } finally {
    restoreEnv();
  }
});

test("sendEmail gives up and returns false only after exhausting every retry, having tried exactly (1 + retryDelaysMs.length) times", async () => {
  setConfigured();
  let attempts = 0;
  const alwaysFailingSender: ResendSender = async () => {
    attempts++;
    return { error: { message: "persistent failure" } };
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, alwaysFailingSender, [0, 0]);
    assert.equal(result, false);
    assert.equal(attempts, 3, "one initial attempt plus exactly two retries");
  } finally {
    restoreEnv();
  }
});

test("sendEmail returns true on a genuinely successful send, and passes the real from/to/subject/html/text through", async () => {
  setConfigured();
  let captured: unknown;
  const okSender: ResendSender = async (req) => {
    captured = req;
    return { error: null };
  };
  try {
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" }, okSender);
    assert.equal(result, true);
    assert.deepEqual(captured, { from: "noreply@example.com", to: "a@example.com", subject: "s", html: "<p>h</p>", text: "t" });
  } finally {
    restoreEnv();
  }
});
