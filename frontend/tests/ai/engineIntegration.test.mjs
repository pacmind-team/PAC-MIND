// Run with:  node --test frontend/tests/ai/engineIntegration.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { buildPredictionState, toWireState, FAR_DISTANCE } from "../../src/ai/stateBuilder.mjs";
import { PredictionClient } from "../../src/ai/predictionClient.mjs";
import { GameAIAdapter, createGameAIAdapter, mapResponseToEngine } from "../../src/ai/gameAIAdapter.mjs";

// ---------- synthetic 19x19 maze ----------
// Row 9 (cols 1..17) and column 9 (rows 8..17) are open; everything else is wall.
// The UP arm is a single cell (8,9), i.e. a dead end.
function makeMaze() {
  const maze = Array.from({ length: 19 }, () => Array(19).fill(1));
  for (let c = 1; c <= 17; c++) maze[9][c] = 0;
  for (let r = 8; r <= 17; r++) maze[r][9] = 0;
  return maze;
}

function makeGameState(overrides = {}) {
  return {
    maze: makeMaze(),
    player: { row: 9, col: 9, direction: "LEFT", requestedDirection: "LEFT" },
    ghosts: [
      { id: "blinky", color: "red", row: 9, col: 5, direction: "RIGHT" },   // 4 steps LEFT
      { id: "pinky",  color: "pink", row: 17, col: 9, direction: "UP" },    // 8 steps DOWN
    ],
    dots: [
      { row: 9, col: 12 },  // 3 steps RIGHT
      { row: 13, col: 9 },  // 4 steps DOWN
    ],
    score: 0, lives: 3, difficulty: "normal", status: "playing", aiPrediction: null,
    ...overrides,
  };
}

function makeAIInput(overrides = {}) {
  return {
    currentDirection: "LEFT",
    recentDirections: ["UP", "LEFT"],
    legalDirections: ["UP", "DOWN", "LEFT", "RIGHT"],
    junctionId: 42,
    ...overrides,
  };
}

const okBody = (prediction = "RIGHT") => ({
  prediction, latency_ms: 7.5, device: "NPU", confidence: 0.9, source: "openvino",
});

function makeClient(fetchImpl, extra = {}) {
  return new PredictionClient({ fetchImpl, clock: () => 0, timeoutMs: 30, ...extra });
}

// ---------- buildPredictionState ----------
test("buildPredictionState returns null when aiInput is null/undefined", () => {
  assert.equal(buildPredictionState(null, makeGameState()), null);
  assert.equal(buildPredictionState(undefined, makeGameState()), null);
});

test("buildPredictionState builds a valid PredictionState from a synthetic snapshot", () => {
  const input = makeAIInput();
  const state = buildPredictionState(input, makeGameState());

  assert.equal(state.junctionId, 42);
  assert.deepEqual(state.legalDirections, ["UP", "DOWN", "LEFT", "RIGHT"]);
  assert.equal(state.currentDirection, "LEFT");
  assert.deepEqual(state.recentDirections, ["UP", "LEFT"]);

  // UP: one-cell dead end, nothing reachable through it
  assert.deepEqual(state.perDirection.UP, {
    pelletDist: Infinity, ghostDist: Infinity, powerPelletDist: Infinity, ghostClosing: false, deadEnd: true,
  });
  // DOWN: dot 4 steps, ghost 8 steps, not closing, not a dead end
  assert.deepEqual(state.perDirection.DOWN, {
    pelletDist: 4, ghostDist: 8, powerPelletDist: Infinity, ghostClosing: false, deadEnd: false,
  });
  // LEFT: ghost 4 steps away -> closing; the dot on the RIGHT arm is not reachable without passing the player
  assert.deepEqual(state.perDirection.LEFT, {
    pelletDist: Infinity, ghostDist: 4, powerPelletDist: Infinity, ghostClosing: true, deadEnd: false,
  });
  // RIGHT: dot 3 steps, no ghost
  assert.deepEqual(state.perDirection.RIGHT, {
    pelletDist: 3, ghostDist: Infinity, powerPelletDist: Infinity, ghostClosing: false, deadEnd: false,
  });
});

test("perDirection only contains keys from legalDirections", () => {
  const state = buildPredictionState(makeAIInput({ legalDirections: ["LEFT", "RIGHT"] }), makeGameState());
  assert.deepEqual(Object.keys(state.perDirection).sort(), ["LEFT", "RIGHT"]);
  assert.deepEqual(state.legalDirections, ["LEFT", "RIGHT"]);
});

test("powerPelletDist is Infinity and ghostClosing / deadEnd are booleans for every direction", () => {
  const state = buildPredictionState(makeAIInput(), makeGameState());
  for (const info of Object.values(state.perDirection)) {
    assert.equal(info.powerPelletDist, Infinity);
    assert.equal(typeof info.ghostClosing, "boolean");
    assert.equal(typeof info.deadEnd, "boolean");
  }
});

test("buildPredictionState is safe with empty dots/ghosts arrays", () => {
  const state = buildPredictionState(makeAIInput(), makeGameState({ dots: [], ghosts: [] }));
  for (const info of Object.values(state.perDirection)) {
    assert.equal(info.pelletDist, Infinity);
    assert.equal(info.ghostDist, Infinity);
    assert.equal(info.ghostClosing, false);
  }
});

test("buildPredictionState is safe with a missing/partial snapshot", () => {
  for (const gs of [undefined, null, {}, { maze: makeMaze() }, { player: { row: 9, col: 9 } }]) {
    const state = buildPredictionState(makeAIInput(), gs);
    assert.deepEqual(Object.keys(state.perDirection).sort(), ["DOWN", "LEFT", "RIGHT", "UP"]);
    assert.equal(state.perDirection.UP.pelletDist, Infinity);
  }
});

test("buildPredictionState is deterministic, copies arrays and does not mutate its inputs", () => {
  const input = makeAIInput();
  const game = makeGameState();
  const inputBefore = JSON.stringify(input);
  const gameBefore = JSON.stringify(game);

  const a = buildPredictionState(input, game);
  const b = buildPredictionState(input, game);

  assert.deepEqual(a, b);
  assert.notEqual(a.legalDirections, input.legalDirections);
  assert.notEqual(a.recentDirections, input.recentDirections);
  assert.equal(JSON.stringify(input), inputBefore);
  assert.equal(JSON.stringify(game), gameBefore);
});

test("a ghost exactly 5 steps away is closing; 6 steps is not", () => {
  const near = buildPredictionState(makeAIInput(), makeGameState({ ghosts: [{ row: 9, col: 4 }] }));  // 5 LEFT
  const far  = buildPredictionState(makeAIInput(), makeGameState({ ghosts: [{ row: 9, col: 3 }] }));  // 6 LEFT
  assert.equal(near.perDirection.LEFT.ghostDist, 5);
  assert.equal(near.perDirection.LEFT.ghostClosing, true);
  assert.equal(far.perDirection.LEFT.ghostDist, 6);
  assert.equal(far.perDirection.LEFT.ghostClosing, false);
});

test("toWireState replaces Infinity with 99 so JSON never contains null distances", () => {
  const state = buildPredictionState(makeAIInput(), makeGameState());
  assert.equal(JSON.stringify(state).includes("null"), true, "sanity: raw state serialises Infinity as null");

  const wire = toWireState(state);
  assert.equal(wire.perDirection.UP.pelletDist, FAR_DISTANCE);
  assert.equal(wire.perDirection.DOWN.pelletDist, 4);          // finite values untouched
  assert.equal(JSON.stringify(wire).includes("null"), false);
  assert.equal(state.perDirection.UP.pelletDist, Infinity, "toWireState must not mutate its input");
});

// ---------- GameAIAdapter.predictFromEngine ----------
test("predictFromEngine returns null when aiInput is null", async () => {
  const adapter = new GameAIAdapter({ client: makeClient(async () => { throw new Error("must not be called"); }) });
  assert.equal(await adapter.predictFromEngine(null, makeGameState()), null);
});

test("predictFromEngine maps openvino -> OPENVINO and preserves the numeric junctionId", async () => {
  const adapter = new GameAIAdapter({
    client: makeClient(async () => ({ ok: true, status: 200, json: async () => okBody("RIGHT") })),
  });
  const result = await adapter.predictFromEngine(makeAIInput({ junctionId: 42 }), makeGameState());
  assert.deepEqual(result, {
    predictedDirection: "RIGHT", latencyMs: 7.5, device: "NPU", source: "OPENVINO", junctionId: 42,
  });
  assert.equal(typeof result.junctionId, "number");
});

test("predictFromEngine maps js_fallback -> JAVASCRIPT and preserves junctionId", async () => {
  const adapter = new GameAIAdapter({
    client: makeClient(async () => { throw new Error("backend down"); }),
  });
  const aiInput = makeAIInput({ junctionId: 7 });
  const result = await adapter.predictFromEngine(aiInput, makeGameState());

  assert.equal(result.source, "JAVASCRIPT");
  assert.equal(result.device, "JS_HEURISTIC_FALLBACK");
  assert.equal(result.junctionId, 7);
  assert.ok(aiInput.legalDirections.includes(result.predictedDirection));
  assert.equal(typeof result.latencyMs, "number");
});

test("mapResponseToEngine (function and method) maps sources correctly", () => {
  const adapter = new GameAIAdapter({ client: { predict: async () => okBody() } });
  const fb = { prediction: "UP", latency_ms: 0.1, device: "JS_HEURISTIC_FALLBACK", confidence: 0.5, source: "js_fallback" };

  assert.equal(mapResponseToEngine(okBody(), 1).source, "OPENVINO");
  assert.equal(mapResponseToEngine(fb, 1).source, "JAVASCRIPT");
  assert.deepEqual(adapter.mapResponseToEngine(fb, 3), {
    predictedDirection: "UP", latencyMs: 0.1, device: "JS_HEURISTIC_FALLBACK", source: "JAVASCRIPT", junctionId: 3,
  });
});

test("predictFromEngine sends only finite numbers over the wire (no null distances)", async () => {
  let sentBody;
  const adapter = new GameAIAdapter({
    client: makeClient(async (_url, init) => {
      sentBody = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => okBody("DOWN") };
    }),
  });
  const result = await adapter.predictFromEngine(makeAIInput(), makeGameState());

  assert.equal(result.source, "OPENVINO");
  assert.equal(sentBody.junctionId, 42);
  for (const info of Object.values(sentBody.perDirection)) {
    for (const k of ["pelletDist", "ghostDist", "powerPelletDist"]) {
      assert.equal(typeof info[k], "number", `${k} must be a number on the wire`);
    }
    assert.equal(info.powerPelletDist, FAR_DISTANCE);
  }
});

// ---------- GameAIAdapter.updateEnginePrediction ----------
test("updateEnginePrediction calls setAIPrediction with an engine-shaped object", async () => {
  const adapter = new GameAIAdapter({
    client: makeClient(async () => ({ ok: true, status: 200, json: async () => okBody("LEFT") })),
  });
  const received = [];
  const result = await adapter.updateEnginePrediction((p) => received.push(p), makeAIInput(), makeGameState());

  assert.equal(received.length, 1);
  assert.deepEqual(received[0], {
    predictedDirection: "LEFT", latencyMs: 7.5, device: "NPU", source: "OPENVINO", junctionId: 42,
  });
  assert.deepEqual(result, received[0]);
});

test("updateEnginePrediction does nothing when aiInput is null", async () => {
  const adapter = new GameAIAdapter({ client: makeClient(async () => ({ ok: true, json: async () => okBody() })) });
  let called = 0;
  const result = await adapter.updateEnginePrediction(() => { called += 1; }, null, makeGameState());
  assert.equal(result, null);
  assert.equal(called, 0);
});

test("updateEnginePrediction still calls setAIPrediction (JAVASCRIPT, legal direction) when the backend fails", async () => {
  const adapter = new GameAIAdapter({ client: makeClient(async () => { throw new Error("backend down"); }) });
  const received = [];
  const aiInput = makeAIInput({ legalDirections: ["LEFT", "RIGHT"], junctionId: 9 });
  await adapter.updateEnginePrediction((p) => received.push(p), aiInput, makeGameState());

  assert.equal(received.length, 1);
  assert.equal(received[0].source, "JAVASCRIPT");
  assert.equal(received[0].junctionId, 9);
  assert.ok(["LEFT", "RIGHT"].includes(received[0].predictedDirection));
});

test("updateEnginePrediction falls back to JAVASCRIPT when fetch is not available at all", async () => {
  const original = globalThis.fetch;
  delete globalThis.fetch;
  try {
    const adapter = createGameAIAdapter({ clientOptions: { clock: () => 0 } });
    const received = [];
    const aiInput = makeAIInput({ legalDirections: ["UP", "DOWN"] });
    await adapter.updateEnginePrediction((p) => received.push(p), aiInput, makeGameState());

    assert.equal(received.length, 1);
    assert.equal(received[0].source, "JAVASCRIPT");
    assert.ok(["UP", "DOWN"].includes(received[0].predictedDirection));
  } finally {
    globalThis.fetch = original;
  }
});

test("updateEnginePrediction never throws: client error path uses legalDirections[0]", async () => {
  const adapter = new GameAIAdapter({ client: { predict: async () => { throw new Error("boom"); } } });
  const received = [];
  const result = await adapter.updateEnginePrediction(
    (p) => received.push(p),
    makeAIInput({ legalDirections: ["DOWN", "LEFT"], junctionId: 5 }),
    makeGameState()
  );
  assert.deepEqual(result, {
    predictedDirection: "DOWN", latencyMs: 0, device: "JS_HEURISTIC_FALLBACK", source: "JAVASCRIPT", junctionId: 5,
  });
  assert.deepEqual(received, [result]);
});

test("updateEnginePrediction defaults to UP when legalDirections is empty", async () => {
  const adapter = new GameAIAdapter({ client: makeClient(async () => ({ ok: true, json: async () => okBody() })) });
  const received = [];
  const result = await adapter.updateEnginePrediction(
    (p) => received.push(p),
    makeAIInput({ legalDirections: [] }),
    makeGameState()
  );
  assert.equal(result.predictedDirection, "UP");
  assert.equal(result.source, "JAVASCRIPT");
});

test("updateEnginePrediction swallows errors thrown by setAIPrediction", async () => {
  const adapter = new GameAIAdapter({
    client: makeClient(async () => ({ ok: true, status: 200, json: async () => okBody("RIGHT") })),
  });
  const result = await adapter.updateEnginePrediction(
    () => { throw new Error("engine exploded"); }, makeAIInput(), makeGameState()
  );
  assert.equal(result.predictedDirection, "RIGHT");
});