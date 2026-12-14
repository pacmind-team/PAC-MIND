// heuristicPredictor.mjs
// Deterministic JS fallback predictor for PAC-MIND (contract v1.0).
// Pure functions, no I/O, no randomness, no dependencies.

/** Canonical direction order. Also used as the deterministic tie-break order. */
export const DIRECTIONS = Object.freeze(["UP", "DOWN", "LEFT", "RIGHT"]);

/** Tunable weights. Frozen so every caller sees identical behaviour. */
export const HEURISTIC_CONFIG = Object.freeze({
  farDistance: 99,        // used when a distance is missing / not a finite number
  ghostNearThreshold: 6,  // a ghost within this many tiles counts as "close"
  pelletWeight: 4,        // attraction to nearest pellet
  ghostWeight: 6,         // repulsion from nearest ghost
  powerPelletWeight: 3,   // attraction to power pellet (only when ghost is close)
  ghostClosingPenalty: 2, // penalty when the ghost is closing in along this direction
  deadEndPenalty: 3,      // penalty for dead end (only when ghost is close)
});

/**
 * Validates a PredictionState. Throws a TypeError with a clear message
 * if legalDirections is missing, empty or contains an unknown direction.
 */
export function validateState(state) {
  if (state === null || typeof state !== "object") {
    throw new TypeError("PredictionState must be an object");
  }
  const legal = state.legalDirections;
  if (!Array.isArray(legal) || legal.length === 0) {
    throw new TypeError("PredictionState.legalDirections must be a non-empty array");
  }
  for (const d of legal) {
    if (!DIRECTIONS.includes(d)) {
      throw new TypeError(
        `Invalid direction "${d}" in legalDirections (expected one of ${DIRECTIONS.join(", ")})`
      );
    }
  }
}

function safeDistance(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : HEURISTIC_CONFIG.farDistance;
}

/** Raw (pre-softmax) score for one direction. Higher = more likely the player goes there. */
export function scoreDirection(info) {
  const c = HEURISTIC_CONFIG;
  const m = info !== null && typeof info === "object" ? info : {};
  const pellet = safeDistance(m.pelletDist);
  const ghost = safeDistance(m.ghostDist);
  const power = safeDistance(m.powerPelletDist);
  const ghostClose = ghost <= c.ghostNearThreshold;

  let score = 0;
  score += c.pelletWeight / (1 + pellet);                // + nearest pellet
  score -= c.ghostWeight / (1 + ghost);                  // - nearest ghost (grows as it shrinks)
  if (ghostClose) score += c.powerPelletWeight / (1 + power); // + power pellet when threatened
  if (m.ghostClosing === true) score -= c.ghostClosingPenalty; // - ghost closing in
  if (m.deadEnd === true && ghostClose) score -= c.deadEndPenalty; // - dead end under threat
  return score;
}

/** Numerically stable softmax (subtracts the max before exponentiating). */
export function softmax(scores) {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

/**
 * Predicts the player's next direction.
 * @param {object} state PredictionState (see docs/prediction-contract.md)
 * @returns {{prediction: string, confidence: number}}
 * @throws {TypeError} if the state is invalid
 */
export function heuristicPredict(state) {
  validateState(state);

  // De-duplicate and put in canonical order so results never depend on input order.
  const legal = DIRECTIONS.filter((d) => state.legalDirections.includes(d));

  if (legal.length === 1) {
    return { prediction: legal[0], confidence: 1.0 };
  }

  const perDirection = state.perDirection ?? {};
  const probs = softmax(legal.map((d) => scoreDirection(perDirection[d])));

  let best = 0;
  for (let i = 1; i < probs.length; i++) {
    if (probs[i] > probs[best]) best = i; // strict ">" => ties go to canonical order
  }

  return {
    prediction: legal[best],
    confidence: Math.round(probs[best] * 1000) / 1000,
  };
}