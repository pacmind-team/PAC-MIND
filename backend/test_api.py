
import json
import time
import copy
import statistics
from urllib.request import Request, urlopen
from urllib.error import HTTPError


BASE_URL = "http://127.0.0.1:8000"

WARMUP_REQUESTS = 100
BENCHMARK_REQUESTS = 200

DIRECTIONS = ["UP", "DOWN", "LEFT", "RIGHT"]


# ==========================================
# SAMPLE REQUEST
# ==========================================

SAMPLE = {
    "junctionId": 12,
    "legalDirections": ["UP", "DOWN", "RIGHT"],
    "currentDirection": "RIGHT",
    "recentDirections": ["UP", "RIGHT", "RIGHT"],
    "perDirection": {
        "UP": {
            "pelletDist": 3,
            "ghostDist": 8,
            "powerPelletDist": 99,
            "ghostClosing": False,
            "deadEnd": False
        },
        "DOWN": {
            "pelletDist": 5,
            "ghostDist": 6,
            "powerPelletDist": 99,
            "ghostClosing": True,
            "deadEnd": False
        },
        "RIGHT": {
            "pelletDist": 2,
            "ghostDist": 4,
            "powerPelletDist": 99,
            "ghostClosing": False,
            "deadEnd": False
        }
    }
}


# ==========================================
# HTTP REQUEST HELPER
# ==========================================

def request_api(path, method="GET",
                body=None, headers=None):

    request_headers = {
        "Content-Type": "application/json"
    }

    if headers:
        request_headers.update(headers)

    data = None

    if body is not None:
        data = json.dumps(body).encode("utf-8")

    request = Request(
        BASE_URL + path,
        data=data,
        headers=request_headers,
        method=method
    )

    start = time.perf_counter()

    try:
        with urlopen(request, timeout=5) as response:

            raw = response.read().decode("utf-8")
            status = response.status
            response_headers = dict(response.headers)

    except HTTPError as error:

        raw = error.read().decode("utf-8")
        status = error.code
        response_headers = dict(error.headers)

    elapsed_ms = (
        time.perf_counter() - start
    ) * 1000

    try:
        result = json.loads(raw)

    except json.JSONDecodeError:
        result = raw

    return status, result, elapsed_ms, response_headers


# ==========================================
# RESPONSE VALIDATION
# ==========================================

def validate_prediction(result, legal):

    expected_fields = {
        "prediction",
        "latency_ms",
        "device",
        "confidence",
        "source"
    }

    assert set(result.keys()) == expected_fields

    assert result["prediction"] in legal

    assert result["device"] in [
        "CPU", "GPU", "NPU"
    ]

    assert result["source"] == "openvino"

    assert isinstance(
        result["latency_ms"], (int, float)
    )

    assert isinstance(
        result["confidence"], (int, float)
    )

    assert result["latency_ms"] >= 0

    assert 0 <= result["confidence"] <= 1


# ==========================================
# API TESTS
# ==========================================

def run_tests():

    print("=" * 60)
    print("PAC-MIND API VALIDATION")
    print("=" * 60)

    passed = 0

    # Test 1: Health endpoint
    status, result, _, _ = request_api("/health")

    assert status == 200
    assert result["status"] == "ok"
    assert result["device"] in ["CPU", "GPU", "NPU"]

    device = result["device"]

    print("1. Health endpoint: PASSED")
    print("   Actual device:", device)

    passed += 1

    # Test 2: Normal prediction
    status, result, _, _ = request_api(
        "/predict", "POST", SAMPLE
    )

    assert status == 200

    validate_prediction(
        result, SAMPLE["legalDirections"]
    )

    print("2. Normal prediction: PASSED")
    print(json.dumps(result, indent=4))

    passed += 1

    # Test 3: String junction ID
    body = copy.deepcopy(SAMPLE)
    body["junctionId"] = "J-7-9"

    status, result, _, _ = request_api(
        "/predict", "POST", body
    )

    assert status == 200

    validate_prediction(
        result, body["legalDirections"]
    )

    print("3. String junction ID: PASSED")

    passed += 1

    # Test 4: Empty history
    body = copy.deepcopy(SAMPLE)
    body["recentDirections"] = []

    status, result, _, _ = request_api(
        "/predict", "POST", body
    )

    assert status == 200

    validate_prediction(
        result, body["legalDirections"]
    )

    print("4. Empty movement history: PASSED")

    passed += 1

    # Test 5: Single legal direction
    body = copy.deepcopy(SAMPLE)

    body["legalDirections"] = ["UP"]

    body["perDirection"] = {
        "UP": body["perDirection"]["UP"]
    }

    status, result, _, _ = request_api(
        "/predict", "POST", body
    )

    assert status == 200

    validate_prediction(result, ["UP"])

    assert result["prediction"] == "UP"
    assert result["confidence"] == 1.0

    print("5. Single legal direction: PASSED")

    passed += 1

    # Test 6: Unknown fields ignored
    body = copy.deepcopy(SAMPLE)
    body["extraField"] = "ignored"

    status, result, _, _ = request_api(
        "/predict", "POST", body
    )

    assert status == 200

    validate_prediction(
        result, body["legalDirections"]
    )

    print("6. Unknown fields ignored: PASSED")

    passed += 1

    # Invalid request tests
    invalid_cases = []

    body = copy.deepcopy(SAMPLE)
    body["legalDirections"] = []
    invalid_cases.append(
        ("Empty legal directions", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["currentDirection"] = "INVALID"
    invalid_cases.append(
        ("Invalid current direction", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["currentDirection"] = "right"
    invalid_cases.append(
        ("Lowercase direction", body)
    )

    body = copy.deepcopy(SAMPLE)
    body.pop("currentDirection")
    invalid_cases.append(
        ("Missing current direction", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["recentDirections"] = ["UP"] * 4
    invalid_cases.append(
        ("History longer than 3", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["legalDirections"] = ["UP", "UP"]
    invalid_cases.append(
        ("Duplicate legal directions", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["perDirection"].pop("UP")
    invalid_cases.append(
        ("Missing direction features", body)
    )

    body = copy.deepcopy(SAMPLE)
    body["perDirection"]["UP"]["ghostDist"] = -1
    invalid_cases.append(
        ("Negative distance", body)
    )

    for name, body in invalid_cases:

        status, _, _, _ = request_api(
            "/predict", "POST", body
        )

        assert status == 422, (
            f"{name}: Expected 422, got {status}"
        )

        passed += 1

        print(f"{passed}. {name}: PASSED")

    # CORS preflight
    status, _, latency, headers = request_api(
        "/predict",
        "OPTIONS",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers":
                "Content-Type"
        }
    )

    headers = {
        key.lower(): value
        for key, value in headers.items()
    }

    assert status == 200

    assert headers.get(
        "access-control-allow-origin"
    ) == "http://localhost:5173"

    assert "POST" in headers.get(
        "access-control-allow-methods", ""
    )

    passed += 1

    print(f"{passed}. CORS preflight: PASSED")
    print(f"    Preflight latency: {latency:.4f} ms")

    print("\n" + "=" * 60)
    print(f"ALL {passed} API TESTS PASSED")
    print("=" * 60)

    return device, passed


# ==========================================
# LATENCY STATISTICS
# ==========================================

def percentile(values, percentage):

    ordered = sorted(values)

    index = (
        len(ordered) - 1
    ) * percentage / 100

    lower = int(index)
    upper = min(lower + 1, len(ordered) - 1)

    fraction = index - lower

    return (
        ordered[lower]
        + fraction * (
            ordered[upper] - ordered[lower]
        )
    )


def summarize(values):

    return {
        "minimum_ms": round(min(values), 4),
        "maximum_ms": round(max(values), 4),
        "mean_ms": round(
            statistics.mean(values), 4
        ),
        "median_ms": round(
            statistics.median(values), 4
        ),
        "p95_ms": round(
            percentile(values, 95), 4
        ),
        "p99_ms": round(
            percentile(values, 99), 4
        )
    }


# ==========================================
# HTTP LATENCY BENCHMARK
# ==========================================

def benchmark(device, passed):

    print("\n" + "=" * 60)
    print("PAC-MIND LATENCY BENCHMARK")
    print("=" * 60)

    print("Execution device:", device)

    print(
        f"Running {WARMUP_REQUESTS} warm-up requests..."
    )

    for _ in range(WARMUP_REQUESTS):

        status, result, _, _ = request_api(
            "/predict", "POST", SAMPLE
        )

        assert status == 200

        validate_prediction(
            result, SAMPLE["legalDirections"]
        )

    print("Warm-up completed.")

    processing_times = []
    http_times = []

    print(
        f"Running {BENCHMARK_REQUESTS} "
        "measured requests..."
    )

    for index in range(BENCHMARK_REQUESTS):

        status, result, elapsed, _ = request_api(
            "/predict", "POST", SAMPLE
        )

        assert status == 200

        validate_prediction(
            result, SAMPLE["legalDirections"]
        )

        processing_times.append(
            result["latency_ms"]
        )

        http_times.append(elapsed)

        if (index + 1) % 50 == 0:

            print(
                f"Completed {index + 1}/"
                f"{BENCHMARK_REQUESTS}"
            )

    under_timeout = sum(
        latency < 80
        for latency in http_times
    )

    results = {
        "device": device,
        "api_tests_passed": passed,
        "warmup_requests": WARMUP_REQUESTS,
        "benchmark_requests": BENCHMARK_REQUESTS,
        "backend_processing": summarize(
            processing_times
        ),
        "http_round_trip": summarize(
            http_times
        ),
        "frontend_timeout_ms": 80,
        "requests_under_80ms": under_timeout,
        "requests_at_or_above_80ms":
            BENCHMARK_REQUESTS - under_timeout,
        "under_timeout_percent": round(
            under_timeout
            / BENCHMARK_REQUESTS * 100,
            2
        )
    }

    print("\nBENCHMARK RESULTS")

    print(json.dumps(results, indent=4))

    from pathlib import Path

    output = (
        Path(__file__).resolve().parent
        / "benchmark_results.json"
    )

    with open(output, "w") as file:

        json.dump(results, file, indent=4)

    print("\nResults saved to:", output)

    print("=" * 60)
    print("BENCHMARK COMPLETED")
    print("=" * 60)


if __name__ == "__main__":

    device, passed = run_tests()

    benchmark(device, passed)
