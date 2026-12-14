# PAC-MIND — Intel OpenVINO Backend

## Overview

PAC-MIND uses a trained neural network to predict the player's next movement direction. The backend performs real-time inference using Intel OpenVINO and exposes REST API endpoints through FastAPI.

## Technology Stack

- Python
- FastAPI
- Uvicorn
- Pydantic
- NumPy
- Intel OpenVINO
- ONNX

## Model Architecture

Multilayer Perceptron (MLP):

20 → 64 → 32 → 16 → 4

- Input shape: (1, 20)
- Input type: float32
- Output shape: (1, 4)
- Trainable parameters: 4,020
- Direction order: UP, DOWN, LEFT, RIGHT

## Input Features

The backend converts the request into 20 numerical features:

- Current direction: 4 one-hot features.
- Previous three movement directions: 12 one-hot features.
- Legal direction mask: 4 binary features.

Recent directions must be provided in oldest-to-newest order, excluding the current direction.

Missing history entries are zero-padded.

The perDirection object is accepted and validated but is not used by the frozen movement prediction model.

Illegal directions are masked before calculating the final prediction and confidence.

## Installation

From the repository root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

## Start the Backend

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Base URL: http://127.0.0.1:8000

Swagger documentation: http://127.0.0.1:8000/docs

## API Endpoints

### GET /

Returns backend information.

### GET /health

Example response:

```json
{
  "status": "ok",
  "device": "CPU"
}
```

### POST /predict

Example request:

```json
{
  "junctionId": 12,
  "legalDirections": ["UP", "RIGHT"],
  "currentDirection": "RIGHT",
  "recentDirections": ["UP", "RIGHT"],
  "perDirection": {
    "UP": {
      "pelletDist": 3,
      "ghostDist": 8,
      "powerPelletDist": 99,
      "ghostClosing": false,
      "deadEnd": false
    },
    "RIGHT": {
      "pelletDist": 2,
      "ghostDist": 4,
      "powerPelletDist": 99,
      "ghostClosing": false,
      "deadEnd": false
    }
  }
}
```

Illustrative response:

```json
{
  "prediction": "RIGHT",
  "latency_ms": 0.8837,
  "device": "CPU",
  "confidence": 0.68,
  "source": "openvino"
}
```

Actual latency and confidence depend on the request and execution environment.

## OpenVINO Integration

- The ONNX model is compiled once during application startup.
- Warm-up inference is performed before serving requests.
- Actual execution device is reported.
- CPU is the default verified execution device.
- GPU and NPU selection depend on hardware and runtime support.

Optional GPU selection in PowerShell:

```powershell
$env:OPENVINO_DEVICE = "GPU"
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

GPU and NPU inference have not been validated in the reported benchmark.

## CORS

Supported frontend development origins:

- http://localhost:5173
- http://127.0.0.1:5173

Allowed methods: GET, POST, OPTIONS.

## Testing

Run standalone inference tests:

```powershell
python inference.py
```

With the backend running, open another terminal and run:

```powershell
python test_api.py
```

The script performs API validation, 100 warm-up requests and 200 measured prediction requests.

Results are saved to benchmark_results.json.

## Verified Performance

Tested on Intel Core i7-13620H using OpenVINO CPU inference.

| Metric | Result |
|---|---:|
| Synthetic dataset size | 20,000 |
| Simulated players | 500 |
| Model test accuracy | 62.53% |
| Baseline accuracy | 38.37% |
| Improvement | 24.17 percentage points |
| ONNX size | 17.01 KB |
| Inference tests passed | 10/10 |
| API tests passed | 15/15 |
| Benchmark requests | 200 |
| Average backend processing | 0.8837 ms |
| Average HTTP round-trip | 15.2331 ms |
| P95 HTTP latency | 26.8284 ms |
| Maximum HTTP latency | 31.2728 ms |
| Requests within 80 ms | 200/200 |
| Timeout rate | 0% |

## Fallback Handling

The frontend uses its JavaScript heuristic fallback when the backend is unavailable, returns an invalid response, or exceeds the 80 ms timeout.

Invalid inputs return HTTP 422. OpenVINO inference failures return HTTP 503.

Although currentDirection is optional in the shared request schema, it is necessary for this trained model. Missing currentDirection activates the fallback through HTTP 422.

## Limitations

- The model is trained on synthetic movement data.
- Real human gameplay accuracy has not yet been established.
- Maze distance and ghost proximity features are not used by the frozen neural network.
- The reported benchmark uses sequential localhost HTTP requests.
- GPU and NPU performance require separate validation.
- The model does not retrain during gameplay.
- End-to-end browser and HUD verification is pending.

## Development

The trained model is frozen. Backend inference uses the exported ONNX model without modifying its weights.