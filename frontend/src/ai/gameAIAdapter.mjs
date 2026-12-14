// gameAIAdapter.mjs
// Maps the contract response to the core game engine interface (Member 1):
//   { predictedDirection, latencyMs, device, source, junctionId }

import { heuristicPredict } from "./heuristicPredictor.mjs";
import { PredictionClient, FALLBACK_DEVICE, FALLBACK_SOURCE } from "./predictionClient.mjs";

/** Pure mapping: contract response -> engine result. */
export function toEngineResult(response, junctionId) {
  return {
    predictedDirection: response.prediction,
    latencyMs: response.latency_ms,
    device: response.device,
    source: response.source,
    junctionId,
  };
}

function emergencyFallback(state, junctionId) {
  try {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const { prediction } = heuristicPredict(state);
    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return toEngineResult(
      { prediction, latency_ms: t1 - t0, device: FALLBACK_DEVICE, source: FALLBACK_SOURCE },
      junctionId
    );
  } catch {
    // State was unusable (e.g. no legal directions): tell the engine "no prediction"
    // instead of crashing the game loop.
    return {
      predictedDirection: null,
      latencyMs: 0,
      device: FALLBACK_DEVICE,
      source: FALLBACK_SOURCE,
      junctionId,
    };
  }
}

/**
 * @param {object} [options]
 * @param {{predict: Function}} [options.client]  inject a client (tests); default: new PredictionClient
 * @param {object} [options.clientOptions]        passed to PredictionClient when no client given
 * @returns {{ predictNextTurn: (state) => Promise<object>, client: object }}
 */
export function createGameAIAdapter(options = {}) {
  const client = options.client ?? new PredictionClient(options.clientOptions);

  async function predictNextTurn(state) {
    const junctionId = state?.junctionId ?? null;
    try {
      return toEngineResult(await client.predict(state), junctionId);
    } catch {
      return emergencyFallback(state, junctionId);
    }
  }

  return { predictNextTurn, client };
}