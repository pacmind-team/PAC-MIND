
import time
import os
from pathlib import Path
from threading import Lock

import numpy as np
import openvino as ov

from preprocessing import (
    DIRECTIONS,
    preprocess_input
)


# ==========================================
# MODEL CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = (
    BASE_DIR
    / "models"
    / "pacmind_model.onnx"
)


# ==========================================
# OPENVINO INFERENCE ENGINE
# ==========================================

class PacMindInference:

    def __init__(self, device=None):

        print("=" * 60)
        print("INITIALIZING PAC-MIND AI ENGINE")
        print("=" * 60)

        if not MODEL_PATH.exists():

            raise FileNotFoundError(
                f"Model not found: {MODEL_PATH}"
            )

        self.core = ov.Core()

        self.available_devices = (
            self.core.available_devices
        )

        print(
            "Available devices:",
            self.available_devices
        )

        requested_device = (
            device
            or os.getenv("OPENVINO_DEVICE", "CPU")
        ).upper()

        if requested_device not in [
            "CPU", "GPU", "NPU"
        ]:

            raise ValueError(
                "Device must be CPU, GPU or NPU"
            )

        if not any(
            d.split(".")[0] == requested_device
            for d in self.available_devices
        ):

            raise RuntimeError(
                f"Device unavailable: {requested_device}"
            )

        model = self.core.read_model(
            str(MODEL_PATH)
        )

        # Compile the model only once
        config = {}

        if requested_device == "CPU":

            config = {
                "INFERENCE_PRECISION_HINT": "f32"
            }

        self.compiled_model = (
            self.core.compile_model(
                model,
                requested_device,
                config
            )
        )

        # Obtain actual execution device
        execution_devices = (
            self.compiled_model.get_property(
                "EXECUTION_DEVICES"
            )
        )

        self.device = str(
            execution_devices[0]
        ).split(".")[0]

        if self.device not in [
            "CPU", "GPU", "NPU"
        ]:

            raise RuntimeError(
                f"Unexpected device: {self.device}"
            )

        self.output_layer = (
            self.compiled_model.output(0)
        )

        self.lock = Lock()

        # Warm up the model using valid features
        warmup_features = preprocess_input(
            "right",
            ["up", "right"],
            ["up", "right"]
        )

        warmup_input = warmup_features.reshape(
            1, 20
        ).astype(np.float32)

        for _ in range(10):

            self.compiled_model(
                [warmup_input]
            )

        print("ONNX model loaded successfully.")
        print("Model compilation: PASSED")
        print("Warm-up inference: PASSED")
        print("Actual execution device:", self.device)
        print("PAC-MIND AI Engine is ready!")


    # ======================================
    # PREDICT NEXT DIRECTION
    # ======================================

    def predict(
        self,
        current_direction,
        recent_directions,
        legal_directions
    ):

        valid_directions = {
            "UP",
            "DOWN",
            "LEFT",
            "RIGHT"
        }

        # Validate uppercase direction contract
        if current_direction not in valid_directions:

            raise ValueError(
                "Invalid current direction"
            )

        if len(recent_directions) > 3:

            raise ValueError(
                "Maximum history length is 3"
            )

        if any(
            d not in valid_directions
            for d in recent_directions
        ):

            raise ValueError(
                "Invalid movement history"
            )

        if not legal_directions:

            raise ValueError(
                "Legal directions cannot be empty"
            )

        if any(
            d not in valid_directions
            for d in legal_directions
        ):

            raise ValueError(
                "Invalid legal direction"
            )

        start_time = time.perf_counter()

        # Convert uppercase API directions to
        # lowercase internal training representation
        current = current_direction.lower()

        history = [
            d.lower()
            for d in recent_directions
        ]

        legal = [
            d.lower()
            for d in legal_directions
        ]

        # Generate the original 20 input features
        features = preprocess_input(
            current,
            history,
            legal
        )

        input_tensor = features.reshape(
            1, 20
        ).astype(np.float32)

        # Execute actual OpenVINO inference
        with self.lock:

            result = self.compiled_model(
                [input_tensor]
            )

            logits = result[
                self.output_layer
            ][0].copy()

        if not np.all(np.isfinite(logits)):

            raise RuntimeError(
                "Model returned invalid scores"
            )

        # Mask illegal directions before argmax
        legal_mask = features[16:20].astype(bool)

        logits[~legal_mask] = -np.inf

        # Numerically stable softmax
        exp_scores = np.exp(
            logits - np.max(logits)
        )

        probabilities = (
            exp_scores / np.sum(exp_scores)
        )

        prediction_index = int(
            np.argmax(probabilities)
        )

        prediction = DIRECTIONS[
            prediction_index
        ].upper()

        confidence = float(
            probabilities[prediction_index]
        )

        # Verify prediction is legal
        if prediction not in legal_directions:

            raise RuntimeError(
                "Illegal prediction detected"
            )

        latency_ms = (
            time.perf_counter() - start_time
        ) * 1000

        # Locked response contract
        return {
            "prediction": prediction,
            "latency_ms": round(latency_ms, 4),
            "device": self.device,
            "confidence": round(confidence, 3),
            "source": "openvino"
        }


# ==========================================
# INFERENCE ENGINE TESTS
# ==========================================

if __name__ == "__main__":

    import json

    engine = PacMindInference()

    test_cases = [

        {
            "name": "Normal movement",
            "current": "RIGHT",
            "history": [
                "UP", "RIGHT", "RIGHT"
            ],
            "legal": [
                "UP", "DOWN", "RIGHT"
            ]
        },

        {
            "name": "Left turn",
            "current": "UP",
            "history": [
                "DOWN", "RIGHT", "UP"
            ],
            "legal": [
                "UP", "LEFT"
            ]
        },

        {
            "name": "Empty movement history",
            "current": "DOWN",
            "history": [],
            "legal": [
                "DOWN", "LEFT", "RIGHT"
            ]
        },

        {
            "name": "Only one legal direction",
            "current": "RIGHT",
            "history": [
                "UP", "UP", "RIGHT"
            ],
            "legal": [
                "LEFT"
            ]
        },

        {
            "name": "All directions legal",
            "current": "UP",
            "history": [
                "LEFT", "DOWN", "RIGHT"
            ],
            "legal": [
                "UP", "DOWN", "LEFT", "RIGHT"
            ]
        }
    ]

    for index, test in enumerate(
        test_cases,
        start=1
    ):

        print("\n" + "-" * 50)

        print(
            f"Test {index}: {test['name']}"
        )

        result = engine.predict(
            current_direction=test["current"],
            recent_directions=test["history"],
            legal_directions=test["legal"]
        )

        print(
            json.dumps(
                result,
                indent=4
            )
        )

        assert result["prediction"] in test["legal"]

        assert 0 <= result["confidence"] <= 1

        assert result["latency_ms"] >= 0

        assert result["source"] == "openvino"

        assert result["device"] in [
            "CPU", "GPU", "NPU"
        ]

        if len(test["legal"]) == 1:

            assert result["confidence"] == 1.0

        print("Test: PASSED")

    print("\n" + "-" * 50)
    print("Testing invalid inputs")

    invalid_cases = [
        ("right", [], ["UP"]),
        ("UP", [], []),
        ("UP", ["INVALID"], ["UP"]),
        ("UP", [], ["INVALID"]),
        ("UP", ["UP"] * 4, ["UP"])
    ]

    for current, history, legal in invalid_cases:

        try:

            engine.predict(
                current,
                history,
                legal
            )

        except ValueError:

            print("Invalid input rejected: PASSED")

        else:

            raise AssertionError(
                "Invalid input was accepted"
            )

    print("\n" + "=" * 60)
    print("ALL OPENVINO INFERENCE TESTS PASSED")
    print("=" * 60)
