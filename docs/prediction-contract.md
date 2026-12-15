# PAC-MIND Prediction Contract

**Version v1.0 — LOCKED.** Do not change field names, directions or schemas without agreement from all four members.

This document is the single source of truth for how the game, the JS fallback and the OpenVINO backend talk to each other.

## Who owns what

| Member | Role | Touches |
|---|---|---|
| 1 | Core game engine | `frontend/src/game/` (builds `PredictionState`, consumes the engine result) |
| 2 | AI + OpenVINO backend | `backend/`, `ai-model/` (implements `POST /predict`, `GET /health`) |
| 3 | 3D frontend / UI | `frontend/` Vite + Three.js, HUD |
| 4 | Integration | `frontend/src/ai/`, `frontend/tests/ai/`, `docs/` |

## 1. Direction convention

Directions are always **uppercase strings**: `"UP"`, `"DOWN"`, `"LEFT"`, `"RIGHT"`. Lowercase or other values are invalid everywhere.

## 2. PredictionState (frontend → `/predict` and → JS fallback)

```json
{
  "junctionId": "J-7-9",
  "legalDirections": ["UP", "DOWN", "LEFT"],
  "perDirection": {
    "UP":   { "pelletDist": 3, "ghostDist": 8, "powerPelletDist": 12, "ghostClosing": false, "deadEnd": false },
    "DOWN": { "pelletDist": 5, "ghostDist": 6, "powerPelletDist": 15, "ghostClosing": true,  "deadEnd": false },
    "LEFT": { "pelletDist": 2, "ghostDist": 4, "powerPelletDist": 10, "ghostClosing": true,  "deadEnd": true  }
  }
}
```

| Field | Type | Meaning |
|---|---|---|
| `junctionId` | string | Unique id of the junction, e.g. `"J-7-9"` (row 7, column 9 is a convention, any unique string works). |
| `legalDirections` | array of directions | Directions the player can actually take here. **Required, non-empty.** The prediction must be one of these. |
| `perDirection` | object | One entry per legal direction, keyed by direction. |
| `perDirection.<D>.pelletDist` | number (tiles) | Distance to the nearest pellet in that direction. |
| `perDirection.<D>.ghostDist` | number (tiles) | Distance to the nearest ghost in that direction. |
| `perDirection.<D>.powerPelletDist` | number (tiles) | Distance to the nearest power pellet in that direction. |
| `perDirection.<D>.ghostClosing` | boolean | `true` if a ghost is approaching along this direction. |
| `perDirection.<D>.deadEnd` | boolean | `true` if this direction leads to a dead end. |

If a distance is not known, send a large number (e.g. 99). The JS fallback treats missing or non-numeric distances as 99.

## 3. Prediction response (identical from OpenVINO and JS fallback)

```json
{
  "prediction": "LEFT",
  "latency_ms": 12.4,
  "device": "NPU",
  "confidence": 0.81,
  "source": "openvino"
}
```

| Field | Type | Allowed values / meaning |
|---|---|---|
| `prediction` | string | `"UP"` \| `"DOWN"` \| `"LEFT"` \| `"RIGHT"`. Must be in the request's `legalDirections`. |
| `latency_ms` | number ≥ 0 | Inference time in milliseconds. |
| `device` | string | `"CPU"` \| `"GPU"` \| `"NPU"` \| `"JS_HEURISTIC_FALLBACK"` |
| `confidence` | number 0–1 | Probability of the predicted direction. |
| `source` | string | `"openvino"` \| `"js_fallback"` |

Rules:
- `source: "openvino"` always comes with `device` of `CPU`, `GPU` or `NPU`.
- `source: "js_fallback"` always comes with `device: "JS_HEURISTIC_FALLBACK"`.

## 4. Endpoints (Member 2 implements)

### `POST /predict`
Body: `PredictionState`. Response: the prediction response above. Content-Type `application/json`.

### `GET /health`
```json
{ "status": "ok", "device": "NPU" }
```

**Backend notes for Member 2:**
- Enable **CORS** for the Vite dev origin (and `*` for the demo is fine), because the browser calls the backend directly.
- The JSON request triggers a CORS preflight, so enable it to answer fast. The client timeout is only 80 ms.

## 5. Fallback behaviour (implemented in `predictionClient.mjs`)

The frontend falls back to the JS heuristic when any of these happen:
- network error or fetch unavailable
- timeout (default **80 ms**, via `AbortController`)
- non-2xx HTTP status
- malformed response (missing fields, wrong types, unknown device, `source` not `"openvino"`)
- `prediction` not in `legalDirections`
- circuit breaker is open

The fallback returns the **exact same schema**, with `device = "JS_HEURISTIC_FALLBACK"` and `source = "js_fallback"`.

### Heuristic (deterministic)
Each legal direction gets a score:
- `+` attraction to the nearest pellet
- `−` repulsion from the nearest ghost (stronger as it gets closer)
- `+` attraction to the power pellet when a ghost is close (within 6 tiles)
- `−` penalty if `ghostClosing`
- `−` penalty if `deadEnd` and a ghost is close

Scores go through a numerically stable softmax. `confidence` is the top probability rounded to 3 decimals. Same input always gives the same `prediction` and `confidence`. With only one legal direction, it returns that direction with confidence `1.0`.

Example (the state in section 2): `{ prediction: "UP", confidence: 0.906 }`.

## 6. Circuit breaker defaults

| Setting | Default |
|---|---|
| Request timeout | 80 ms |
| Failures to open | 3 consecutive |
| Cooldown (open) | 30 s |
| After cooldown | **half-open**: one probe request is allowed |

- Any success resets the failure count and closes the circuit.
- A failed half-open probe re-opens the circuit for another full cooldown.
- While open, the backend is not called at all.

## 7. Adapter mapping (`gameAIAdapter.mjs` → Member 1's engine)

The engine receives:

```json
{ "predictedDirection": "LEFT", "latencyMs": 12.4, "device": "NPU", "source": "openvino", "junctionId": "J-7-9" }
```

| Engine field | Comes from |
|---|---|
| `predictedDirection` | `response.prediction` |
| `latencyMs` | `response.latency_ms` |
| `device` | `response.device` |
| `source` | `response.source` |
| `junctionId` | `state.junctionId` (the response does not carry it) |

Entry point: `adapter.predictNextTurn(state)` returns a Promise of the object above. It never rejects. If the state is unusable (e.g. empty `legalDirections`), `predictedDirection` is `null` and the engine should ignore the prediction for that junction.

## 8. HUD rule (Member 3)

- `source === "openvino"` → show `AI: OpenVINO (<device>)`
- `source === "js_fallback"` → show `AI: JS Fallback`

---
**Version v1.0 — locked.**