
from pathlib import Path

import numpy as np
import torch
import onnx
import openvino as ov

from train_model import PacMindModel

from preprocessing import (
    DIRECTIONS,
    preprocess_input
)


# ==========================================
# CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

MODEL_DIR = BASE_DIR / "models"

PYTORCH_PATH = MODEL_DIR / "pacmind_model.pth"

ONNX_PATH = MODEL_DIR / "pacmind_model.onnx"


# ==========================================
# EXPORT MODEL
# ==========================================

def export_model():

    print("=" * 65)
    print("PAC-MIND ONNX EXPORT AND OPENVINO VALIDATION")
    print("=" * 65)

    if not PYTORCH_PATH.exists():

        raise FileNotFoundError(
            "Trained PyTorch model not found."
        )

    # Load final trained model
    model = PacMindModel()

    model.load_state_dict(
        torch.load(
            PYTORCH_PATH,
            map_location="cpu",
            weights_only=True
        )
    )

    # Disable dropout during inference
    model.eval()

    print("\nPyTorch model loaded successfully.")

    parameters = sum(
        p.numel()
        for p in model.parameters()
    )

    print("Model parameters:", parameters)

    # Generate sample input
    features = preprocess_input(
        current_direction="right",
        recent_directions=[
            "up",
            "right",
            "right"
        ],
        legal_directions=[
            "up",
            "down",
            "right"
        ]
    )

    dummy_input = torch.from_numpy(
        features.reshape(1, 20)
    )

    print(
        "Input shape:",
        tuple(dummy_input.shape)
    )

    print("Input data type:", dummy_input.dtype)

    # Export trained model
    torch.onnx.export(
        model,
        dummy_input,
        str(ONNX_PATH),
        export_params=True,
        opset_version=17,
        input_names=["movement_features"],
        output_names=["direction_logits"],
        dynamo=False
    )

    print("\nONNX export: PASSED")

    # Validate ONNX structure
    onnx_model = onnx.load(
        str(ONNX_PATH)
    )

    onnx.checker.check_model(
        onnx_model
    )

    print("ONNX structural validation: PASSED")

    # Original PyTorch output
    with torch.no_grad():

        pytorch_output = model(
            dummy_input
        ).numpy()

    # ======================================
    # INTEL OPENVINO INFERENCE
    # ======================================

    core = ov.Core()

    print(
        "\nAvailable OpenVINO devices:",
        core.available_devices
    )

    ov_model = core.read_model(
        str(ONNX_PATH)
    )

    compiled_model = core.compile_model(
        ov_model,
        "CPU",
        {
            "INFERENCE_PRECISION_HINT": "f32"
        }
    )

    print("OpenVINO compilation: PASSED")

    # Execute inference
    input_tensor = dummy_input.numpy()

    result = compiled_model(
        [input_tensor]
    )

    openvino_output = result[
        compiled_model.output(0)
    ]

    print("OpenVINO inference: PASSED")

    print("\nPyTorch output:")
    print(pytorch_output)

    print("\nOpenVINO output:")
    print(openvino_output)

    print(
        "\nOutput shape:",
        openvino_output.shape
    )

    assert openvino_output.shape == (1, 4)

    # Compare numerical outputs
    max_difference = float(
        np.max(
            np.abs(
                pytorch_output
                - openvino_output
            )
        )
    )

    print(
        "Maximum numerical difference:",
        max_difference
    )

    np.testing.assert_allclose(
        pytorch_output,
        openvino_output,
        rtol=1e-4,
        atol=1e-5
    )

    print("PyTorch vs OpenVINO comparison: PASSED")

    # ======================================
    # LEGAL DIRECTION MASKING
    # ======================================

    legal_mask = features[16:20].astype(bool)

    scores = openvino_output[0].copy()

    scores[~legal_mask] = -np.inf

    # Calculate probabilities
    exp_scores = np.exp(
        scores - np.max(scores)
    )

    probabilities = (
        exp_scores / np.sum(exp_scores)
    )

    prediction_index = int(
        np.argmax(probabilities)
    )

    prediction = DIRECTIONS[
        prediction_index
    ]

    confidence = float(
        probabilities[prediction_index]
    )

    assert legal_mask[prediction_index]

    print("\nDirection probabilities:")

    for direction, probability in zip(
        DIRECTIONS,
        probabilities
    ):

        print(
            f"{direction}: "
            f"{probability * 100:.2f}%"
        )

    print("\nPredicted direction:", prediction)

    print(
        "Prediction confidence:",
        round(confidence, 4)
    )

    print("Legal direction validation: PASSED")

    print("Inference device: CPU")

    print(
        "ONNX model size:",
        round(
            ONNX_PATH.stat().st_size / 1024,
            2
        ),
        "KB"
    )

    print("\nModel saved to:", ONNX_PATH)

    print("\n" + "=" * 65)
    print("ONNX EXPORT AND OPENVINO VALIDATION COMPLETED")
    print("=" * 65)


if __name__ == "__main__":

    export_model()
