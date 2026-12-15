# PAC-MIND

3D Pac-Man remake where ghosts use **Intel OpenVINO AI** to predict player movement, with a **JavaScript heuristic fallback** when the AI backend is unavailable.

![PAC-MIND home screen](docs/screenshots/home.png)

![PAC-MIND gameplay with Intel OpenVINO active](docs/screenshots/gameplay-openvino.png)

## Features

- 3D neon maze (Three.js) — 19×19 grid, 220 collectible dots, 4 ghosts, 3 lives, score, Easy / Medium / Hard difficulty
- Four ghost strategies with A* pathfinding and AI-predicted interception at junctions
- Intel OpenVINO CPU inference through a FastAPI backend (on-device, works offline)
- Automatic JavaScript heuristic fallback with timeout + circuit breaker — gameplay never stalls
- Live AI HUD showing mode (`OpenVINO Active` / `JS Fallback`), device, inference latency, and prediction
- Home screen, How It Works, About, difficulty selection, pause, game over, restart

## How our AI works

At each junction the game engine exposes `getAIInput()` (`currentDirection`, `recentDirections`, `legalDirections`, `junctionId`) and `getGameState()`. `frontend/src/ai/stateBuilder.mjs` computes per-direction features (nearest pellet distance, nearest ghost distance, `ghostClosing`, `deadEnd`) using BFS on the maze.

The frontend sends to `POST /predict`:

```json
{
  "junctionId": 12,
  "currentDirection": "RIGHT",
  "recentDirections": ["UP", "RIGHT"],
  "legalDirections": ["UP", "DOWN", "RIGHT"],
  "perDirection": {
    "UP": { "pelletDist": 3, "ghostDist": 8, "powerPelletDist": 99, "ghostClosing": false, "deadEnd": false }
  }
}
```

**Model:** 20 float32 inputs — current direction (4 one-hot), last three movement directions (12 one-hot), legal-direction mask (4) — with **1,268 trainable parameters**, exported to ONNX (**17.01 KB**) and executed with **Intel OpenVINO on CPU**. Illegal directions are masked before argmax.

**Accuracy:** **62.53%** on the synthetic test set vs **38.37% baseline**, an improvement of **24.17 percentage points**. The baseline is a no-history heuristic: keep moving in the current direction if it is legal, otherwise take the first legal direction (UP, DOWN, LEFT, RIGHT order).

**Fallback:** `frontend/src/ai/predictionClient.mjs` wraps `fetch` with an **80 ms timeout**, response schema validation, and a **circuit breaker** (3 consecutive failures → open for 30 s → half-open probe; resets on success). On any failure a deterministic JavaScript heuristic (per-direction scoring + stable softmax) returns the same response schema with `device: "JS_HEURISTIC_FALLBACK"` and `source: "js_fallback"`. The game loop never waits on the network: A* routing keeps running and stale junction IDs are rejected by the engine.

See [`docs/prediction-contract.md`](docs/prediction-contract.md) for the locked v1.0 API contract.

## Measured results

| Metric | Value |
|---|---|
| Model test accuracy | 62.53% vs 38.37% baseline (+24.17 pp; baseline = continue-current-direction heuristic, no history) |
| Trainable parameters | 1,268 |
| ONNX model size | 17.01 KB |
| OpenVINO device | CPU (on-device) |
| Backend inference latency | ~0.68–0.96 ms |
| HTTP round trip (200 requests) | 15.23 ms avg, 26.83 ms P95, max 31.27 ms |
| Requests within 80 ms timeout | 200 / 200 (0% timeouts) |
| Automated tests | 51/51 AI + integration, 9/9 game engine |

## How to run on Windows

Requirements: Python 3.10–3.13, Node 18+ (tested on Node 24).

### Backend (Terminal 1)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Verify: `http://127.0.0.1:8000/health` → `{"status":"ok","device":"CPU"}`

### Frontend (Terminal 2)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### Run the tests

```powershell
node --test frontend/tests/ai/predictionClient.test.mjs frontend/tests/ai/engineIntegration.test.mjs
node --test frontend/tests/game.test.js
```

## How to demo the fallback

1. Start the backend and frontend. Play to a junction → HUD shows **OpenVINO Active**, DEVICE `CPU`, inference latency ~1 ms, prediction changing.
2. Press `Ctrl+C` in the backend terminal to stop the backend. Keep playing → HUD switches to **JS Fallback** / `JS_HEURISTIC_FALLBACK`; the game keeps running.
3. Restart the backend (`python -m uvicorn main:app --host 127.0.0.1 --port 8000`). After the ~30 s circuit cooldown, the next junction flips back to **OpenVINO Active** — no page refresh required.

## Intel OpenVINO usage

Intel OpenVINO loads and runs the movement-prediction ONNX model on-device on CPU inside the FastAPI backend (`POST /predict`). All inference runs locally on the Intel PC, works offline, and no player data leaves the machine. The backend reports the actual selected device and measured latency; the HUD displays OpenVINO Active + device + latency.

## Hosted link note

The hosted frontend deployment runs the game with the **JavaScript fallback** unless your local backend is running at `http://127.0.0.1:8000`. Chrome may prompt for Local Network Access permission when the HTTPS page calls a service on your own machine — click Allow. For the full OpenVINO demo, run from `http://localhost:5173` with the backend running.

## Tech stack

- Frontend: Three.js, Vite, vanilla JavaScript ES modules
- Backend: FastAPI, Pydantic, OpenVINO, ONNX, NumPy
- Model training/export: PyTorch (`ai-model/`)

## Team roles

- **Member 1** — Core game engine (maze, movement, A* pathfinding, ghosts, collisions, scoring)
- **Member 2** — AI model training/export + Intel OpenVINO FastAPI backend
- **Member 3** — 3D frontend, UI/UX, HUD
- **Member 4** — Integration (AI adapter, state builder), JavaScript fallback + circuit breaker, tests, GitHub coordination, deployment, submission

## Documentation

- [`docs/prediction-contract.md`](docs/prediction-contract.md) — locked v1.0 API contract
- [`backend/README.md`](backend/README.md) — backend API and benchmarks
- [`ai-model/`](ai-model/) — dataset generation, training, ONNX export scripts