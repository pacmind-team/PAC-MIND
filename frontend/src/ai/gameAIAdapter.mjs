// gameAIAdapter.mjs
// Connects the prediction client to the core game engine (Member 1).
//
// Two entry points:
//   predictNextTurn(state)                          -> contract-style engine result (original API, unchanged)
//   predictFromEngine / updateEnginePrediction(...) -> takes getAIInput()/getGameState() output and produces
//        { predictedDirection, latencyMs, device, source: "OPENVINO" | "JAVASCRIPT", junctionId }

import { heuristicPredict } from "./heuristicPredictor.mjs";
import { PredictionClient, FALLBACK_DEVICE, FALLBACK_SOURCE } from "./predictionClient.mjs";
import { buildPredictionState, toWireState } from "./stateBuilder.mjs";

/** Pure mapping: contract response -> engine result (keeps the contract's lowercase `source`). */
export function toEngineResult(response, junctionId) {
  return {
    predictedDirection: response.prediction,
    latencyMs: response.latency_ms,
    device: response.device,
    source: response.source,
    junctionId,
  };
}

/** Pure mapping for the engine's setAIPrediction(): source becomes "OPENVINO" | "JAVASCRIPT". */
export function mapResponseToEngine(response, junctionId) {
  const engineSource = response.source === "js_fallback" ? "JAVASCRIPT" : "OPENVINO";
  return {
    predictedDirection: response.prediction,
    latencyMs: response.latency_ms,
    device: response.device,
    source: engineSource,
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

/** Last-resort engine result when something unexpected throws inside predictFromEngine. */
function engineErrorFallback(aiInput) {
  const legal = Array.isArray(aiInput?.legalDirections) ? aiInput.legalDirections : [];
  return {
    predictedDirection: legal[0] || "UP",
    latencyMs: 0,
    device: FALLBACK_DEVICE,
    source: "JAVASCRIPT",
    junctionId: aiInput?.junctionId,
  };
}

export class GameAIAdapter {
  /**
   * @param {object} [options]
   * @param {{predict: Function}} [options.client]  inject a client (tests); default: new PredictionClient
   * @param {object} [options.clientOptions]        passed to PredictionClient when no client given
   */
  constructor(options = {}) {
    this.client = options.client ?? new PredictionClient(options.clientOptions);

    // Arrow property so it can be destructured: const { predictNextTurn } = adapter
    this.predictNextTurn = async (state) => {
      const junctionId = state?.junctionId ?? null;
      try {
        return toEngineResult(await this.client.predict(state), junctionId);
      } catch {
        return emergencyFallback(state, junctionId);
      }
    };
  }

  /** Same as the exported mapResponseToEngine(), handy when you only hold the adapter. */
  mapResponseToEngine(response, junctionId) {
    return mapResponseToEngine(response, junctionId);
  }

  /**
   * @returns {Promise<object|null>} engine-shaped prediction, or null when aiInput is null (not at a junction)
   */
  async predictFromEngine(aiInput, gameState) {
    if (!aiInput) return null;
    const state = buildPredictionState(aiInput, gameState);
    const response = await this.client.predict(toWireState(state));
    return mapResponseToEngine(response, aiInput.junctionId);
  }

  /**
   * Call from the game loop when getAIInput() is non-null. Never throws.
   * @param {(prediction: object) => void} setAIPrediction  the engine's setAIPrediction
   * @returns {Promise<object|null>} what was passed to setAIPrediction, or null if there was nothing to do
   */
  async updateEnginePrediction(setAIPrediction, aiInput, gameState) {
    let result;
    try {
      result = await this.predictFromEngine(aiInput, gameState);
    } catch {
      result = engineErrorFallback(aiInput);
    }
    if (result === null) return null;

    try {
      setAIPrediction(result);
    } catch {
      // The engine rejected or failed on it; never let that escape into the game loop.
    }
    return result;
  }
}

/** Original factory, kept for backwards compatibility: returns { predictNextTurn, client, ...new methods }. */
export function createGameAIAdapter(options = {}) {
  return new GameAIAdapter(options);
}