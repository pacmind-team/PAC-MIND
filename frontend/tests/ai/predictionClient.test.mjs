// Run with:  node --test frontend/tests/ai/predictionClient.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { heuristicPredict, DIRECTIONS } from "../../src/ai/heuristicPredictor.mjs";
import { PredictionClient, FALLBACK_DEVICE, FALLBACK_SOURCE } from "../../src/ai/predictionClient.mjs";
import { createGameAIAdapter, toEngineResult } from "../../src/ai/gameAIAdapter.mjs";

// ---------- helpers ----------
const STATE = {
  junctionId: "J-7-9",
  legalDirections: ["UP", "DOWN", "LEFT"],
  perDirection: {
    UP:   { pelletDist: 3, ghostDist: 8, powerPelletDist: 12, ghostClosing: false, deadEnd: false },
    DOWN: { pelletDist: 5, ghostDist: 6, powerPelletDist: 15, ghostClosing: true,  deadEnd: false },
    LEFT: { pelletDist: 2, ghostDist: 4, powerPelletDist: 10, ghostClosing: true,  deadEnd: true  },
  },
};

const GOOD_BODY = { prediction: "LEFT", latency_ms: 12.4, device: "NPU", confidence: 0.81, source: "openvino" };

const okFetch = (body = GOOD_BODY) => async () => ({ ok: true, status: 200, json: async () => body });
const failingFetch = () => async () => { throw new Error("network down"); };

/** Counts calls; wraps any fetch implementation. */
function counting(impl) {
  const fn = async (...args) => { fn.calls += 1; return impl(...args); };
  fn.calls = 0;
  return fn;
}

function makeClient(fetchImpl, extra = {}) {
  let t = 0;
  const clock = () => t;
  const client = new PredictionClient({ fetchImpl, clock, timeoutMs: 30, ...extra });
  return { client, advance: (ms) => { t += ms; } };
}

function assertFallbackShape(res, state = STATE) {
  assert.equal(res.source, FALLBACK_SOURCE);
  assert.equal(res.device, FALLBACK_DEVICE);
  assert.ok(state.legalDirections.includes(res.prediction));
  assert.equal(typeof res.latency_ms, "number");
  assert.ok(res.confidence >= 0 && res.confidence <= 1);
  assert.deepEqual(Object.keys(res).sort(), ["confidence", "device", "latency_ms", "prediction", "source"]);
}

// ---------- 1. success ----------
test("1. backend success: OpenVINO response is returned unchanged", async () => {
  const { client } = makeClient(okFetch());
  const res = await client.predict(STATE);
  assert.deepEqual(res, GOOD_BODY);
});

// ---------- 2. failure ----------
test("2. backend throws: falls back with js_fallback source and a legal direction", async () => {
  const { client } = makeClient(failingFetch());
  const res = await client.predict(STATE);
  assertFallbackShape(res);
});

test("2b. non-2xx response falls back", async () => {
  const { client } = makeClient(async () => ({ ok: false, status: 500, json: async () => ({}) }));
  assertFallbackShape(await client.predict(STATE));
});

test("2c. missing fetch (no fetchImpl, no globalThis.fetch) falls back", async () => {
  const original = globalThis.fetch;
  delete globalThis.fetch;
  try {
    const client = new PredictionClient({ clock: () => 0 });
    assertFallbackShape(await client.predict(STATE));
  } finally {
    globalThis.fetch = original;
  }
});

// ---------- 3. timeout ----------
test("3. timeout: AbortController fires and fallback is returned", async () => {
  let seenSignal;
  const hanging = (_url, { signal }) => {
    seenSignal = signal;
    return new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  };
  const { client } = makeClient(hanging, { timeoutMs: 20 });
  const res = await client.predict(STATE);
  assert.equal(seenSignal.aborted, true);
  assertFallbackShape(res);
});

test("3b. timeout works even if fetch ignores the abort signal", async () => {
  const ignoresSignal = () => new Promise(() => {}); // never settles
  const { client } = makeClient(ignoresSignal, { timeoutMs: 20 });
  assertFallbackShape(await client.predict(STATE));
});

// ---------- 4. malformed ----------
test("4. malformed responses fall back", async (t) => {
  const bad = {
    "invalid direction":        { ...GOOD_BODY, prediction: "NORTH" },
    "lowercase direction":      { ...GOOD_BODY, prediction: "left" },
    "illegal for this state":   { ...GOOD_BODY, prediction: "RIGHT" },
    "missing prediction":       { latency_ms: 1, device: "CPU", confidence: 0.5, source: "openvino" },
    "missing latency_ms":       { prediction: "UP", device: "CPU", confidence: 0.5, source: "openvino" },
    "bad device":               { ...GOOD_BODY, device: "TPU" },
    "confidence out of range":  { ...GOOD_BODY, confidence: 1.5 },
    "wrong source":             { ...GOOD_BODY, source: "js_fallback" },
    "null body":                null,
  };
  for (const [name, body] of Object.entries(bad)) {
    await t.test(name, async () => {
      const { client } = makeClient(okFetch(body));
      assertFallbackShape(await client.predict(STATE));
    });
  }
  await t.test("json() rejects", async () => {
    const { client } = makeClient(async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } }));
    assertFallbackShape(await client.predict(STATE));
  });
});

// ---------- 5. circuit opens ----------
test("5. circuit opens after 3 consecutive failures and blocks a 4th fetch", async () => {
  const f = counting(failingFetch());
  const { client } = makeClient(f);
  for (let i = 0; i < 3; i++) assertFallbackShape(await client.predict(STATE));
  assert.equal(f.calls, 3);
  assert.equal(client.circuitState, "open");

  const res = await client.predict(STATE);
  assert.equal(f.calls, 3, "4th call must not reach fetch");
  assertFallbackShape(res);
});

// ---------- 6. counter resets ----------
test("6. failure counter resets after a success", async () => {
  let mode = "fail";
  const f = counting(async () => {
    if (mode === "fail") throw new Error("down");
    return { ok: true, status: 200, json: async () => GOOD_BODY };
  });
  const { client } = makeClient(f);

  await client.predict(STATE); await client.predict(STATE); // 2 failures
  mode = "ok";
  assert.deepEqual(await client.predict(STATE), GOOD_BODY);  // success resets
  assert.equal(client.getStatus().consecutiveFailures, 0);

  mode = "fail";
  await client.predict(STATE); await client.predict(STATE);  // 2 more failures: still below threshold
  assert.equal(client.circuitState, "closed");
  const before = f.calls;
  await client.predict(STATE);                               // 3rd consecutive -> opens
  assert.equal(f.calls, before + 1);
  assert.equal(client.circuitState, "open");
});

test("6b. half-open: success after cooldown closes the circuit", async () => {
  let mode = "fail";
  const f = counting(async () => {
    if (mode === "fail") throw new Error("down");
    return { ok: true, status: 200, json: async () => GOOD_BODY };
  });
  const { client, advance } = makeClient(f);
  for (let i = 0; i < 3; i++) await client.predict(STATE);
  assert.equal(client.circuitState, "open");

  advance(29_999);
  assert.equal(client.circuitState, "open");
  advance(1);
  assert.equal(client.circuitState, "half-open");

  mode = "ok";
  assert.deepEqual(await client.predict(STATE), GOOD_BODY);
  assert.equal(client.circuitState, "closed");
});

test("6c. half-open: failed probe re-opens the circuit for another cooldown", async () => {
  const f = counting(failingFetch());
  const { client, advance } = makeClient(f);
  for (let i = 0; i < 3; i++) await client.predict(STATE);
  advance(30_000);
  await client.predict(STATE); // probe, fails
  assert.equal(f.calls, 4);
  assert.equal(client.circuitState, "open");
  await client.predict(STATE); // skipped
  assert.equal(f.calls, 4);
});

// ---------- 7. determinism ----------
test("7. heuristic is deterministic for the same state", () => {
  const a = heuristicPredict(STATE);
  const b = heuristicPredict(structuredClone(STATE));
  assert.deepEqual(a, b);
  assert.equal(a.prediction, "UP"); // far ghost + nearby pellet beats the threatened directions
});

test("7b. heuristic ignores legalDirections ordering", () => {
  const shuffled = { ...STATE, legalDirections: ["LEFT", "UP", "DOWN"] };
  assert.deepEqual(heuristicPredict(shuffled), heuristicPredict(STATE));
});

test("7c. single legal direction returns confidence 1", () => {
  assert.deepEqual(heuristicPredict({ legalDirections: ["RIGHT"] }), { prediction: "RIGHT", confidence: 1 });
});

test("7d. invalid state throws a clear error", () => {
  assert.throws(() => heuristicPredict({}), /legalDirections/);
  assert.throws(() => heuristicPredict({ legalDirections: [] }), /legalDirections/);
  assert.throws(() => heuristicPredict({ legalDirections: ["NORTH"] }), /Invalid direction/);
});

// ---------- 8. always legal ----------
test("8. fallback always returns a direction in legalDirections", async () => {
  // Small seeded PRNG so the test is reproducible.
  let seed = 12345;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

  const { client } = makeClient(failingFetch(), { failureThreshold: 1000 });
  for (let i = 0; i < 200; i++) {
    const legal = DIRECTIONS.filter(() => rnd() > 0.5);
    if (legal.length === 0) legal.push(DIRECTIONS[Math.floor(rnd() * 4)]);
    const perDirection = {};
    for (const d of legal) {
      perDirection[d] = {
        pelletDist: Math.floor(rnd() * 30), ghostDist: Math.floor(rnd() * 30),
        powerPelletDist: Math.floor(rnd() * 30), ghostClosing: rnd() > 0.5, deadEnd: rnd() > 0.5,
      };
    }
    const state = { junctionId: `J-${i}`, legalDirections: legal, perDirection };
    const res = await client.predict(state);
    assertFallbackShape(res, state);
  }
});

test("8b. fallback tolerates missing/garbage perDirection values", async () => {
  const { client } = makeClient(failingFetch());
  const state = { legalDirections: ["UP", "RIGHT"], perDirection: { UP: { pelletDist: "x", ghostDist: null } } };
  assertFallbackShape(await client.predict(state), state);
});

// ---------- 9. adapter mapping ----------
test("9. adapter maps contract response to engine interface", async () => {
  const { client } = makeClient(okFetch());
  const { predictNextTurn } = createGameAIAdapter({ client });
  const result = await predictNextTurn(STATE);
  assert.deepEqual(result, {
    predictedDirection: "LEFT",
    latencyMs: 12.4,
    device: "NPU",
    source: "openvino",
    junctionId: "J-7-9",
  });
  assert.deepEqual(
    toEngineResult(GOOD_BODY, "J-1"),
    { predictedDirection: "LEFT", latencyMs: 12.4, device: "NPU", source: "openvino", junctionId: "J-1" }
  );
});

// ---------- 10. adapter on client failure ----------
test("10. adapter returns fallback-shaped result when the client throws", async () => {
  const throwingClient = { predict: async () => { throw new Error("boom"); } };
  const { predictNextTurn } = createGameAIAdapter({ client: throwingClient });
  const result = await predictNextTurn(STATE);
  assert.equal(result.source, "js_fallback");
  assert.equal(result.device, "JS_HEURISTIC_FALLBACK");
  assert.equal(result.junctionId, "J-7-9");
  assert.ok(STATE.legalDirections.includes(result.predictedDirection));
  assert.equal(typeof result.latencyMs, "number");
});

test("10b. adapter never throws on an unusable state", async () => {
  const { client } = makeClient(okFetch());
  const { predictNextTurn } = createGameAIAdapter({ client });
  const result = await predictNextTurn({ junctionId: "J-0", legalDirections: [] });
  assert.equal(result.predictedDirection, null);
  assert.equal(result.source, "js_fallback");
  assert.equal(result.junctionId, "J-0");
});