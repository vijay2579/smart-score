import { assertEquals } from "jsr:@std/assert@1";
import { computeExpiry, hmacHex } from "./razorpay.ts";

Deno.test("computeExpiry adds validity days in UTC", () => {
  const from = new Date("2026-01-01T00:00:00.000Z");
  assertEquals(computeExpiry(30, from), "2026-01-31T00:00:00.000Z");
});

Deno.test("computeExpiry falls back to default validity window", () => {
  const from = new Date("2026-01-01T00:00:00.000Z");
  assertEquals(computeExpiry(0, from), "2026-06-30T00:00:00.000Z");
});

Deno.test("hmacHex returns a 64-char lowercase hex digest", async () => {
  const digest = await hmacHex("secret", "order_id|payment_id");
  assertEquals(digest.length, 64);
  assertEquals(/^[0-9a-f]+$/.test(digest), true);
});

Deno.test("hmacHex is deterministic for the same payload", async () => {
  const first = await hmacHex("test-key", "payload");
  const second = await hmacHex("test-key", "payload");
  assertEquals(first, second);
});
