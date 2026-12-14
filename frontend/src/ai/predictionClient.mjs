// predictionClient.mjs
// Fetch wrapper for POST /predict with timeout, validation, circuit breaker
// and automatic JS fallback. Contract v1.0.

import { DIRECTIONS, heuristicPredict, validateState } from "./heuristicPredictor.mjs";

export const FALLBACK_DEVICE = "JS_HEURISTIC_FALLBACK";
export const FALLBACK_SOURCE = "js_fallback";

export const CLIENT_DEFAULTS = Object.freeze({
  baseUrl: "http://127.0.0.1:8000",
  timeoutMs: 80,
  failureThreshold: 3,
  cooldownMs: 30_000,
});

const BACKEND_DEVICES = new Set(["CPU", "GPU", "NPU"]);

function highResNow() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/**
 * True only if `body` fully matches the contract AND its prediction is legal
 * for the state that was sent.
 */
export function isValidBackendResponse(body, legalDirections) {
  if (body === null || typeof body !== "object") return false;
  if (!DIRECTIONS.includes(body.prediction)) return false;
  if (!legalDirections.includes(body.prediction)) return false;
  if (typeof body.latency_ms !== "number" || !Number.isFinite(body.latency_ms) || body.latency_ms < 0) return false;
  if (!BACKEND_DEVICES.has(body.device)) return false;
  if (typeof body.confidence !== "number" || !Number.isFinite(body.confidence) ||
      body.confidence < 0 || body.confidence > 1) return false;
  if (body.source !== "openvino") return false;
  return true;
}

export class PredictionClient {
  #baseUrl;
  #timeoutMs;
  #failureThreshold;
  #cooldownMs;
  #fetchImpl;
  #clock;           // millisecond clock used by the circuit breaker (injectable for tests)
  #failures = 0;    // consecutive failures
  #openedAt = null; // clock() value when the circuit opened, or null when closed
  #probing = false; // true while a half-open probe request is in flight

  /**
   * @param {object} [options]
   * @param {string} [options.baseUrl]
   * @param {number} [options.timeoutMs]        default 80
   * @param {number} [options.failureThreshold] default 3
   * @param {number} [options.cooldownMs]       default 30000
   * @param {Function} [options.fetchImpl]      default globalThis.fetch (bound)
   * @param {Function} [options.clock]          default performance.now
   */
  constructor(options = {}) {
    const o = { ...CLIENT_DEFAULTS, ...options };
    this.#baseUrl = String(o.baseUrl).replace(/\/+$/, "");
    this.#timeoutMs = o.timeoutMs;
    this.#failureThreshold = o.failureThreshold;
    this.#cooldownMs = o.cooldownMs;
    this.#fetchImpl =
      options.fetchImpl ??
      (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this.#clock = options.clock ?? highResNow;
  }

  /** "closed" (normal) | "open" (skipping backend) | "half-open" (cooldown over, probing) */
  get circuitState() {
    if (this.#openedAt === null) return "closed";
    return this.#clock() - this.#openedAt >= this.#cooldownMs ? "half-open" : "open";
  }

  /** Snapshot for debugging / HUD. */
  getStatus() {
    return {
      state: this.circuitState,
      consecutiveFailures: this.#failures,
      cooldownRemainingMs:
        this.#openedAt === null
          ? 0
          : Math.max(0, this.#cooldownMs - (this.#clock() - this.#openedAt)),
    };
  }

  /**
   * Returns a contract response. Never throws for runtime problems (network,
   * timeout, bad response, open circuit); those all produce the JS fallback.
   * Only throws a TypeError if the caller passes an invalid PredictionState
   * (a programming error, e.g. missing legalDirections).
   */
  async predict(state) {
    validateState(state);

    const state0 = this.circuitState;
    if (state0 === "open") return this.#fallback(state);
    if (state0 === "half-open") {
      if (this.#probing) return this.#fallback(state); // only one probe at a time
      this.#probing = true;
    }

    try {
      const body = await this.#callBackend(state);
      if (!isValidBackendResponse(body, state.legalDirections)) {
        throw new Error("Malformed or illegal backend response");
      }
      this.#onSuccess();
      return body; // returned unchanged
    } catch {
      this.#onFailure();
      return this.#fallback(state);
    }
  }

  async #callBackend(state) {
    if (!this.#fetchImpl) throw new Error("fetch is not available");

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Backend timeout after ${this.#timeoutMs} ms`));
      }, this.#timeoutMs);
    });

    const work = (async () => {
      const res = await this.#fetchImpl(`${this.#baseUrl}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
        signal: controller.signal,
      });
      if (!res || !res.ok) throw new Error(`Backend HTTP error ${res ? res.status : "none"}`);
      return res.json();
    })();

    try {
      // Race guards against fetch implementations that ignore the abort signal.
      return await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  #onSuccess() {
    this.#failures = 0;
    this.#openedAt = null;
    this.#probing = false;
  }

  #onFailure() {
    this.#failures += 1;
    this.#probing = false;
    if (this.#failures >= this.#failureThreshold) {
      this.#openedAt = this.#clock(); // (re)open; also re-opens after a failed half-open probe
    }
  }

  #fallback(state) {
    const t0 = highResNow();
    const { prediction, confidence } = heuristicPredict(state);
    const latency = highResNow() - t0;
    return {
      prediction,
      latency_ms: Math.round(latency * 1000) / 1000,
      device: FALLBACK_DEVICE,
      confidence,
      source: FALLBACK_SOURCE,
    };
  }
}

export function createPredictionClient(options) {
  return new PredictionClient(options);
}