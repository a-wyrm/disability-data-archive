import assert from "node:assert/strict";
import test from "node:test";

import { fetchWayback } from "../lib/wayback-fetch.js";

test("retries a rate-limited archive request", async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    return attempts === 1
      ? new Response("", { status: 429, headers: { "retry-after": "0" } })
      : new Response("ok", { status: 200 });
  };

  try {
    const response = await fetchWayback("https://web.archive.org/example");
    assert.equal(response.status, 200);
    assert.equal(attempts, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
