import { PredictionClient } from '../frontend/src/ai/predictionClient.mjs';

const baseUrl = process.env.AI_BASE_URL || 'http://127.0.0.1:8000';

const state = {
  junctionId: 12,
  currentDirection: 'RIGHT',
  recentDirections: ['UP', 'RIGHT'],
  legalDirections: ['UP', 'DOWN', 'RIGHT'],
  perDirection: {
    UP:    { pelletDist: 3, ghostDist: 8, powerPelletDist: 99, ghostClosing: false, deadEnd: false },
    DOWN:  { pelletDist: 5, ghostDist: 6, powerPelletDist: 99, ghostClosing: true,  deadEnd: false },
    RIGHT: { pelletDist: 2, ghostDist: 4, powerPelletDist: 99, ghostClosing: true,  deadEnd: true  },
  },
};

// 1) Health
try {
  const res = await fetch(`${baseUrl}/health`);
  console.log('GET /health ->', res.status, await res.json());
} catch (e) {
  console.error('Health failed:', e.message);
  process.exit(1);
}

// 2) Live predict via PredictionClient
const client = new PredictionClient({ baseUrl });
const r1 = await client.predict(state);
console.log('POST /predict ->', r1);
if (r1.source !== 'openvino') {
  console.error('Expected openvino source, got fallback');
  process.exit(1);
}
if (!state.legalDirections.includes(r1.prediction)) {
  console.error('Prediction not in legalDirections');
  process.exit(1);
}

// 3) Forced fallback (unreachable backend)
const fallbackClient = new PredictionClient({
  baseUrl: 'http://127.0.0.1:9999',
  timeoutMs: 80,
});
const r2 = await fallbackClient.predict(state);
console.log('Forced fallback ->', r2);
if (r2.source !== 'js_fallback' || r2.device !== 'JS_HEURISTIC_FALLBACK') {
  console.error('Fallback contract mismatch');
  process.exit(1);
}

console.log('SMOKE TEST OK');